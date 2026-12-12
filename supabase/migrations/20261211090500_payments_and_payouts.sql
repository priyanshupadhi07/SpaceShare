-- =============================================================================
-- SpaceShare | Migration 05 | Payments, payouts, and refunds
-- Owner: Member 1 (Backend & Database Lead)
--
-- Security & Integrity Rules:
--   1. NEVER store raw credit card numbers, CVVs, or bank secrets. Store
--      only provider-assigned tokens (Razorpay order_id, payment_id, refund_id,
--      payout_id).
--   2. Amount on a payment row is locked to the booking's total_paise at insert
--      time: no caller can pass a custom charge amount.
--   3. Webhook idempotency: payment_events tracks every raw payload received.
--      Processing an event uses its (event_id, payment_id) unique constraint to
--      drop retries automatically.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- payments
-- Primary record of an online transaction attempt/fulfillment.
-- -----------------------------------------------------------------------------
create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references public.bookings(id) on delete restrict,
  payer_id         uuid not null references public.profiles(id) on delete restrict,

  provider         text not null default 'razorpay',   -- 'razorpay' | 'manual_simulated'
  status           text not null default 'created',    -- 'created','authorized','captured','failed','refunded'

  amount_paise     bigint not null,
  currency_code    text not null default 'INR',

  -- Provider identifiers
  provider_order_id   text,                            -- order_...
  provider_payment_id text,                            -- pay_...
  provider_signature  text,                            -- HMAC SHA256 hex string

  method           text,                               -- 'upi','card','netbanking','wallet'
  bank             text,
  wallet           text,
  vpa              text,                               -- e.g. user@okaxis (sanitised by app)
  card_last4       text,                               -- last 4 digits only
  card_network     text,                               -- Visa, Mastercard, RuPay

  error_code       text,
  error_description text,

  captured_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint payments_provider_value check (provider in ('razorpay', 'manual_simulated')),
  constraint payments_status_value check (
    status in ('created', 'authorized', 'captured', 'failed', 'partially_refunded', 'refunded')
  ),
  constraint payments_amount_positive check (amount_paise > 0),
  constraint payments_currency_code check (currency_code in ('INR')),
  constraint payments_card_last4_shape check (card_last4 is null or card_last4 ~ '^[0-9]{4}$'),
  constraint payments_order_id_unique unique (provider, provider_order_id),
  constraint payments_payment_id_unique unique (provider, provider_payment_id)
);

comment on table public.payments is
  'Razorpay transaction records. Stores provider tokens only; no raw card numbers or CVVs.';

create index payments_booking_idx on public.payments (booking_id);
create index payments_payer_idx   on public.payments (payer_id);
create index payments_status_idx  on public.payments (status);
create index payments_order_idx   on public.payments (provider_order_id);

create trigger payments_touch_updated_at
  before update on public.payments
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- refunds
-- -----------------------------------------------------------------------------
create table public.refunds (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references public.bookings(id) on delete restrict,
  payment_id       uuid not null references public.payments(id) on delete restrict,
  requested_by     uuid references public.profiles(id) on delete set null,

  status           text not null default 'pending',   -- 'pending','processed','failed'
  reason           text not null,                     -- 'guest_cancelled','host_cancelled','dispute','hold_expired'

  amount_paise     bigint not null,
  provider_refund_id text,                            -- rfn_...
  provider_notes   jsonb not null default '{}',

  processed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint refunds_status_value check (status in ('pending', 'processed', 'failed')),
  constraint refunds_reason_value check (
    reason in ('guest_cancelled', 'host_cancelled', 'dispute', 'hold_expired', 'admin_override')
  ),
  constraint refunds_amount_positive check (amount_paise > 0),
  constraint refunds_provider_id_unique unique (provider_refund_id)
);

comment on table public.refunds is
  'Refund requests and status track against Razorpay refunds.';

create index refunds_booking_idx on public.refunds (booking_id);
create index refunds_payment_idx on public.refunds (payment_id);

create trigger refunds_touch_updated_at
  before update on public.refunds
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- payouts
-- Host payout ledger: gross earnings - platform commission = net_payout_paise.
-- -----------------------------------------------------------------------------
create table public.payouts (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references public.bookings(id) on delete restrict,
  host_id          uuid not null references public.profiles(id) on delete restrict,

  status           text not null default 'pending',   -- 'pending','scheduled','transferred','failed','on_hold'

  gross_paise      bigint not null,
  commission_paise bigint not null,
  net_payout_paise bigint not null,

  provider         text not null default 'manual_batch', -- 'razorpayx','manual_batch'
  provider_payout_id text,

  scheduled_for    date,
  transferred_at   timestamptz,
  failure_reason   text,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint payouts_status_value check (
    status in ('pending', 'scheduled', 'transferred', 'failed', 'on_hold')
  ),
  constraint payouts_amounts_identity check (
    gross_paise >= 0 and commission_paise >= 0 and net_payout_paise = gross_paise - commission_paise
  ),
  constraint payouts_booking_unique unique (booking_id)
);

comment on table public.payouts is
  'Host payout ledger. Net payout = gross earnings minus platform commission.';

create index payouts_host_idx   on public.payouts (host_id, status);
create index payouts_status_idx on public.payouts (status);

create trigger payouts_touch_updated_at
  before update on public.payouts
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- payment_events
-- Audit log & idempotency store for Razorpay webhooks.
-- -----------------------------------------------------------------------------
create table public.payment_events (
  id               uuid primary key default gen_random_uuid(),
  event_id         text not null,                    -- Razorpay x-razorpay-event-id header
  event_type       text not null,                    -- payment.captured, payment.failed, refund.processed
  provider         text not null default 'razorpay',

  booking_id       uuid references public.bookings(id) on delete set null,
  payment_id       uuid references public.payments(id) on delete set null,

  signature_valid  boolean not null default false,
  processed_at     timestamptz,
  status           text not null default 'received',  -- 'received','processed','ignored','failed'
  error_message    text,

  raw_payload      jsonb not null,

  created_at       timestamptz not null default now(),

  constraint payment_events_status_value check (status in ('received', 'processed', 'ignored', 'failed')),
  constraint payment_events_event_id_unique unique (provider, event_id)
);

comment on table public.payment_events is
  'Raw webhook payload store and idempotency guard for payment events.';

create index payment_events_booking_idx on public.payment_events (booking_id);
create index payment_events_event_type_idx on public.payment_events (event_type);

-- -----------------------------------------------------------------------------
-- Payments trigger: lock amount to booking.total_paise, derive payer.
-- -----------------------------------------------------------------------------
create or replace function public.payments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id = new.booking_id;
  if not found then
    raise exception 'payment_booking_not_found' using errcode = '23503';
  end if;

  new.payer_id     := v_booking.driver_id;
  new.amount_paise := v_booking.total_paise;

  if tg_op = 'INSERT' and new.status = 'captured' then
    new.captured_at := coalesce(new.captured_at, now());
  end if;

  return new;
end;
$$;

create trigger payments_guard
  before insert or update on public.payments
  for each row execute function public.payments_guard();

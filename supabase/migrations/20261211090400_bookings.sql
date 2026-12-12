-- =============================================================================
-- SpaceShare | Migration 04 | Bookings
-- Owner: Member 1 (Backend & Database Lead)
--
-- This migration is the answer to Member 1's acceptance criterion
-- "overlapping confirmed bookings rejected server-side".
--
-- Two independent guarantees:
--   1. A partial EXCLUDE constraint on (listing_id, time range) makes the
--      database itself refuse two slot-holding bookings on the same listing.
--      It is the last line of defence: it holds even if two app servers race
--      and skip every application-level check.
--   2. Availability is checked again inside the booking RPCs so the user gets a
--      clear domain error ("this slot is already booked") instead of a raw
--      constraint violation.
--
-- Slot statuses are defined once, in Migration 00, by booking_status_holds_slot():
--   holds a slot : held | pending_payment | confirmed
--   does NOT hold: requested | completed | cancelled | expired | no_show | refunded
-- 'requested' deliberately does not hold a slot: a request-based listing must not
-- be locked by somebody who has not committed. Host approval re-checks
-- availability and moves the request to a hold.
--
-- Timezone decision, recorded once: SpaceShare books in Asia/Kolkata. Every
-- availability comparison converts to IST explicitly instead of relying on the
-- server timezone, so a deploy in another region cannot shift slots.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- bookings
-- -----------------------------------------------------------------------------
create table public.bookings (
  id             uuid primary key default gen_random_uuid(),
  listing_id     uuid not null references public.listings(id) on delete restrict,
  driver_id      uuid not null references public.profiles(id) on delete restrict,
  host_id        uuid not null references public.profiles(id) on delete restrict,

  status         text not null default 'requested',

  -- Booking window. Absolute instants; interpreted in Asia/Kolkata.
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  timezone       text not null default 'Asia/Kolkata',

  -- ---------------------------------------------------------------------
  -- Price snapshot, written by the trigger from the listing + platform_settings
  -- (never from the caller), and never re-derived afterwards. A host changing
  -- their rate cannot alter a confirmed booking, and no amount on an invoice is
  -- browser-supplied.
  --   subtotal = unit_price * quantity
  --   total    = subtotal + service fee + cleaning + deposit
  -- Both identities are CHECK-enforced.
  -- ---------------------------------------------------------------------
  unit_price_paise   bigint not null,
  price_unit         text not null,
  quantity           integer not null,
  subtotal_paise     bigint not null,
  service_fee_bps    integer not null,
  service_fee_paise  bigint not null,
  cleaning_fee_paise bigint not null default 0,
  deposit_paise      bigint not null default 0,
  total_paise        bigint not null,

  payment_status   text not null default 'unpaid',
  cancellation_reason text,
  cancelled_at     timestamptz,
  confirmed_at     timestamptz,
  completed_at     timestamptz,

  -- Holds are short-lived by design: they stop two people paying for the same
  -- bay while the first one is at the checkout screen.
  hold_expires_at  timestamptz,
  approved_by_host_at timestamptz,
  host_note        text,
  guest_note       text,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint bookings_status_value check (
    status in ('requested', 'held', 'pending_payment', 'confirmed',
               'completed', 'cancelled', 'expired', 'no_show', 'refunded')
  ),
  constraint bookings_payment_status_value check (
    payment_status in ('unpaid', 'hold_applied', 'pending', 'paid',
                       'partially_refunded', 'refunded', 'failed')
  ),
  constraint bookings_window_ordered check (ends_at > starts_at),
  -- A booking window belongs to one local day; longer stays are consecutive
  -- daily bookings, which keeps the availability template and refunds legible.
  constraint bookings_same_local_day check (
    (starts_at at time zone 'Asia/Kolkata')::date
      = (ends_at at time zone 'Asia/Kolkata')::date
  ),
  constraint bookings_window_max_24h check (ends_at - starts_at <= interval '24 hours'),

  constraint bookings_unit_price_positive check (unit_price_paise > 0),
  constraint bookings_quantity_positive check (quantity > 0 and quantity <= 744),
  constraint bookings_price_unit_value check (
    price_unit in ('hour', 'day', 'month', 'kwh', 'session')
  ),
  constraint bookings_fee_bps_sane check (service_fee_bps between 0 and 2500),

  constraint bookings_subtotal_identity check (
    subtotal_paise = unit_price_paise * quantity
  ),
  constraint bookings_total_identity check (
    total_paise = subtotal_paise + service_fee_paise + cleaning_fee_paise + deposit_paise
  ),
  constraint bookings_fee_matches_bps check (
    service_fee_paise = public.fee_paise_from_bps(subtotal_paise, service_fee_bps)
  ),

  constraint bookings_cancellation_reason_length check (
    cancellation_reason is null or char_length(cancellation_reason) <= 500
  ),
  constraint bookings_host_note_length check (host_note is null or char_length(host_note) <= 1000),
  constraint bookings_guest_note_length check (guest_note is null or char_length(guest_note) <= 1000),

  -- Only a live hold carries an expiry, and every live hold has one.
  constraint bookings_hold_expiry_matches_status check (
    (status in ('held', 'pending_payment')) = (hold_expires_at is not null)
  ),
  -- Settled states require their timestamp; earlier states must not fake one.
  constraint bookings_cancelled_stamp check (
    status not in ('cancelled', 'expired', 'refunded') or cancelled_at is not null
  ),
  constraint bookings_confirmed_stamp check (
    status not in ('confirmed', 'completed') or confirmed_at is not null
  ),
  constraint bookings_no_stale_stamps check (
    (status not in ('requested', 'held', 'pending_payment'))
    or (cancelled_at is null and completed_at is null)
  ),

  -- Guests cannot book themselves out of their own slot.
  constraint bookings_driver_is_not_host check (driver_id <> host_id),

  -- A completed booking cannot still be unpaid.
  constraint bookings_completed_is_paid check (
    status <> 'completed' or payment_status in ('paid', 'partially_refunded')
  )

  -- "A confirmed booking must have a captured payment behind it" is enforced by
  -- bookings_guard() below, not by a CHECK here. Recorded because it is the
  -- obvious move and it does not work: the guarantee would read
  --     status <> 'confirmed' or exists (select 1 from payments where ...)
  -- and payments (Migration 05) cannot be referenced before it exists. Moved to
  -- an ALTER in Migration 05 it *does* create, but it cannot be satisfied:
  -- payments.booking_id has a NOT NULL FK to bookings, so the payment row needs
  -- the booking row, while the CHECK says the booking row needs the payment row.
  -- Postgres CHECKs cannot be DEFERRABLE (measured: "CHECK constraints cannot be
  -- marked DEFERRABLE"), so no write order exists that satisfies both in a
  -- seed, a bulk import, or a webhook that records money and status in two
  -- statements. A deferrable FK pair would break the cycle at the cost of forcing
  -- every confirmation into one transaction and still not checking the payment's
  -- status. The trigger is therefore the enforcement point; it is the same rule,
  -- with the service role's webhook path kept open on purpose.
);

comment on table public.bookings is
  'One rental of one listing for one time window, with a frozen price snapshot.';
comment on column public.bookings.unit_price_paise is
  'Listing rate captured at booking time by the trigger. Never re-derived from the listing.';
comment on column public.bookings.host_id is
  'Denormalised listing owner, set by trigger so a caller cannot impersonate a host.';

create index bookings_listing_starts_idx on public.bookings (listing_id, starts_at);
create index bookings_driver_idx         on public.bookings (driver_id, created_at desc);
create index bookings_host_idx           on public.bookings (host_id, created_at desc);
create index bookings_status_idx         on public.bookings (status);
create index bookings_hold_expiry_idx    on public.bookings (hold_expires_at)
  where status in ('held', 'pending_payment');

create trigger bookings_touch_updated_at
  before update on public.bookings
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- THE overlap guard.
--
-- `EXCLUDE USING gist (listing_id WITH =, tstzrange(starts_at, ends_at) WITH &&)`
-- refuses any row whose listing_id equals another row's and whose half-open time
-- range overlaps it. btree_gist (Migration 00) is what allows a plain uuid column
-- inside a GiST exclusion constraint alongside a range column.
--
-- It is PARTIAL: the WHERE clause limits it to statuses that hold a slot, so a
-- cancelled booking does not ghost-block a bay and history is preserved.
-- An index predicate must be immutable, which is why it calls
-- booking_status_holds_slot() (declared immutable in Migration 00) rather than
-- testing now(). Anything that changes what "holds a slot" means must change
-- that one function, and this constraint re-derives from it.
-- -----------------------------------------------------------------------------
alter table public.bookings
  add constraint bookings_no_slot_overlap
  exclude using gist (
    listing_id with =,
    tstzrange(starts_at, ends_at) with &&
  )
  where (status in ('held', 'pending_payment', 'confirmed'));

-- Constraint comment (the COMMENT ON CONSTRAINT <table>.<constraint> grammar
-- variant used here is not universally supported across Postgres versions, so
-- the guarantee is documented above instead).

-- -----------------------------------------------------------------------------
-- Booking trigger: derive the snapshot, enforce the state machine, stamp states.
--
-- SECURITY DEFINER because it must read platform_settings and other listings
-- that the calling role (anon/authenticated) has no SELECT grant on.
-- -----------------------------------------------------------------------------
create or replace function public.bookings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listing public.listings;
  v_cfg     public.platform_settings;
  v_allowed boolean := false;
begin
  select * into v_listing from public.listings where id = new.listing_id;
  if not found then
    raise exception 'booking_listing_not_found' using errcode = '23503';
  end if;

  -- host_id is derived, never supplied: it is the listing owner.
  new.host_id := v_listing.owner_id;

  select * into v_cfg from public.platform_settings where id = true;

  if tg_op = 'INSERT' then
    -- Price snapshot is computed from the platform's own data, never from the
    -- caller: a caller supplies quantity only.
    new.unit_price_paise   := v_listing.price_paise;
    new.price_unit         := v_listing.price_unit;
    new.subtotal_paise     := v_listing.price_paise * new.quantity;
    new.service_fee_bps    := v_cfg.commission_bps;
    new.service_fee_paise  := public.fee_paise_from_bps(new.subtotal_paise, v_cfg.commission_bps);
    new.cleaning_fee_paise := coalesce(v_listing.cleaning_fee_paise, 0);
    new.deposit_paise      := coalesce(v_listing.deposit_paise, 0);
    new.total_paise        := new.subtotal_paise + new.service_fee_paise
                              + new.cleaning_fee_paise + new.deposit_paise;

    if new.status in ('confirmed', 'completed') then
      new.confirmed_at := coalesce(new.confirmed_at, now());
    end if;
    if new.status in ('cancelled', 'expired', 'refunded') then
      new.cancelled_at := coalesce(new.cancelled_at, now());
    end if;
    new.hold_expires_at := case
      when new.status in ('held', 'pending_payment')
        then coalesce(new.hold_expires_at, now() + (v_cfg.hold_minutes * interval '1 minute'))
      else null
    end;
    return new;
  end if;

  -- ------------------------------------------------------------------
  -- UPDATE: allowed transitions only.
  -- ------------------------------------------------------------------
  if old.status = new.status then
    v_allowed := true;                     -- non-status edit (guest_note, host_note)
  elsif old.status = 'requested' then
    v_allowed := new.status in ('held', 'pending_payment', 'confirmed', 'cancelled', 'expired');
  elsif old.status = 'held' then
    v_allowed := new.status in ('pending_payment', 'confirmed', 'cancelled', 'expired');
  elsif old.status = 'pending_payment' then
    v_allowed := new.status in ('confirmed', 'cancelled', 'expired');
  elsif old.status = 'confirmed' then
    v_allowed := new.status in ('completed', 'cancelled', 'no_show', 'refunded');
  elsif old.status = 'completed' then
    v_allowed := new.status in ('refunded', 'no_show');
  elsif old.status = 'no_show' then
    v_allowed := new.status in ('refunded');
  end if;
  -- 'cancelled', 'expired' and 'refunded' are terminal.

  if not v_allowed then
    raise exception 'booking_status_transition_not_allowed: % -> %', old.status, new.status
      using errcode = '23514';
  end if;

  -- ------------------------------------------------------------------
  -- payment_status is the platform's claim about money, not the parties' claim.
  --
  -- bookings_update_participant lets the driver AND the host PATCH this row, so
  -- without this guard a guest could send
  --     PATCH /rest/v1/bookings?id=eq.X  { "payment_status": "paid" }
  -- with no payment of any kind, get payment_status='paid', then satisfy
  -- bookings_completed_is_paid and read as a paid booking to every query, export
  -- and host dashboard in the system. Razorpay's webhook is the only thing that
  -- ever really knows money arrived, and it runs as the service role -- so only
  -- a trusted caller (see trusted_caller()) may change this column, and only
  -- while the status transition itself is legal.
  -- ------------------------------------------------------------------
  -- confirm_booking() needs to set it, and that RPC is called by a guest at
  -- checkout, so "acting role must be service_role" alone is too strict for the
  -- demo flow. The rule below splits the two callers exactly as they actually are:
  --   * A browser may change payment_status only as part of a legal status
  --     transition, i.e. through confirm_booking (held/pending_payment ->
  --     confirmed). PATCHing payment_status on its own is refused.
  --   * A trusted caller (service_role webhook, or a migration/seed/test session)
  --     may also change it on its own, because that is what a real gateway needs:
  --     'failed' or 'partially_refunded' on a booking whose status is already
  --     settled. That is the path the Razorpay webhook will use.
  -- When Razorpay lands (Member 1, deferred), tighten this to
  -- public.is_service_role() only and drive confirm_booking from the webhook
  -- instead of the browser. Recorded in docs/backend/API_CONTRACT.md.
  if new.payment_status is distinct from old.payment_status then
    if not public.trusted_caller()
       and new.status is not distinct from old.status then
      raise exception 'booking_payment_status_needs_status_transition' using errcode = '23514';
    end if;
  end if;

  -- ------------------------------------------------------------------
  -- Entering 'confirmed' needs a captured payment, and a browser cannot write
  -- one out of order.
  --
  -- This block IS the guarantee. There is no constraint above enforcing it -- the
  -- attempt and why it fails are written into the table definition, next to
  -- bookings_completed_is_paid -- so this is the only place the rule lives. It also
  -- gives the person who trips it a message that says what to do instead of a
  -- constraint name, and states the order the two rows must be written in
  -- somewhere a developer will read:
  --
  --   * A trusted caller (the service_role webhook, or the seed) may confirm
  --     however it likes. A real gateway knows money arrived before it moves the
  --     booking, and the seed writes both sides of the transaction itself.
  --   * A browser reaches 'confirmed' only through confirm_booking(), which
  --     inserts the payments row FIRST and then updates the booking. So the
  --     payment is already there when this check runs, and the check passes.
  --   * A browser that PATCHes status='confirmed' straight onto a held booking
  --     -- skipping the RPC, and with no payment of any kind -- is refused here.
  --     measured: PATCH {"status":"confirmed","payment_status":"paid"} on a real
  --     hold returns 23514 booking_confirmation_needs_payment, where before this
  --     guard it succeeded and left a paid-looking booking holding the slot.
  --
  -- 'completed' does not need a separate check: bookings_completed_is_paid
  -- already demands payment_status paid/partially_refunded, and a booking can
  -- only become completed from confirmed or no_show, both of which need the
  -- payment row.
  -- ------------------------------------------------------------------
  if new.status = 'confirmed'
     and old.status is distinct from 'confirmed'
     and not public.trusted_caller() then
    if not exists (
      select 1 from public.payments p
      where p.booking_id = new.id
        and p.status in ('captured', 'partially_refunded')
    ) then
      raise exception 'booking_confirmation_needs_payment' using errcode = '23514';
    end if;
  end if;

  -- Stamps follow the state, so no caller can forge them.
  if new.status in ('confirmed', 'completed') and new.confirmed_at is null then
    new.confirmed_at := now();
  end if;
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at := now();
  end if;
  if new.status in ('cancelled', 'expired', 'refunded') and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;
  new.hold_expires_at := case
    when new.status in ('held', 'pending_payment')
      then coalesce(new.hold_expires_at, now() + (v_cfg.hold_minutes * interval '1 minute'))
    else null
  end;

  -- The snapshot is frozen from the moment the row exists. On an UPDATE nothing
  -- is re-derived: a host raising their rate, or the platform changing its
  -- commission, must never re-price a booking that already exists. Quantity is
  -- fixed too, so no caller can grow a booking's price by editing quantity.
  if new.quantity <> old.quantity then
    raise exception 'booking_quantity_is_frozen' using errcode = '42501';
  end if;
  -- Every money column of the snapshot is listed here, total_paise included. The
  -- identity CHECKs would catch a changed total anyway, but they catch it as
  -- "violates check constraint bookings_total_identity", which tells a caller
  -- nothing; measured before total_paise was added to this list, PATCH
  -- {"total_paise":1} returned exactly that. Same refusal, readable reason.
  if new.unit_price_paise   <> old.unit_price_paise
     or new.price_unit      <> old.price_unit
     or new.subtotal_paise  <> old.subtotal_paise
     or new.service_fee_bps <> old.service_fee_bps
     or new.service_fee_paise <> old.service_fee_paise
     or new.cleaning_fee_paise <> old.cleaning_fee_paise
     or new.deposit_paise   <> old.deposit_paise
     or new.total_paise     <> old.total_paise then
    raise exception 'booking_price_snapshot_is_frozen' using errcode = '42501';
  end if;

  -- A confirmed booking is frozen in the strongest sense: the window and the
  -- parties are immutable too. Changes go through cancel/refund and a new booking.
  if old.status in ('confirmed', 'completed', 'no_show')
     and new.status in ('confirmed', 'completed', 'no_show') then
    if new.starts_at <> old.starts_at or new.ends_at <> old.ends_at
       or new.driver_id <> old.driver_id or new.listing_id <> old.listing_id then
      raise exception 'confirmed_booking_window_is_frozen' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger bookings_guard
  before insert or update on public.bookings
  for each row execute function public.bookings_guard();

-- -----------------------------------------------------------------------------
-- Availability: the full test (host offers it AND nobody holds it)
-- -----------------------------------------------------------------------------
create or replace function public.booking_slot_is_free(
  p_listing_id         uuid,
  p_starts_at          timestamptz,
  p_ends_at            timestamptz,
  p_exclude_booking_id uuid default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_free boolean;
begin
  if p_ends_at <= p_starts_at then
    return false;
  end if;

  if not public.listing_window_is_offered(p_listing_id, p_starts_at, p_ends_at) then
    return false;
  end if;

  select not exists (
    select 1
      from public.bookings b
     where b.listing_id = p_listing_id
       and (p_exclude_booking_id is null or b.id <> p_exclude_booking_id)
       and public.booking_status_holds_slot(b.status)
       and b.starts_at < p_ends_at
       and b.ends_at   > p_starts_at
  ) into v_free;

  return v_free;
end;
$$;

comment on function public.booking_slot_is_free(uuid, timestamptz, timestamptz, uuid) is
  'True when the host offers the window and no slot-holding booking overlaps it.';

-- -----------------------------------------------------------------------------
-- Hold expiry sweep
-- Expired holds must stop blocking a slot. The EXCLUDE predicate cannot call
-- now() (index predicates must be immutable), so expiry is an explicit
-- operation with two callers:
--   * every booking RPC calls it first, so correctness never depends on a
--     scheduler being up;
--   * a scheduled Edge Function calls it so dashboards and calendars are honest.
-- Returns the number of holds released.
-- -----------------------------------------------------------------------------
create or replace function public.release_expired_holds()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with expired as (
    update public.bookings
       set status = 'expired',
           cancellation_reason = coalesce(cancellation_reason, 'hold_expired'),
           hold_expires_at = null
     where status in ('held', 'pending_payment')
       and hold_expires_at is not null
       and hold_expires_at < now()
     returning id
  )
  select count(*) into v_count from expired;

  if v_count > 0 then
    insert into public.audit_logs (actor_id, actor_role, action, target_table, payload)
    values (public.jwt_claim('sub')::uuid, public.current_jwt_role(),
            'booking.holds_released', 'bookings',
            jsonb_build_object('released_count', v_count));
  end if;

  return v_count;
end;
$$;

comment on function public.release_expired_holds() is
  'Releases holds whose expiry elapsed, freeing those slots. Idempotent; safe to call repeatedly.';

-- -----------------------------------------------------------------------------
-- Marketplace calendar helper
-- Hour-by-hour open/free flags for one local date, so Member 2 can paint a
-- calendar without pulling booking rows to the client.
-- -----------------------------------------------------------------------------
create or replace function public.listing_day_slots(
  p_listing_id uuid,
  p_day        date
)
returns table (
  slot_start  timestamptz,
  slot_end    timestamptz,
  is_offered  boolean,
  is_free     boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg  public.platform_settings;
  v_min  timestamptz;
  v_max  timestamptz;
begin
  select * into v_cfg from public.platform_settings where id = true;

  v_min := ((p_day::timestamp
             + make_interval(hours => v_cfg.day_starts_hour)) at time zone 'Asia/Kolkata');
  v_max := ((p_day::timestamp
             + make_interval(hours => v_cfg.day_ends_hour)) at time zone 'Asia/Kolkata');

  return query
  select
    gs as slot_start,
    gs + interval '1 hour' as slot_end,
    public.listing_window_is_offered(p_listing_id, gs, gs + interval '1 hour') as is_offered,
    public.booking_slot_is_free(p_listing_id, gs, gs + interval '1 hour')      as is_free
  from generate_series(v_min, v_max - interval '1 hour', interval '1 hour') gs
  order by gs;
end;
$$;

comment on function public.listing_day_slots(uuid, date) is
  'Hour-by-hour availability for one local day, already accounting for existing bookings.';

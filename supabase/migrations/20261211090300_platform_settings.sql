-- =============================================================================
-- SpaceShare | Migration 03 | Platform settings
-- Owner: Member 1 (Backend & Database Lead)
--
-- Why a table and not constants in code:
--   Member 2's checkout must show the same commission Member 3's host earnings
--   calculator uses, and Member 1's booking RPC must be the thing that decides
--   it. Putting the rate in one row means one definition, changeable by an
--   admin without a deploy, and impossible to influence from the browser.
--
-- Contract:
--   * Only the service role or an admin may write this table (see RLS).
--   * anon/authenticated read exactly one row (id = true) via
--     public.platform_fee_view so the UI can label the fee honestly.
-- =============================================================================

create table public.platform_settings (
  -- One-row configuration table. `id` is a boolean primary key fixed to true:
  -- it forces "there is only ever one active configuration" at the type level.
  id                 boolean primary key default true not null,

  -- Commission, in basis points. 1000 bps = 10.00%.
  commission_bps     integer not null default 1000,

  -- How long a booking hold survives before the slot is released.
  hold_minutes       integer not null default 15,

  -- Free-cancellation default when a listing does not override it.
  default_cancel_free_hours integer not null default 2,

  -- Currency is fixed for the prototype; kept explicit so the paise convention
  -- is documented in data, not just in comments.
  currency_code      text not null default 'INR',

  -- Booking window the marketplace exposes by default (local time, Asia/Kolkata)
  day_starts_hour    smallint not null default 6,
  day_ends_hour      smallint not null default 24,

  -- Distance the public map/listing search may reveal for a listing.
  public_location_fuzz_meters integer not null default 111,

  -- Legal display copy that must accompany third-party data (OCM is CC BY 4.0).
  station_attribution_text text not null default
    'Charger data sourced from Open Charge Map (CC BY 4.0). Public listings do not prove live availability.',

  updated_at         timestamptz not null default now(),

  constraint platform_settings_single_row check (id),
  constraint platform_settings_commission_sane check (commission_bps between 0 and 2500),
  constraint platform_settings_hold_sane check (hold_minutes between 1 and 120),
  constraint platform_settings_cancel_sane check (default_cancel_free_hours between 0 and 744),
  constraint platform_settings_currency check (currency_code in ('INR')),
  constraint platform_settings_day_hours check (
    day_starts_hour between 0 and 23 and day_ends_hour between 1 and 24
    and day_ends_hour > day_starts_hour
  ),
  constraint platform_settings_fuzz_sane check (public_location_fuzz_meters between 50 and 5000)
);

insert into public.platform_settings (id) values (true)
on conflict (id) do nothing;

comment on table public.platform_settings is
  'Single-row platform configuration: commission basis points, hold lifetime, defaults.';
comment on column public.platform_settings.commission_bps is
  'Booking commission in basis points. 1000 = 10%. Never read from the browser.';

create trigger platform_settings_touch_updated_at
  before update on public.platform_settings
  for each row execute function public.touch_updated_at();

-- The one row everyone is allowed to see, narrowed so a future column added to
-- platform_settings (a payout account id, say) is not automatically public.
create or replace view public.platform_fee_view
with (security_invoker = true) as
select
  commission_bps,
  (commission_bps / 100.0)::numeric(6,2)  as commission_percent,
  hold_minutes,
  default_cancel_free_hours,
  currency_code,
  day_starts_hour,
  day_ends_hour,
  station_attribution_text
from public.platform_settings
where id = true;

comment on view public.platform_fee_view is
  'The only platform configuration values exposed to clients.';

-- -----------------------------------------------------------------------------
-- Server-side price calculation, callable by any signed-in user.
-- This is the ONLY way Member 2 may compute a checkout total: it quotes the
-- platform's own numbers instead of the browser inventing them.
-- -----------------------------------------------------------------------------
create or replace function public.quote_listing_price(
  p_listing_id uuid,
  p_quantity   integer
)
returns table (
  unit_price_paise   bigint,
  price_unit         text,
  quantity           integer,
  subtotal_paise     bigint,
  service_fee_bps    integer,
  service_fee_paise  bigint,
  cleaning_fee_paise bigint,
  deposit_paise      bigint,
  total_paise        bigint,
  currency_code      text
)
language plpgsql
stable
-- SECURITY INVOKER on purpose: the listing read must go through RLS, so a
-- caller cannot use a quote to price a draft or an archived listing they are
-- not allowed to see. It returns 0 rows in that case rather than a price.
security invoker
as $$
declare
  v_unit_price bigint;
  v_unit       text;
  v_cleaning   bigint;
  v_deposit    bigint;
  v_bps        integer;
  v_currency   text;
  v_subtotal   bigint;
  v_fee        bigint;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 744 then
    raise exception 'quote_quantity_invalid' using errcode = '22023';
  end if;

  -- Explicit column list: the quote never touches the precise location columns.
  select l.price_paise, l.price_unit,
         coalesce(l.cleaning_fee_paise, 0), coalesce(l.deposit_paise, 0)
    into v_unit_price, v_unit, v_cleaning, v_deposit
  from public.listings l
  where l.id = p_listing_id;

  if not found then
    return;                          -- invisible under RLS: no row, no price
  end if;

  -- Read the fee through platform_fee_view, NOT platform_settings.
  -- This function is SECURITY INVOKER, and platform_settings is RLS-locked to
  -- admins only. Reading the base table here made every non-admin quote return
  -- NULL for service_fee_paise, total_paise and currency_code -- a quote with no
  -- total. platform_fee_view is the deliberate DEFINER projection of exactly the
  -- values clients are allowed to see, so it is the right source for a client-facing
  -- price. (It is restated as security_invoker = false in the RLS migration.)
  select fv.commission_bps, fv.currency_code
    into v_bps, v_currency
  from public.platform_fee_view fv;

  v_subtotal := v_unit_price * p_quantity;
  v_fee      := public.fee_paise_from_bps(v_subtotal, v_bps);

  return query
  select
    v_unit_price,
    v_unit,
    p_quantity,
    v_subtotal,
    v_bps,
    v_fee,
    v_cleaning,
    v_deposit,
    v_subtotal + v_fee + v_cleaning + v_deposit,
    v_currency;
end;
$$;

comment on function public.quote_listing_price(uuid, integer) is
  'Canonical quote: unit price from the listing, fee from platform_settings. The only price source clients may use.';

-- =============================================================================
-- SpaceShare | Migration 00 | Extensions and shared helpers
-- Owner: Member 1 (Backend & Database Lead)
--
-- Purpose:
--   Installs the extensions every later migration depends on, and defines the
--   tiny set of shared primitives (money type rules, timestamp hygiene,
--   role checks) that the rest of the schema reuses.
--
-- Conventions used throughout the schema (see docs/backend/SCHEMA.md):
--   * Money is stored as an INTEGER number of paise. Never float, never INR.
--     Razorpay and every Indian payment provider work in paise, so storing
--     paise removes an entire class of rounding bugs.
--   * Every table has created_at / updated_at as TIMESTAMPTZ NOT NULL.
--   * Every primary key is a UUID (gen_random_uuid()).
--   * Enum-like columns are TEXT + a CHECK constraint, not a Postgres ENUM
--     type: adding a status later is a cheap CHECK swap, not a type migration.
--   * Geography columns live in the `extensions` schema (Supabase convention).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Extensions
-- postgis   : spatial typing + GiST spatial index for nearby station search.
-- btree_gist: lets a plain scalar column (uuid) participate in a GiST
--             EXCLUDE constraint, which is how overlapping bookings are
--             rejected by the database itself rather than by application code.
-- pgcrypto  : gen_random_uuid() is built in since PG13, but pgcrypto is kept
--             for token/id hashing used by webhook idempotency helpers.
-- -----------------------------------------------------------------------------
create extension if not exists postgis with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

comment on extension postgis is
  'SpaceShare uses geography(Point,4326) + GiST for EV station and listing proximity queries.';

-- -----------------------------------------------------------------------------
-- updated_at trigger function
-- Applied to every mutable table. Kept as a trigger (not a client responsibility)
-- so no code path can forget to stamp a row.
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.touch_updated_at() is
  'BEFORE UPDATE trigger that always stamps updated_at.';

-- -----------------------------------------------------------------------------
-- Money helpers
-- SpaceShare stores integer paise. These convert and derive rupee values so
-- no layer has to remember the divide-by-100 rule.
-- -----------------------------------------------------------------------------
create or replace function public.paise_to_inr(p_paise bigint)
returns numeric(12,2)
language sql
immutable
parallel safe
as $$
  select round((p_paise::numeric / 100.0), 2)
$$;

comment on function public.paise_to_inr(bigint) is
  'Converts an integer paise amount to a display INR value with 2 decimals.';

create or replace function public.inr_to_paise(p_inr numeric)
returns bigint
language sql
immutable
parallel safe
as $$
  select (round(p_inr::numeric * 100.0))::bigint
$$;

comment on function public.inr_to_paise(numeric) is
  'Converts a rupee amount to integer paise. Server-side pricing always ends here.';

-- -----------------------------------------------------------------------------
-- Platform fee helper
-- The booking commission is DATA (platform_settings), not code, so it can be
-- changed without a deploy and is never read from the browser.
-- Default: 1000 basis points = 10%.
-- -----------------------------------------------------------------------------
create or replace function public.fee_paise_from_bps(p_amount_paise bigint, p_bps integer)
returns bigint
language sql
immutable
parallel safe
as $$
  -- half-up rounding on integer basis points
  select ((p_amount_paise * p_bps + 5000) / 10000)::bigint
$$;

comment on function public.fee_paise_from_bps(bigint, integer) is
  'Applies a basis-point commission to a paise amount with half-up rounding.';

-- -----------------------------------------------------------------------------
-- Booking status helper
-- A booking counts as "holding the slot" only in these states. The EXCLUDE
-- constraint on bookings and every availability query use this exact list,
-- so there is one definition of "this time window is taken".
-- -----------------------------------------------------------------------------
create or replace function public.booking_status_holds_slot(p_status text)
returns boolean
language sql
immutable
parallel safe
as $$
  select p_status in ('held', 'pending_payment', 'confirmed')
$$;

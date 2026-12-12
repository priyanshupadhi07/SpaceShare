-- =============================================================================
-- SpaceShare | Migration 10 | Booking & Listing RPC Functions
-- Owner: Member 1 (Backend & Database Lead)
--
-- Acceptance criterion this migration answers:
--   "Server-side RPCs prevent price/status forgery and enforce state machines."
--
-- All functions are SECURITY DEFINER with pinned search_path = ''
-- so they can read platform_settings, listings, bookings without the caller
-- having direct SELECT grant on those tables.
--
-- Exception handling: SQLSTATE 23P01 (exclusion_violation) is caught and
-- remapped to 'slot_already_booked' to return HTTP 409 instead of a raw
-- constraint violation.
-- =============================================================================

-- =============================================================================
-- 1. LISTING MANAGEMENT RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- create_listing
-- Creates a new listing as a draft owned by the caller.
-- The caller cannot set status, owner_id, view_count, or published_at.
-- -----------------------------------------------------------------------------
create or replace function public.create_listing(
  p_title              text,
  p_kind               text,
  p_price_paise        bigint,
  p_price_unit         text,
  p_description        text default null,
  p_deposit_paise      bigint default 0,
  p_cleaning_fee_paise bigint default 0,
  p_locality           text default null,
  p_city               text default 'Delhi NCR',
  p_state              text default 'Delhi',
  p_pincode            text default null,
  p_society_name       text default null,
  p_min_duration_value integer default 1,
  p_max_duration_value integer default null,
  p_booking_lead_minutes integer default 30,
  p_cancel_free_hours  integer default 2,
  p_instant_booking    boolean default false,
  p_covered_parking    boolean default null,
  p_vehicles_allowed   text[] default '{}',
  p_access_notes       text default null,
  p_ev_compatible      boolean default false,
  p_charge_speed_kw    numeric(6,2) default null,
  p_outlet_type        text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- owner_id is NOT NULL with no default: without it every create_listing call
  -- fails with "null value in column owner_id". The caller is the owner, taken
  -- from the JWT -- never from a parameter, so nobody can create a listing for
  -- someone else. listings_force_draft_owner re-checks this and still overrides
  -- status/published_at/view_count, so the caller has no say in those columns.
  --
  -- public_point is deliberately absent: listings_guard recomputes it from
  -- listing_locations, so a value supplied here would be thrown away anyway.
  insert into public.listings (
    id,
    owner_id,
    title,
    description,
    kind,
    price_paise,
    price_unit,
    deposit_paise,
    cleaning_fee_paise,
    locality,
    city,
    state,
    pincode,
    society_name,
    min_duration_value,
    max_duration_value,
    booking_lead_minutes,
    cancel_free_hours,
    instant_booking,
    covered_parking,
    vehicles_allowed,
    access_notes,
    ev_compatible,
    charge_speed_kw,
    outlet_type
  )
  values (
    gen_random_uuid(),
    public.jwt_claim('sub')::uuid,
    p_title,
    p_description,          -- description before kind, matching the column order
    p_kind,                 -- above. Reordering this list was the original bug:
    p_price_paise,          -- title/kind/price/description were shifted by one.
    p_price_unit,
    p_deposit_paise,
    p_cleaning_fee_paise,
    p_locality,
    p_city,
    p_state,
    p_pincode,
    p_society_name,
    p_min_duration_value,
    p_max_duration_value,
    p_booking_lead_minutes,
    p_cancel_free_hours,
    p_instant_booking,
    p_covered_parking,
    p_vehicles_allowed,
    p_access_notes,
    p_ev_compatible,
    p_charge_speed_kw,
    p_outlet_type
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.create_listing(
  text, text, bigint, text, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text
) is 'Creates a new listing as draft owned by the caller. Returns the new listing ID.';

grant execute on function public.create_listing(
  text, text, bigint, text, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text
) to authenticated;

-- -----------------------------------------------------------------------------
-- update_listing
-- Updates an existing listing. Only the owner or admin may update.
-- Status transitions are enforced through the listings_edit_guard trigger.
-- -----------------------------------------------------------------------------
create or replace function public.update_listing(
  p_listing_id uuid,
  p_title              text default null,
  p_description        text default null,
  p_price_paise        bigint default null,
  p_price_unit         text default null,
  p_deposit_paise      bigint default null,
  p_cleaning_fee_paise bigint default null,
  p_locality           text default null,
  p_city               text default null,
  p_state              text default null,
  p_pincode            text default null,
  p_society_name       text default null,
  p_min_duration_value integer default null,
  p_max_duration_value integer default null,
  p_booking_lead_minutes integer default null,
  p_cancel_free_hours  integer default null,
  p_instant_booking    boolean default null,
  p_covered_parking    boolean default null,
  p_vehicles_allowed   text[] default null,
  p_access_notes       text default null,
  p_ev_compatible      boolean default null,
  p_charge_speed_kw    numeric(6,2) default null,
  p_outlet_type        text default null,
  p_status             text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ownership is checked here, in code, NOT left to RLS.
  -- This function is SECURITY DEFINER: it runs as its owner, so the listings
  -- RLS policies do not apply inside it. Without this guard any signed-in user
  -- could reprice or retitle somebody else's listing -- verified in the local
  -- stack, where a non-owner set another host's title and dropped its price to
  -- 1 paise. owns_listing() or is_admin() is the exact pair the listings write
  -- policy uses, so the RPC and the policy now agree.
  if not (public.owns_listing(p_listing_id) or public.is_admin()) then
    raise exception 'listing_not_owned_by_caller' using errcode = '42501';
  end if;

  update public.listings
  set
    title              = coalesce(p_title, title),
    description        = coalesce(p_description, description),
    price_paise        = coalesce(p_price_paise, price_paise),
    price_unit         = coalesce(p_price_unit, price_unit),
    deposit_paise      = coalesce(p_deposit_paise, deposit_paise),
    cleaning_fee_paise = coalesce(p_cleaning_fee_paise, cleaning_fee_paise),
    locality           = coalesce(p_locality, locality),
    city               = coalesce(p_city, city),
    state              = coalesce(p_state, state),
    pincode            = coalesce(p_pincode, pincode),
    society_name       = coalesce(p_society_name, society_name),
    min_duration_value = coalesce(p_min_duration_value, min_duration_value),
    max_duration_value = coalesce(p_max_duration_value, max_duration_value),
    booking_lead_minutes = coalesce(p_booking_lead_minutes, booking_lead_minutes),
    cancel_free_hours  = coalesce(p_cancel_free_hours, cancel_free_hours),
    instant_booking    = coalesce(p_instant_booking, instant_booking),
    covered_parking    = coalesce(p_covered_parking, covered_parking),
    vehicles_allowed   = coalesce(p_vehicles_allowed, vehicles_allowed),
    access_notes       = coalesce(p_access_notes, access_notes),
    ev_compatible      = coalesce(p_ev_compatible, ev_compatible),
    charge_speed_kw    = coalesce(p_charge_speed_kw, charge_speed_kw),
    outlet_type        = coalesce(p_outlet_type, outlet_type),
    status             = coalesce(p_status, status)
  where id = p_listing_id;

  return found;
end;
$$;

comment on function public.update_listing(
  uuid, text, text, bigint, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text, text
) is 'Updates an existing listing. Only owner or admin may update. Returns true if found and updated.';

grant execute on function public.update_listing(
  uuid, text, text, bigint, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- publish_listing
-- Publishes a listing to live status. Host must be verified (or admin).
-- The public_point is derived from listing_locations by the trigger.
-- -----------------------------------------------------------------------------
create or replace function public.publish_listing(p_listing_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Own listing only. See the note in update_listing: SECURITY DEFINER skips the
  -- listings RLS policies, and listings_edit_guard only refuses a status step that
  -- is illegal in itself (pending_review -> live is legal), not one performed by a
  -- stranger. Without this guard any signed-in user could push someone else's
  -- pending listing onto the marketplace.
  if not (public.owns_listing(p_listing_id) or public.is_admin()) then
    raise exception 'listing_not_owned_by_caller' using errcode = '42501';
  end if;

  -- A brand-new listing is 'draft' (listings_force_draft_owner forces that on
  -- insert), and listings_edit_guard allows draft -> live straight away for a
  -- verified host. Filtering on status = 'pending_review' only meant the RPC every
  -- host actually needs: it matched nothing on a fresh draft and returned false
  -- with no explanation. Both real starting states are accepted here, and the
  -- triggers keep deciding what is legal -- listings_guard still refuses to make a
  -- charger live without a connector, still refuses an unverified non-admin host
  -- (listing_requires_verified_host_to_publish), still requires a location
  -- (listing_requires_location_to_publish), and listings_edit_guard still rejects
  -- the illegal steps. So 'draft' here cannot be used to skip moderation of an
  -- unverified host.
  update public.listings
  set status = 'live',
      published_at = coalesce(published_at, now())
  where id = p_listing_id
    and status in ('draft', 'pending_review');

  return found;
end;
$$;

comment on function public.publish_listing(uuid) is
  'Publishes the caller''s own draft or pending_review listing to live status. Returns true if found and updated; the listings triggers still enforce verification, a location and a connector.';

grant execute on function public.publish_listing(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- set_listing_location
-- Sets the precise location for a listing. This must be done before publishing.
-- The public_point is derived automatically by the trigger.
-- -----------------------------------------------------------------------------
create or replace function public.set_listing_location(
  p_listing_id uuid,
  p_point      extensions.geography(Point,4326),
  p_address_1  text default null,
  p_address_2  text default null,
  p_landmark   text default null,
  p_entry_notes text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Own listing only, and see the ownership note in update_listing. This is the
  -- more serious one of the three: listing_locations holds the PRECISE point plus
  -- the street address, and its RLS write policy (owns_listing or is_admin) is
  -- skipped entirely by a SECURITY DEFINER function. Verified in the local stack:
  -- a non-owner overwrote another host's address_line1 and moved its precise
  -- point. The public listing only ever shows a fuzzed public_point, so this RPC
  -- is the only door to the exact address -- it has to be locked to the owner.
  if not (public.owns_listing(p_listing_id) or public.is_admin()) then
    raise exception 'listing_not_owned_by_caller' using errcode = '42501';
  end if;

  insert into public.listing_locations (
    listing_id,
    point,
    address_line1,
    address_line2,
    landmark,
    entry_notes
  )
  values (
    p_listing_id,
    p_point,
    p_address_1,
    p_address_2,
    p_landmark,
    p_entry_notes
  )
  on conflict (listing_id) do update
    set point = excluded.point,
        address_line1 = coalesce(excluded.address_line1, listing_locations.address_line1),
        address_line2 = coalesce(excluded.address_line2, listing_locations.address_line2),
        landmark = coalesce(excluded.landmark, listing_locations.landmark),
        entry_notes = coalesce(excluded.entry_notes, listing_locations.entry_notes);

  return true;
end;
$$;

comment on function public.set_listing_location(
  uuid, extensions.geography(Point,4326), text, text, text, text
) is 'Sets the precise location for a listing. Returns true on success.';

grant execute on function public.set_listing_location(
  uuid, extensions.geography(Point,4326), text, text, text, text
) to authenticated;

-- -----------------------------------------------------------------------------
-- add_listing_connector
-- Adds a connector to a charger listing.
-- -----------------------------------------------------------------------------
create or replace function public.add_listing_connector(
  p_listing_id uuid,
  p_connector_type text,
  p_current_type text default 'Unknown',
  p_power_kw numeric(6,2) default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Own listing only. See the ownership note in set_listing_location: the
  -- listing_connectors write policy (owns_listing or is_admin) is skipped by this
  -- SECURITY DEFINER function, so the check has to live here. A connector row is
  -- what makes a charger listing publishable at all (listings_guard requires one),
  -- so letting a stranger add one is a way to alter somebody else's offer.
  if not (public.owns_listing(p_listing_id) or public.is_admin()) then
    raise exception 'listing_not_owned_by_caller' using errcode = '42501';
  end if;

  -- Validate against the same vocabulary the CHECK uses, before the insert.
  -- connector_type_values() is the single source both sides read, so this cannot
  -- drift from the constraint. Without it a mistyped value reached the table and
  -- Postgres answered with listing_connectors_type_value plus the whole rejected
  -- row, which is a confusing error for a client and leaks the row contents into
  -- the API response. Now the caller gets the list of accepted values.
  if not (p_connector_type = any (public.connector_type_values())) then
    raise exception 'connector_type_invalid: % (accepted: %)',
      p_connector_type, array_to_string(public.connector_type_values(), ', ')
      using errcode = '23514';
  end if;
  if not (p_current_type = any (public.current_type_values())) then
    raise exception 'current_type_invalid: % (accepted: %)',
      p_current_type, array_to_string(public.current_type_values(), ', ')
      using errcode = '23514';
  end if;

  insert into public.listing_connectors (
    listing_id,
    connector_type,
    current_type,
    power_kw
  )
  values (
    p_listing_id,
    p_connector_type,
    p_current_type,
    p_power_kw
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.add_listing_connector(uuid, text, text, numeric(6,2)) is 'Adds a connector to a charger listing. Returns the new connector ID.';

grant execute on function public.add_listing_connector(uuid, text, text, numeric(6,2)) to authenticated;


-- =============================================================================
-- 2. BOOKING WORKFLOW RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- create_booking_hold
-- Creates a hold on a listing slot. Hold is released after hold_minutes.
-- This is the first step in the booking flow; the guest must complete payment
-- before the hold expires or the slot becomes available to others.
--
-- Returns the booking ID on success, or raises an exception if:
-- - Listing not found
-- - Listing not live
-- - Slot not offered (by host availability)
-- - Slot already booked (exclusion violation)
-- -----------------------------------------------------------------------------
create or replace function public.create_booking_hold(
  p_listing_id uuid,
  p_starts_at  timestamptz,
  p_ends_at    timestamptz,
  p_quantity   integer,
  p_guest_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_host_id uuid;
begin
  -- Release any expired holds first
  perform public.release_expired_holds();

  -- Get the listing to verify it exists and is live
  select owner_id into v_host_id from public.listings
  where id = p_listing_id and status = 'live';

  if not found then
    raise exception 'listing_not_live_for_booking' using errcode = '23503';
  end if;

  -- Check if the slot is offered by the host
  if not public.listing_window_is_offered(p_listing_id, p_starts_at, p_ends_at) then
    raise exception 'listing_slot_not_offered' using errcode = '23505';
  end if;

  -- Check if slot is free (no overlapping bookings that hold a slot)
  if not public.booking_slot_is_free(p_listing_id, p_starts_at, p_ends_at) then
    raise exception 'slot_already_booked' using errcode = '23P01';
  end if;

  -- Create the hold booking
  insert into public.bookings (
    id,
    listing_id,
    driver_id,
    host_id,
    status,
    starts_at,
    ends_at,
    quantity,
    guest_note
  )
  values (
    gen_random_uuid(),
    p_listing_id,
    public.jwt_claim('sub')::uuid,
    v_host_id,
    'held',
    p_starts_at,
    p_ends_at,
    p_quantity,
    p_guest_note
  )
  returning id into v_booking_id;

  -- Audit the hold creation
  perform public.write_audit('booking.create_hold', 'bookings', v_booking_id::text);

  return v_booking_id;
exception
  when exclusion_violation then
    raise exception 'slot_already_booked'
      using errcode = '23P01';
end;
$$;

comment on function public.create_booking_hold(uuid, timestamptz, timestamptz, integer, text) is
  'Creates a booking hold. Returns booking ID or raises slot_already_booked (SQLSTATE 23P01).';

grant execute on function public.create_booking_hold(uuid, timestamptz, timestamptz, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- approve_booking_request
-- Host approves a booking request, moving it from 'requested' to 'held'.
-- This gives the host a chance to review before the hold expires.
-- -----------------------------------------------------------------------------
create or replace function public.approve_booking_request(p_booking_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_driver_id  uuid;
  v_status     text;
begin
  select id, driver_id, status into v_booking_id, v_driver_id, v_status
  from public.bookings
  where id = p_booking_id
    and host_id = public.jwt_claim('sub')::uuid;

  if not found then
    raise exception 'booking_not_found_or_not_owned' using errcode = '42501';
  end if;

  if v_status <> 'requested' then
    raise exception 'booking_not_in_request_state' using errcode = '23514';
  end if;

  update public.bookings
  set status = 'held',
      hold_expires_at = now() + (
        (select hold_minutes from public.platform_settings where id = true) * interval '1 minute'
      )
  where id = p_booking_id;

  perform public.write_audit('booking.approved', 'bookings', p_booking_id::text);

  return v_booking_id;
end;
$$;

comment on function public.approve_booking_request(uuid) is
  'Host approves a booking request, moving it to held status. Returns booking ID.';

grant execute on function public.approve_booking_request(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- confirm_booking
-- Confirms a booking after payment is captured.
-- Moves from 'held'/'pending_payment' to 'confirmed'.
--
-- DEMO-SCOPE, MEMBERS 1 AND 4: this RPC is the placeholder for the payment step.
-- Razorpay is deferred, so there is no webhook and no gateway signature to trust,
-- and this function is what lets the booking flow be demoed end to end. What it
-- may NOT do is pretend to be the real thing:
--   * It is called by the DRIVER only. The driver is the party who pays, so the
--     driver is the only party allowed to report "I paid". A host who could call
--     this would mark somebody else's booking paid and write a payments row into
--     that guest's ledger. Host-side confirmation belongs to the webhook.
--   * p_payment_id is recorded, not verified. It lands in payments.provider_payment_id
--     with provider = 'razorpay', so a demo payment row is distinguishable from a
--     real one only by the absence of a payment_events webhook row. When the real
--     gateway lands, this call must move behind is_service_role() and be driven by
--     the Razorpay webhook, not by the browser. Recorded in docs/backend/API_CONTRACT.md
--     as the one remaining browser-callable payment path.
-- The money itself stays server-computed: payments_guard() pins amount_paise to
-- booking.total_paise and payer_id to booking.driver_id, so no amount here is
-- browser-supplied, and bookings_guard() now refuses a payment_status change that
-- is not part of a legal status transition.
-- -----------------------------------------------------------------------------
create or replace function public.confirm_booking(
  p_booking_id uuid,
  p_payment_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_status     text;
  v_driver_id  uuid;
begin
  select id, status, driver_id into v_booking_id, v_status, v_driver_id
  from public.bookings
  where id = p_booking_id
    and driver_id = public.jwt_claim('sub')::uuid;

  if not found then
    raise exception 'booking_not_found_or_not_driver' using errcode = '42501';
  end if;

  if v_status <> 'held' and v_status <> 'pending_payment' then
    raise exception 'booking_not_in_confirmable_state' using errcode = '23514';
  end if;

  -- Create the payment record BEFORE moving the booking.
  --
  -- The order is not cosmetic. bookings_guard() (Migration 04) raises
  -- booking_confirmation_needs_payment for any booking that becomes 'confirmed'
  -- with no captured payment row behind it -- a trigger, not a CHECK; see the note
  -- in that migration for why a CHECK cannot carry this rule. So this function has
  -- to write the payment first and the status second. If they were swapped, the
  -- booking UPDATE would raise and the whole call would fail.
  -- measured: hold -> confirm_booking() returns the booking id and leaves
  --   status confirmed | payment_status paid | one payments row
  --   provider manual_simulated | status captured | amount_paise 340000
  --   (the booking's frozen total, not a value anyone sent), payer = the driver.
  -- A second call on the same booking raises booking_not_in_confirmable_state, and
  -- the booking still has exactly one payment row.
  --
  -- provider is 'manual_simulated', NOT the column default 'razorpay': no gateway
  -- was involved, nothing was signed, no payment_events row exists. The enum has a
  -- value that says exactly that, and using it keeps every demo payment separable
  -- from a real one in a later audit. When Razorpay lands, the webhook writes the
  -- 'razorpay' rows -- not this function.
  --
  -- Amount is deliberately absent: payments_guard() pins amount_paise to the
  -- booking's frozen total_paise and payer_id to its driver, so no money here is
  -- browser-supplied.
  insert into public.payments (
    booking_id,
    payer_id,
    provider,
    status,
    provider_payment_id
  )
  values (
    p_booking_id,
    v_driver_id,
    'manual_simulated',
    'captured',
    p_payment_id
  );

  update public.bookings
  set status = 'confirmed',
      confirmed_at = now(),
      payment_status = 'paid'
  where id = p_booking_id;

  perform public.write_audit('booking.confirmed', 'bookings', p_booking_id::text);

  return v_booking_id;
end;
$$;

comment on function public.confirm_booking(uuid, uuid) is
  'Confirms a booking after payment. Moves from held/pending_payment to confirmed.';

grant execute on function public.confirm_booking(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- cancel_booking
-- Cancels a booking. Free cancellation window applies.
-- - Guest can cancel while cancel_free_hours after booking creation (status -> 'cancelled')
-- - Host can cancel while cancel_free_hours after booking creation
-- - After free window, status -> 'refunded' (requires refund process)
-- -----------------------------------------------------------------------------
create or replace function public.cancel_booking(
  p_booking_id uuid,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_status     text;
  v_driver_id  uuid;
  v_host_id    uuid;
  v_total_paise bigint;
  v_subtotal_paise bigint;
  v_service_fee_paise bigint;
  v_cleaning_fee_paise bigint;
  v_deposit_paise bigint;
  v_cancel_free_hours integer;
  v_is_free boolean;
begin
  select id, status, driver_id, host_id, total_paise,
         subtotal_paise, service_fee_paise, cleaning_fee_paise, deposit_paise,
         (select default_cancel_free_hours from public.platform_settings where id = true)
  into v_booking_id, v_status, v_driver_id, v_host_id, v_total_paise,
       v_subtotal_paise, v_service_fee_paise, v_cleaning_fee_paise, v_deposit_paise,
       v_cancel_free_hours
  from public.bookings
  where id = p_booking_id
    and (driver_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid);

  if not found then
    raise exception 'booking_not_found_or_not_participant' using errcode = '42501';
  end if;

  if v_status in ('completed', 'no_show', 'refunded') then
    raise exception 'booking_already_settled' using errcode = '23514';
  end if;

  if v_status in ('cancelled', 'expired') then
    raise exception 'booking_already_cancelled' using errcode = '23514';
  end if;

  -- Check if within free cancellation window
  v_is_free := (now() - (select created_at from public.bookings where id = p_booking_id)) < (v_cancel_free_hours * interval '1 hour');

  if v_status in ('held', 'pending_payment', 'confirmed') then
    update public.bookings
    set status = case when v_is_free then 'cancelled' else 'refunded' end,
        cancelled_at = now(),
        cancellation_reason = coalesce(p_reason, 'cancelled_by_' || case when v_driver_id = public.jwt_claim('sub')::uuid then 'guest' else 'host' end)
    where id = p_booking_id;
  end if;

  perform public.write_audit('booking.cancelled', 'bookings', p_booking_id::text);

  return v_booking_id;
end;
$$;

comment on function public.cancel_booking(uuid, text) is
  'Cancels a booking. Free window determines if refund is needed. Returns booking ID.';

grant execute on function public.cancel_booking(uuid, text) to authenticated;


-- =============================================================================
-- 3. REFUND & PAYOUT RECORDING RPCs (Service role only)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- record_refund
-- Service role function to record a refund processed by the payment provider.
-- -----------------------------------------------------------------------------
create or replace function public.record_refund(
  p_refund_id uuid,
  p_booking_id uuid,
  p_amount_paise bigint,
  p_status text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund_id uuid;
begin
  if not public.is_service_role() then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  select id into v_refund_id
  from public.refunds
  where booking_id = p_booking_id;

  if found then
    update public.refunds
    set status = p_status,
        amount_paise = p_amount_paise,
        provider_refund_id = 'rfn_' || p_refund_id::text,
        processed_at = now(),
        updated_at = now()
    where id = v_refund_id;
  else
    insert into public.refunds (
      id,
      booking_id,
      status,
      amount_paise,
      provider_refund_id,
      requested_by
    )
    values (
      p_refund_id,
      p_booking_id,
      p_status,
      p_amount_paise,
      'rfn_' || p_refund_id::text,
      (select host_id from public.bookings where id = p_booking_id)
    )
    returning id into v_refund_id;
  end if;

  return v_refund_id;
end;
$$;

comment on function public.record_refund(uuid, uuid, bigint, text) is
  'Records a refund processed by the payment provider. Service role only.';

grant execute on function public.record_refund(uuid, uuid, bigint, text) to service_role;

-- -----------------------------------------------------------------------------
-- record_payout
-- Service role function to record a payout to a host.
-- -----------------------------------------------------------------------------
create or replace function public.record_payout(
  p_booking_id uuid,
  p_status text,
  p_provider_payout_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payout_id uuid;
  v_host_id uuid;
  v_gross_paise bigint;
  v_commission_paise bigint;
  v_net_paise bigint;
begin
  if not public.is_service_role() then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  select host_id, subtotal_paise, service_fee_paise into v_host_id, v_gross_paise, v_commission_paise
  from public.bookings
  where id = p_booking_id;

  if not found then
    raise exception 'booking_not_found' using errcode = '23503';
  end if;

  v_net_paise := v_gross_paise - v_commission_paise;

  insert into public.payouts (
    id,
    booking_id,
    host_id,
    status,
    gross_paise,
    commission_paise,
    net_payout_paise,
    provider_payout_id
  )
  values (
    gen_random_uuid(),
    p_booking_id,
    v_host_id,
    p_status,
    v_gross_paise,
    v_commission_paise,
    v_net_paise,
    p_provider_payout_id
  )
  returning id into v_payout_id;

  return v_payout_id;
end;
$$;

comment on function public.record_payout(uuid, text, text) is
  'Records a payout to a host. Service role only.';

grant execute on function public.record_payout(uuid, text, text) to service_role;

-- =============================================================================
-- 4. HELPER FUNCTIONS FOR STATUS CHECKS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- booking_is_cancelable
-- Returns true if a booking can be cancelled (is in a cancelable state
-- and within the free cancellation window or host is cancelling).
-- -----------------------------------------------------------------------------
create or replace function public.booking_is_cancelable(p_booking_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver_id uuid;
  v_host_id uuid;
  v_status text;
  v_created_at timestamptz;
  v_cancel_free_hours integer;
  v_is_guest boolean;
begin
  select driver_id, host_id, status, created_at
  into v_driver_id, v_host_id, v_status, v_created_at
  from public.bookings
  where id = p_booking_id;

  if not found then
    return false;
  end if;

  if v_status not in ('requested', 'held', 'pending_payment', 'confirmed') then
    return false;
  end if;

  v_cancel_free_hours := (select default_cancel_free_hours from public.platform_settings where id = true);
  v_is_guest := v_driver_id = public.jwt_claim('sub')::uuid;

  -- Guest can cancel within free window; host can cancel always (but may need refund)
  if v_is_guest then
    return (now() - v_created_at) < (v_cancel_free_hours * interval '1 hour');
  else
    return true;  -- Host can cancel, refund logic handled elsewhere
  end if;
end;
$$;

grant execute on function public.booking_is_cancelable(uuid) to authenticated;

-- =============================================================================
-- 5. GRANT PERMISSIONS
-- =============================================================================

-- Explicitly grant execute on all new functions
grant execute on function public.create_listing(
  text, text, bigint, text, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text
) to authenticated;

grant execute on function public.update_listing(
  uuid, text, text, bigint, text, bigint, bigint, text, text, text, text, text,
  integer, integer, integer, integer, boolean, boolean, text[], text, boolean,
  numeric(6,2), text, text
) to authenticated;

grant execute on function public.publish_listing(uuid) to authenticated;

grant execute on function public.set_listing_location(
  uuid, extensions.geography(Point,4326), text, text, text, text
) to authenticated;

grant execute on function public.add_listing_connector(uuid, text, text, numeric(6,2)) to authenticated;

grant execute on function public.create_booking_hold(uuid, timestamptz, timestamptz, integer, text) to authenticated;

grant execute on function public.approve_booking_request(uuid) to authenticated;

grant execute on function public.confirm_booking(uuid, uuid) to authenticated;

grant execute on function public.cancel_booking(uuid, text) to authenticated;

grant execute on function public.booking_is_cancelable(uuid) to authenticated;

-- Service role grants for refund/payout recording
grant execute on function public.record_refund(uuid, uuid, bigint, text) to service_role;
grant execute on function public.record_payout(uuid, text, text) to service_role;
-- =============================================================================
-- SpaceShare | Seed Data
-- Owner: Member 1 (Backend & Database Lead)
--
-- Purpose: Provides sample data for local development and testing.
-- Includes Delhi NCR parking listings and OCM EV station data.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Test accounts: auth.users + auth.identities
-- -----------------------------------------------------------------------------
-- seed.sql runs as the local postgres superuser, which GoTrue's own tables
-- allow. Inserting here (rather than "assuming users exist") is what makes the
-- demo accounts actually sign-in-able: the on_auth_user_created trigger then
-- creates the matching public.profiles row, so profiles below only have to
-- top up the columns auth does not know about (city, phone, avatar).
--
-- Login for every account below is the same demo password: spaceshare123
-- A local-only demo credential. It is not a production secret, and nothing
-- resembling a real person's credential belongs in this file.
--
-- email_confirmed_at is set so the accounts work even when email confirmations
-- are enabled; the identity row mirrors auth's own shape (identity_data->>'email'
-- is a generated column, so it must agree with the user row).
--
-- crypt() takes (password, salt) -- NOT (salt, password). Getting that order
-- backwards does not raise an error: pgcrypto quietly falls back to a 13-char
-- DES hash, GoTrue can never verify it, and every demo login returns
-- "Invalid login credentials". Do not swap these two arguments.
--
-- Three more things this insert must get right, or auth fails in ways that look
-- like a wrong password (each was verified against a real GoTrue signup):
--   * instance_id must be the nil UUID. GoTrue filters users by instance, and a
--     NULL one means "user not found" -> invalid_credentials.
--   * confirmation_token / recovery_token / email_change_token_new / email_change
--     must be '' , not NULL. GoTrue scans them into Go strings; a NULL makes the
--     login fail with 500 "Database error querying schema".
--     (email_change_token_current, phone_change*, reauthentication_token already
--      default to '' in the auth schema, so they are left out.)
--   * raw_user_meta_data must mirror identity_data: sub, email, full_name,
--     email_verified, phone_verified. A bare {"full_name": ...} is not what
--     auth writes and makes the two sides disagree.
with demo_users (id, full_name, email) as (
  values
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Priya Sharma', 'priya@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid, 'Rahul Mehta',  'rahul@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567892'::uuid, 'Admin User',   'admin@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid, 'Sneha Verma',  'sneha@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid, 'Amit Patel',   'amit@example.com')
)
insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  is_sso_user,
  is_anonymous
)
select
  '00000000-0000-0000-0000-000000000000'::uuid,
  u.id,
  'authenticated',
  'authenticated',
  u.email,
  extensions.crypt('spaceshare123', extensions.gen_salt('bf')),
  now(),
  '', '', '', '',
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'sub', u.id::text,
    'email', u.email,
    'full_name', u.full_name,
    'email_verified', true,
    'phone_verified', false
  ),
  now(), now(), false, false
from demo_users u
on conflict (id) do nothing;

with demo_users (id, full_name, email) as (
  values
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Priya Sharma', 'priya@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid, 'Rahul Mehta',  'rahul@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567892'::uuid, 'Admin User',   'admin@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid, 'Sneha Verma',  'sneha@example.com'),
    ('a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid, 'Amit Patel',   'amit@example.com')
)
insert into auth.identities (
  id,
  user_id,
  provider_id,
  provider,
  identity_data,
  created_at,
  updated_at
)
select
  u.id,
  u.id,
  u.id::text,
  'email',
  jsonb_build_object(
    'sub', u.id::text,
    'email', u.email,
    'full_name', u.full_name,
    'email_verified', true,
    'phone_verified', false
  ),
  now(), now()
from demo_users u
on conflict (provider_id, provider) do nothing;

-- -----------------------------------------------------------------------------
-- Test Profiles
-- handle_new_auth_user() already created these rows from the auth inserts above.
-- The upsert below is what adds city and phone and keeps the seeded names
-- authoritative, so the seed stays correct on a re-run too.
-- -----------------------------------------------------------------------------
-- Avatar storage paths follow format: avatars/{user_uuid}/avatar.jpg
-- These are created in the storage bucket during development
insert into public.profiles (
  id, full_name, email, phone, city, is_visible
) values
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'Priya Sharma',
    'priya@example.com',
    '+919876543210',
    'New Delhi',
    true
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    'Rahul Mehta',
    'rahul@example.com',
    '+919123456789',
    'Gurgaon',
    true
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567892'::uuid,
    'Admin User',
    'admin@example.com',
    '+919999999999',
    'Delhi',
    true
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid,
    'Sneha Verma',
    'sneha@example.com',
    '+919876543211',
    'Noida',
    true
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid,
    'Amit Patel',
    'amit@example.com',
    '+919876543212',
    'Faridabad',
    true
  )
on conflict (id) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      city = excluded.city,
      is_visible = excluded.is_visible;

-- Set avatar paths for test users
update public.profiles
   set avatar_path = 'avatars/a1b2c3d4-e5f6-7890-abcd-ef1234567890/avatar.jpg'
 where id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid;

update public.profiles
   set avatar_path = 'avatars/a1b2c3d4-e5f6-7890-abcd-ef1234567892/avatar.jpg'
 where id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567892'::uuid;

-- -----------------------------------------------------------------------------
-- Test user roles
-- -----------------------------------------------------------------------------
insert into public.user_roles (user_id, role) values
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'host'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    'driver'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567892'::uuid,
    'admin'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid,
    'host'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid,
    'driver'
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Test verifications (approve the host accounts)
-- -----------------------------------------------------------------------------
insert into public.verifications (
  user_id,
  provider,
  status,
  consent_at,
  verified_at
) values
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'kyc_vendor',
    'approved',
    now() - interval '30 days',
    now() - interval '29 days'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid,
    'kyc_vendor',
    'approved',
    now() - interval '60 days',
    now() - interval '59 days'
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Sample Listings - Delhi NCR Parking
-- -----------------------------------------------------------------------------

-- Listing 1: Parking spot near Connaught Place, Delhi
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  description,
  locality,
  city,
  state,
  pincode,
  society_name,
  price_paise,
  price_unit,
  deposit_paise,
  cleaning_fee_paise,
  min_duration_value,
  max_duration_value,
  booking_lead_minutes,
  cancel_free_hours,
  instant_booking,
  covered_parking,
  vehicles_allowed,
  access_notes,
  ev_compatible,
  public_point
) values (
  'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'parking',
  'Covered Car Parking - Connaught Place',
  'Secure covered parking spot in the heart of Delhi. 5-minute walk from Rajiv Chowk metro. Ideal for business meetings or late night safety.',
  'Connaught Place',
  'Delhi',
  'Delhi',
  '110001',
  'Shah House',
  300000,  -- ₹3,000/day
  'day',
  50000,   -- ₹500 refundable deposit
  20000,   -- ₹200 cleaning fee
  1,
  30,
  60,
  2,
  true,
  true,
  ARRAY['car', 'suv'],
  'Gate 2, tell security "SpaceShare booking"',
  false,
  extensions.st_setsrid(extensions.st_makepoint(77.2167, 28.6317), 4326)::extensions.geography
);

-- Listing 2: Budget parking near Rajiv Chowk
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  description,
  locality,
  city,
  state,
  pincode,
  society_name,
  price_paise,
  price_unit,
  deposit_paise,
  cleaning_fee_paise,
  min_duration_value,
  max_duration_value,
  booking_lead_minutes,
  cancel_free_hours,
  instant_booking,
  covered_parking,
  vehicles_allowed,
  access_notes,
  ev_compatible,
  public_point
) values (
  'b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'parking',
  'Budget Open Parking - Karol Bagh',
  'Affordable open parking near Karol Bagh metro. 3-minute walk to market, great for shopping trips.',
  'Karol Bagh',
  'Delhi',
  'Delhi',
  '110005',
  null,
  150000,  -- ₹1,500/day
  'day',
  0,
  10000,   -- ₹100 cleaning fee
  1,
  7,
  120,
  4,
  false,
  true,
  ARRAY['car', 'suv', 'bike', 'two_wheeler'],
  'Open air, no cover. Bring a mat if raining.',
  false,
  extensions.st_setsrid(extensions.st_makepoint(77.1840, 28.7345), 4326)::extensions.geography
);

-- Listing 3: EV Charger - Tata Tower Chowk
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  description,
  locality,
  city,
  state,
  pincode,
  society_name,
  price_paise,
  price_unit,
  deposit_paise,
  cleaning_fee_paise,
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
  outlet_type,
  public_point
) values (
  'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid,
  'charger',
  'Type 2 AC Charger - MG Road',
  '3.3kW Type 2 AC charger with dedicated parking spot. Perfect for topping up during meetings.',
  'MG Road',
  'Gurgaon',
  'Haryana',
  '122001',
  'DLF Corporate Center',
  150000,  -- ₹1,500/session (~4 hours)
  'session',
  0,
  0,
  1,
  4,
  30,
  2,
  true,
  false,
  ARRAY['car', 'suv'],
  'Ground floor, use parking space P-12',
  true,
  3.3,
  'single_phase',
  extensions.st_setsrid(extensions.st_makepoint(77.4287, 28.6139), 4326)::extensions.geography
);

-- Listing 4: EV Charger - Nehru Place
insert into public.listings (
  id,
  owner_id,
  kind,
  title,
  description,
  locality,
  city,
  state,
  pincode,
  society_name,
  price_paise,
  price_unit,
  deposit_paise,
  cleaning_fee_paise,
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
  outlet_type,
  public_point
) values (
  'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
  'charger',
  'CCS2 DC Fast Charger - Nehru Place',
  '50kW CCS2 DC fast charger. Quick 30-minute top-up for your EV. Located in the tech hub of Delhi.',
  'Nehru Place',
  'Delhi',
  'Delhi',
  '110054',
  'Nehru House',
  16000,  -- ₹160/kWh; quantity (kWh) is chosen at booking time
  'kwh',
  0,
  0,
  1,
  2,
  60,
  2,
  false,
  false,
  ARRAY['car', 'suv'],
  'Use the visitor parking, charger is in Level 2',
  true,
  50,
  'three_phase',
  extensions.st_setsrid(extensions.st_makepoint(77.2100, 28.5650), 4326)::extensions.geography
);

-- -----------------------------------------------------------------------------
-- Listing Photos
-- Format: listings/{listing_uuid}/{photo_uuid}.jpg
-- -----------------------------------------------------------------------------
insert into public.listing_photos (
  id,
  listing_id,
  storage_path,
  position,
  is_public,
  width_px,
  height_px
) values
  (
    'f1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'listings/b1a2c3d4-e5f6-7890-abcd-ef1234567890/photo-001.jpg',
    1,
    true,
    800,
    600
  ),
  (
    'f2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'listings/b1a2c3d4-e5f6-7890-abcd-ef1234567890/photo-002.jpg',
    2,
    true,
    800,
    600
  ),
  (
    'f3a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'listings/b2a2c3d4-e5f6-7890-abcd-ef1234567890/photo-001.jpg',
    1,
    true,
    1024,
    768
  ),
  (
    'f4a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'listings/c1a2c3d4-e5f6-7890-abcd-ef1234567890/photo-001.jpg',
    1,
    true,
    600,
    400
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Listing Connectors (for Charger listings)
-- -----------------------------------------------------------------------------
insert into public.listing_connectors (
  listing_id,
  connector_type,
  current_type,
  power_kw
) values
  (
    'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'Type 2 (AC)',
    'AC',
    3.3
  ),
  (
    'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'CCS2 (DC)',
    'DC',
    50.0
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Listing Locations (private: street address + precise position)
-- -----------------------------------------------------------------------------
-- listings_guard() derives listings.public_point from this table and refuses to
-- publish a listing that has no location row, so every demo listing needs one.
-- The point here is precise; the public copy is fuzzed to ~111m by the database.
insert into public.listing_locations (
  listing_id,
  point,
  address_line1,
  address_line2,
  landmark,
  entry_notes
) values
  (
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    extensions.st_setsrid(extensions.st_makepoint(77.21720, 28.63090), 4326)::extensions.geography,
    'Shah House, Barakhamba Road',
    'Level 2, Bay 14',
    'Rajiv Chowk Metro Exit 1',
    'Gate 2, tell security "SpaceShare booking"'
  ),
  (
    'b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    extensions.st_setsrid(extensions.st_makepoint(77.18490, 28.73380), 4326)::extensions.geography,
    'West Circus, Karol Bagh',
    null,
    'Karol Bagh Metro',
    'Open air, no cover.'
  ),
  (
    'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    extensions.st_setsrid(extensions.st_makepoint(77.42910, 28.61320), 4326)::extensions.geography,
    'DLF Corporate Center, MG Road',
    'Parking space P-12, Ground floor',
    'Rapid Metro MG Road',
    'Ground floor, use parking space P-12'
  ),
  (
    'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    extensions.st_setsrid(extensions.st_makepoint(77.21070, 28.56440), 4326)::extensions.geography,
    'Nehru Place, Plot 12',
    'Level 2 visitor parking',
    'Nehru Place Metro',
    'Visitor parking, charger on Level 2'
  )
on conflict (listing_id) do update
  set point         = excluded.point,
      address_line1 = excluded.address_line1,
      address_line2 = excluded.address_line2,
      landmark      = excluded.landmark,
      entry_notes   = excluded.entry_notes;

-- -----------------------------------------------------------------------------
-- Publish the demo listings
-- -----------------------------------------------------------------------------
-- Every insert lands as 'draft': listings_force_draft_owner() (BEFORE INSERT,
-- Migration 02) forces status='draft', published_at=null and view_count=0 so no
-- caller - not even a seed - can create a live listing directly. Publishing is
-- the guarded UPDATE path, and listings_guard() then stamps published_at and
-- derives public_point from listing_locations.
--
-- Preconditions are already met above: both hosts hold an approved verification,
-- and both charger listings have a connector row.
update public.listings
   set status = 'live'
 where id in (
   'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
   'b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
   'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
   'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid
 );

-- -----------------------------------------------------------------------------
-- Availability Rules - Delhi NCR (default 09:00-21:00)
-- Pre-populated for test listings
-- -----------------------------------------------------------------------------
-- Listing 1 (Connaught Place) - default 09:00-21:00 daily
-- Listing 2 (Karol Bagh) - same default
-- Charger listings have same defaults

insert into public.availability_rules (
  listing_id,
  weekday,
  start_time,
  end_time,
  effective_from,
  effective_until
) values
  -- Listing 1 - Weekdays
  ('b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 1, '09:00', '21:00', null, null),
  ('b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 2, '09:00', '21:00', null, null),
  ('b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 3, '09:00', '21:00', null, null),
  ('b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 4, '09:00', '21:00', null, null),
  ('b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 5, '09:00', '21:00', null, null),
  -- Listing 2 - 24x7 (extended hours)
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 0, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 1, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 2, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 3, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 4, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 5, '00:00', '23:59', null, null),
  ('b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 6, '00:00', '23:59', null, null),
  -- Charger listings
  ('c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 1, '09:00', '21:00', null, null),
  ('c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 2, '09:00', '21:00', null, null),
  ('d1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 1, '09:00', '21:00', null, null),
  ('d1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 2, '09:00', '21:00', null, null)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Demo booking history (so ratings, host earnings and the dashboard have data)
-- -----------------------------------------------------------------------------
-- Reviews can only exist on a COMPLETED booking (reviews_guard), and
-- listing_public.avg_rating / review_count read the reviews view. So a demo
-- marketplace with ratings needs completed bookings behind them.
--
-- Only the caller-supplied columns are written here: listing_id, driver_id,
-- window, quantity, status, payment_status, notes. bookings_guard() derives
-- host_id and the whole price snapshot (unit price, subtotal, the 10% service
-- fee, cleaning, deposit, total) from the listing and platform_settings, so the
-- seeded money is the database's own maths, not invented numbers. completed_at
-- is supplied because these rows are fixtures that start life already settled;
-- a real booking walks requested -> confirmed -> completed through the RPCs.
insert into public.bookings (
  id, listing_id, driver_id, starts_at, ends_at, quantity,
  status, payment_status, completed_at, confirmed_at, guest_note, host_note
) values
  -- Booking 1: Rahul books Priya's CP bay for a full day (₹3,000 + ₹200
  -- cleaning + ₹500 deposit + ₹300 fee = ₹4,000). Fake past dates are fine:
  -- the overlap constraint only cares about non-terminal statuses.
  (
    'b0010001-0000-4000-8000-000000000001'::uuid,
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,          -- CP parking, host Priya
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,          -- Rahul
    '2026-12-04 00:00:00+05:30', '2026-12-04 23:00:00+05:30', 1,
    'completed', 'paid',
    '2026-12-04 23:00:00+05:30', '2026-12-03 18:20:00+05:30',
    'Meeting at Rajiv Chowk all day.', 'Bay 14 kept free for you.'
  ),
  (
    'b0010002-0000-4000-8000-000000000002'::uuid,
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid,          -- Amit
    '2026-12-05 00:00:00+05:30', '2026-12-05 23:00:00+05:30', 1,
    'completed', 'paid',
    '2026-12-05 23:00:00+05:30', '2026-12-04 09:05:00+05:30',
    null, null
  ),
  (
    'b0010003-0000-4000-8000-000000000003'::uuid,
    'b2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,          -- Karol Bagh, host Priya
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    '2026-12-06 00:00:00+05:30', '2026-12-06 22:00:00+05:30', 1,
    'completed', 'paid',
    '2026-12-06 22:00:00+05:30', '2026-12-05 20:40:00+05:30',
    'Shopping trip, two wheeler.', null
  ),
  (
    'b0010004-0000-4000-8000-000000000004'::uuid,
    'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,          -- MG Road AC charger, host Sneha
    'a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid,
    '2026-12-07 09:00:00+05:30', '2026-12-07 13:00:00+05:30', 1,
    'completed', 'paid',
    '2026-12-07 13:00:00+05:30', '2026-12-07 08:40:00+05:30',
    'Top-up while I was in a meeting.', null
  ),
  (
    'b0010005-0000-4000-8000-000000000005'::uuid,
    'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,          -- Nehru Place DC charger, host Priya
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    '2026-12-08 11:00:00+05:30', '2026-12-08 11:40:00+05:30', 20,   -- 20 kWh
    'completed', 'paid',
    '2026-12-08 11:40:00+05:30', '2026-12-08 10:30:00+05:30',
    '20 kWh fast charge.', 'Charger on Level 2, call me if the gate is shut.'
  ),
  -- An upcoming confirmed booking: shows a live hold on the host calendar.
  (
    'b0010006-0000-4000-8000-000000000006'::uuid,
    'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid,
    '2026-12-13 00:00:00+05:30', '2026-12-13 23:00:00+05:30', 1,
    'confirmed', 'paid',
    null, '2026-12-11 12:00:00+05:30',
    'Weekend in CP.', null
  ),
  -- A request waiting for host approval: shows the approve flow in the dashboard.
  (
    'b0010007-0000-4000-8000-000000000007'::uuid,
    'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    '2026-12-14 14:00:00+05:30', '2026-12-14 18:00:00+05:30', 1,
    'requested', 'unpaid',
    null, null,
    'Charging after work.', null
  )
on conflict (id) do nothing;

-- Payments for the settled bookings. payments_guard() forces payer_id to the
-- booking's driver and amount_paise to the booking's total, so a seeded payment
-- can never disagree with the money the booking already fixed. Provider fields
-- carry fake tokens only - this is not a Razorpay integration, and the real
-- order/payment ids will come from the (deferred) payment Edge Function.
insert into public.payments (
  booking_id, provider, status, provider_order_id, provider_payment_id, method, vpa
) values
  ('b0010001-0000-4000-8000-000000000001'::uuid, 'manual_simulated', 'captured', 'demo_order_0001', 'demo_pay_0001', 'upi', 'rahul@okdemo'),
  ('b0010002-0000-4000-8000-000000000002'::uuid, 'manual_simulated', 'captured', 'demo_order_0002', 'demo_pay_0002', 'upi', 'amit@okdemo'),
  ('b0010003-0000-4000-8000-000000000003'::uuid, 'manual_simulated', 'captured', 'demo_order_0003', 'demo_pay_0003', 'card', null),
  ('b0010004-0000-4000-8000-000000000004'::uuid, 'manual_simulated', 'captured', 'demo_order_0004', 'demo_pay_0004', 'upi', 'amit@okdemo'),
  ('b0010005-0000-4000-8000-000000000005'::uuid, 'manual_simulated', 'captured', 'demo_order_0005', 'demo_pay_0005', 'netbanking', null),
  ('b0010006-0000-4000-8000-000000000006'::uuid, 'manual_simulated', 'captured', 'demo_order_0006', 'demo_pay_0006', 'upi', 'amit@okdemo')
on conflict (provider, provider_order_id) do nothing;

-- Host payouts. In production these rows are written by record_payout() (service
-- role only). The seed writes the same three money columns directly because
-- record_payout() refuses anything that is not the service role - and because
-- Razorpay X payouts are the piece deliberately left out for now.
insert into public.payouts (
  booking_id, host_id, status, gross_paise, commission_paise, net_payout_paise,
  provider, provider_payout_id, scheduled_for, transferred_at
)
-- gross/commission/net are selected straight off the booking's own snapshot so
-- they can never drift from what the host actually earned.
select
  b.id,
  b.host_id,
  case when b.status = 'completed' then 'transferred' else 'pending' end,
  b.subtotal_paise,
  b.service_fee_paise,
  b.subtotal_paise - b.service_fee_paise,
  'manual_batch',
  case when b.status = 'completed' then 'demo_payout_' || right(b.id::text, 4) else null end,
  case when b.status = 'completed' then b.completed_at::date else null end,
  case when b.status = 'completed' then b.completed_at end
from public.bookings b
where b.id in (
  'b0010001-0000-4000-8000-000000000001'::uuid,
  'b0010002-0000-4000-8000-000000000002'::uuid,
  'b0010003-0000-4000-8000-000000000003'::uuid,
  'b0010004-0000-4000-8000-000000000004'::uuid,
  'b0010005-0000-4000-8000-000000000005'::uuid,
  'b0010006-0000-4000-8000-000000000006'::uuid
)
on conflict (booking_id) do nothing;

-- Reviews: author, listing and host are derived from the booking by
-- reviews_guard(); the seed only supplies rating and text.
insert into public.reviews (booking_id, rating, comment, host_response) values
  ('b0010001-0000-4000-8000-000000000001'::uuid, 5,
   'Spot exactly as described, covered and safe. Priya left clear entry notes for the gate.',
   'Thank you Rahul, do book again!'),
  ('b0010002-0000-4000-8000-000000000002'::uuid, 4,
   'Great location for a CP meeting. Bay is a tight fit for a big SUV but works.',
   null),
  ('b0010003-0000-4000-8000-000000000003'::uuid, 4,
   'Cheap and right next to the market. Open air, so carry a cover if it rains.',
   null),
  ('b0010004-0000-4000-8000-000000000004'::uuid, 5,
   '3.3kW Type 2 charger did a full top-up while I sat in a meeting. Sneha was quick to reply.',
   'Glad it worked out, see you next time.'),
  ('b0010005-0000-4000-8000-000000000005'::uuid, 5,
   '50kW CCS2 pulled 20kWh in under 40 minutes. Best fast charger I have used in Nehru Place.',
   null)
on conflict (booking_id) do nothing;

-- Favourites
insert into public.favorites (user_id, listing_id) values
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid, 'b1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid),
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid, 'd1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid),
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567894'::uuid, 'c1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid)
on conflict do nothing;

-- Booking notifications for both sides of the live requests.
insert into public.notifications (user_id, kind, title, body, link_route) values
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567893'::uuid,
    'booking_requested',
    'New booking request',
    'Rahul wants the MG Road Type 2 charger on 14 Dec, 14:00-18:00. Approve it before the hold expires.',
    '#/dashboard?tab=bookings'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'review_received',
    'New 5-star review',
    'Rahul rated your Connaught Place parking 5 stars.',
    '#/dashboard?tab=reviews'
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- OCM EV Station Data (Open Charge Map)
-- Sample stations in Delhi NCR region
-- Reference: https://openchargemap.org/site/
-- -----------------------------------------------------------------------------

-- Station 1: Tata Power Destiny - Connaught Place
-- Columns match migration 07 (ev_stations). location is derived from lat/lng
-- by the ev_stations_set_location trigger, but is written explicitly here.

-- Tata Power Destiny - CP
insert into public.ev_stations (
  id, source_name, source_station_id, name, operator_name, address,
  latitude, longitude, location, source_updated_at
) values (
  'e1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'openchargemap', 'ocm-in-100001',
  'Tata Power Destiny - CP', 'Tata Power', 'Connaught Place, New Delhi',
  28.6317, 77.2167,
  extensions.st_setsrid(extensions.st_makepoint(77.2167, 28.6317), 4326)::extensions.geography,
  '2024-01-15T00:00:00Z'
);

-- Fortum EV - Lajpat Nagar
insert into public.ev_stations (
  id, source_name, source_station_id, name, operator_name, address,
  latitude, longitude, location, source_updated_at
) values (
  'e2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'openchargemap', 'ocm-in-100002',
  'Fortum EV - Lajpat Nagar', 'Fortum', 'Lajpat Nagar, New Delhi',
  28.5567, 77.241,
  extensions.st_setsrid(extensions.st_makepoint(77.241, 28.5567), 4326)::extensions.geography,
  '2024-02-20T00:00:00Z'
);

-- DLF Hero Charge
insert into public.ev_stations (
  id, source_name, source_station_id, name, operator_name, address,
  latitude, longitude, location, source_updated_at
) values (
  'e3a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'openchargemap', 'ocm-in-100003',
  'DLF Hero Charge', 'Hero Energizer', 'Sector 18, Gurugram',
  28.0625, 77.065,
  extensions.st_setsrid(extensions.st_makepoint(77.065, 28.0625), 4326)::extensions.geography,
  '2024-03-10T00:00:00Z'
);

-- AtherGrid - MG Road
insert into public.ev_stations (
  id, source_name, source_station_id, name, operator_name, address,
  latitude, longitude, location, source_updated_at
) values (
  'e4a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'openchargemap', 'ocm-in-100004',
  'AtherGrid - MG Road', 'Ather Energy', 'MG Road, Gurugram',
  28.6139, 77.4287,
  extensions.st_setsrid(extensions.st_makepoint(77.4287, 28.6139), 4326)::extensions.geography,
  '2024-01-25T00:00:00Z'
);

-- ChargePoint - Nehru Place
insert into public.ev_stations (
  id, source_name, source_station_id, name, operator_name, address,
  latitude, longitude, location, source_updated_at
) values (
  'e5a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'openchargemap', 'ocm-in-100005',
  'ChargePoint - Nehru Place', 'ChargePoint India', 'Nehru Place, New Delhi',
  28.565, 77.21,
  extensions.st_setsrid(extensions.st_makepoint(77.21, 28.565), 4326)::extensions.geography,
  '2024-01-30T00:00:00Z'
);

-- -----------------------------------------------------------------------------
-- Station Connectors for EV stations
-- -----------------------------------------------------------------------------
-- Station 1 connectors
insert into public.station_connectors (
  station_id,
  connector_type,
  current_type,
  power_kw
) values
  ('e1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'CCS2 (DC)', 'DC', 50.0),
  ('e1a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'CHAdeMO (DC)', 'DC', 50.0);

-- Station 2 connectors
insert into public.station_connectors (
  station_id,
  connector_type,
  current_type,
  power_kw
) values
  ('e2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Bharat AC 001', 'AC', 3.3),
  ('e2a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 1 (AC)', 'AC', 3.3);

-- Station 3 connectors
insert into public.station_connectors (
  station_id,
  connector_type,
  current_type,
  power_kw
) values
  ('e3a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e3a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'CCS2 (DC)', 'DC', 50.0),
  ('e3a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'CHAdeMO (DC)', 'DC', 50.0);

-- Station 4 connectors
insert into public.station_connectors (
  station_id,
  connector_type,
  current_type,
  power_kw
) values
  ('e4a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e4a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 1 (AC)', 'AC', 3.3);

-- Station 5 connectors
insert into public.station_connectors (
  station_id,
  connector_type,
  current_type,
  power_kw
) values
  ('e5a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'Type 2 (AC)', 'AC', 7.4),
  ('e5a2c3d4-e5f6-7890-abcd-ef1234567890'::uuid, 'CCS2 (DC)', 'DC', 50.0)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Platform Settings
-- -----------------------------------------------------------------------------
-- The platform_settings table should already have a default row from migration 03
-- Ensure it exists
insert into public.platform_settings (
  id,
  commission_bps,
  hold_minutes,
  default_cancel_free_hours,
  currency_code,
  day_starts_hour,
  day_ends_hour,
  public_location_fuzz_meters,
  station_attribution_text
) values (
  true,
  1000,  -- 10%
  30,
  2,
  'INR',
  0,
  24,
  250,
  'Charger data sourced from Open Charge Map (CC BY 4.0). Public listings do not prove live availability.'
)
on conflict (id) do update set
  commission_bps            = excluded.commission_bps,
  hold_minutes              = excluded.hold_minutes,
  default_cancel_free_hours = excluded.default_cancel_free_hours,
  currency_code             = excluded.currency_code,
  day_starts_hour           = excluded.day_starts_hour,
  day_ends_hour             = excluded.day_ends_hour,
  public_location_fuzz_meters = excluded.public_location_fuzz_meters,
  station_attribution_text  = excluded.station_attribution_text;

-- platform_settings is a single-row table (id boolean primary key, check (id)).
-- Migration 03 already inserts it; the upsert above keeps the seeded demo values
-- authoritative and makes the seed safe to re-run.

-- -----------------------------------------------------------------------------
-- Test notifications
-- -----------------------------------------------------------------------------
insert into public.notifications (
  user_id,
  kind,
  title,
  body,
  link_route
) values
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567890'::uuid,
    'system',
    'Welcome to SpaceShare',
    'Your host account is ready. Add your availability and publish your first listing.',
    '#/dashboard'
  ),
  (
    'a1b2c3d4-e5f6-7890-abcd-ef1234567891'::uuid,
    'system',
    'Welcome to SpaceShare',
    'Find parking and EV chargers near you across Delhi NCR.',
    '#/'
  )
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Seed complete
-- -----------------------------------------------------------------------------
-- This seed provides:
-- - 3 verified test users (2 hosts, 1 driver, 1 admin)
-- - 4 sample listings (2 parking, 2 EV chargers)
-- - Various availability rules
-- - 5 EV stations with connectors
-- - Default platform settings
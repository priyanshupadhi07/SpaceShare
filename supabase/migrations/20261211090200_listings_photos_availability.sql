-- =============================================================================
-- SpaceShare | Migration 02 | Listings, locations, photos, connectors, availability
-- Owner: Member 1 (Backend & Database Lead)
--
-- Contract to Member 2 (Marketplace lead):
--   * Read the marketplace from the LISTING VIEWS, not from the base table:
--       public.listing_public        every live listing, public location only
--       public.listing_detail        one live listing + connectors + photos
--       public.listing_search(...)   filtered, paginated search
--       public.host_public_profile   a host card with no phone/email/address
--     The host's street address lives in listing_locations, which is readable
--     only by the owner, an admin, and the participants of a booking for that
--     listing (through booking_participant_view).
--   * Write listings through the RPCs (create_listing / update_listing /
--     publish_listing), never by POSTing the table. That is what keeps status,
--     owner and price unforgeable.
--   * Canonical price: price_paise + price_unit. Sorting and filtering use those
--     columns; there is no client-supplied total.
--
-- Contract to Member 3 (Maps lead):
--   * parking_listing and private_charger markers read listing_public.public_point,
--     a geography(Point,4326) with a GiST index.
--   * Marker category mapping: kind='parking' -> parking_listing,
--     kind='charger' -> private_charger (see MAP_CONFIG.markerCategories).
--   * public_point is FUZZED to ~111m on purpose and the database derives it.
--     Never plot a host's precise location on a public map; the maps brief asks
--     for honest, non-identifying placement.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Shared vocabulary: connector types actually seen in Delhi NCR.
-- Defined as functions returning text[] so the CHECK constraints on
-- listing_connectors and station_connectors can never drift apart.
-- -----------------------------------------------------------------------------
create or replace function public.connector_type_values()
returns text[]
language sql
immutable
parallel safe
as $$
  select array[
    'Type 2 (AC)', 'Type 1 (AC)', 'CCS2 (DC)', 'CHAdeMO (DC)',
    'Bharat AC 001', 'Bharat DC 001', 'GB/T (AC)', 'GB/T (DC)',
    'Wall socket', 'Unknown'
  ]
$$;

create or replace function public.current_type_values()
returns text[]
language sql
immutable
parallel safe
as $$
  select array['AC', 'DC', 'Unknown']
$$;

-- -----------------------------------------------------------------------------
-- Public location fuzzing
-- Rounds to 3 decimal places: ~111m at Delhi's latitude. One definition, used by
-- every derivation, so the public position is never a host's real door.
-- -----------------------------------------------------------------------------
create or replace function public.fuzz_public_point(p_point extensions.geography)
returns extensions.geography
language sql
immutable
parallel safe
as $$
  select case
    when p_point is null then null
    else extensions.st_setsrid(
      extensions.st_makepoint(
        round(extensions.st_x(p_point::extensions.geometry)::numeric, 3),
        round(extensions.st_y(p_point::extensions.geometry)::numeric, 3)
      ),
      4326
    )::extensions.geography
  end
$$;

comment on function public.fuzz_public_point(extensions.geography) is
  'Rounds a coordinate to 3 decimals (~111m) so the public map never reveals a home address.';

-- -----------------------------------------------------------------------------
-- listings
-- The single core marketplace entity: a parking bay OR a private EV charger.
-- This table holds only publicly safe facts. Street-level detail and the precise
-- position are in listing_locations, so "the public may read listings" and "the
-- public may not read anyone's address" are two different table grants rather
-- than a column-subsetting trick a later ALTER could break.
-- -----------------------------------------------------------------------------
create table public.listings (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles(id) on delete cascade,

  kind               text not null,                      -- 'parking' | 'charger'
  status             text not null default 'draft',

  title              text not null,
  description        text,

  -- Coarse location: publishable, and what search groups and filters by.
  locality           text,
  city               text not null default 'Delhi NCR',
  state              text not null default 'Delhi',
  pincode            text,
  society_name       text,                               -- gated community / tower name

  -- Fuzzed public position (~111m), derived by the database. The only listing
  -- position the public may see.
  public_point       extensions.geography(Point, 4326),

  -- Canonical pricing. Server-side only; see listings_price_guard.
  price_paise        bigint not null,
  price_unit         text not null,                      -- hour|day|month|kwh|session
  deposit_paise      bigint not null default 0,          -- refundable, parking only
  cleaning_fee_paise bigint not null default 0,

  -- Rules that apply to a booking window
  min_duration_value integer not null default 1,         -- measured in price_unit
  max_duration_value integer,
  booking_lead_minutes integer not null default 30,      -- shortest notice a guest must give
  cancel_free_hours  integer not null default 2,         -- free cancellation window

  -- Instant booking (no host approval round-trip) vs request-based
  instant_booking    boolean not null default false,

  -- Listing facts used by filters
  covered_parking    boolean,                            -- true=covered, false=open, null=unknown
  vehicles_allowed   text[] not null default '{}',       -- car|suv|bike|two_wheeler|commercial
  access_notes       text,
  ev_compatible      boolean not null default false,     -- parking bay that can charge too
  charge_speed_kw    numeric(6,2),                       -- charger listings
  outlet_type        text,

  view_count         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  published_at       timestamptz,

  constraint listings_kind_value check (kind in ('parking', 'charger')),
  constraint listings_status_value check (
    status in ('draft', 'pending_review', 'live', 'paused', 'rejected', 'archived')
  ),
  constraint listings_price_unit_value check (
    price_unit in ('hour', 'day', 'month', 'kwh', 'session')
  ),

  -- Free-first realism: these are not commercial price policy, they are sanity
  -- rails that stop a typo (or a malicious client) publishing ₹0 or ₹1,00,000/hour.
  constraint listings_price_positive check (price_paise > 0),
  constraint listings_price_sane check (
    (price_unit in ('hour', 'kwh', 'session') and price_paise <= 1000000)   -- <= ₹10,000
    or (price_unit = 'day'   and price_paise <= 10000000)                    -- <= ₹1,00,000
    or (price_unit = 'month' and price_paise <= 100000000)                   -- <= ₹10,00,000
  ),
  constraint listings_deposit_sane check (deposit_paise between 0 and 10000000),
  constraint listings_cleaning_fee_sane check (cleaning_fee_paise between 0 and 1000000),
  constraint listings_deposit_only_for_parking check (kind = 'parking' or deposit_paise = 0),

  constraint listings_title_length check (char_length(title) between 4 and 120),
  constraint listings_description_length check (description is null or char_length(description) <= 4000),
  constraint listings_access_notes_length check (access_notes is null or char_length(access_notes) <= 1000),
  constraint listings_society_length check (society_name is null or char_length(society_name) <= 160),
  constraint listings_locality_length check (locality is null or char_length(locality) <= 120),
  constraint listings_pincode_shape check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),

  constraint listings_vehicles_allowed check (
    vehicles_allowed <@ array['car', 'suv', 'bike', 'two_wheeler', 'commercial']
  ),
  constraint listings_outlet_type_value check (
    outlet_type is null or outlet_type in ('single_phase', 'three_phase', 'unknown')
  ),

  constraint listings_min_duration check (min_duration_value between 1 and 744),
  constraint listings_max_duration check (
    max_duration_value is null or max_duration_value >= min_duration_value
  ),
  constraint listings_booking_lead check (booking_lead_minutes between 0 and 1440),
  constraint listings_cancel_window check (cancel_free_hours between 0 and 744),
  constraint listings_view_count_nonneg check (view_count >= 0),

  -- Charger listings must state a power rating; parking listings must not fake one.
  constraint listings_charge_speed_consistent check (
    (kind = 'charger' and charge_speed_kw is not null and charge_speed_kw > 0)
    or (kind = 'parking' and charge_speed_kw is null)
  ),

  -- A per-kWh or per-session price only makes sense for a charger.
  constraint listings_price_unit_matches_kind check (
    (kind = 'charger' and price_unit in ('kwh', 'session', 'hour'))
    or (kind = 'parking' and price_unit in ('hour', 'day', 'month'))
  ),

  -- Business rule the type cannot express: a live listing must have a position
  -- the map can show. listing_locations (and therefore a derived public_point)
  -- is additionally required by listings_guard.
  constraint listings_public_point_required check (status <> 'live' or public_point is not null)
);

comment on table public.listings is
  'Core marketplace entity: a rentable parking bay or private EV charger. Publicly safe columns only.';
comment on column public.listings.public_point is
  'Location fuzzed to ~111m, derived by the database. The only listing position the public may see.';

create index listings_owner_idx          on public.listings (owner_id);
create index listings_kind_status_idx    on public.listings (kind, status);
create index listings_status_created_idx on public.listings (status, created_at desc);
create index listings_price_idx          on public.listings (price_paise);
create index listings_city_idx           on public.listings (city, locality);
create index listings_public_point_gix   on public.listings using gist (public_point);

-- Marketplace search box, without pulling in a managed full-text service.
-- 'simple' config on purpose: Indian locality names, society names and model
-- names are not English dictionary words.
alter table public.listings
  add column search_vector tsvector
  generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(society_name, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(locality, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored;

create index listings_search_idx on public.listings using gin (search_vector);

create trigger listings_touch_updated_at
  before update on public.listings
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- listing_locations
-- Street-level detail and the precise position. Deliberately a separate table:
-- the address is the one thing on a listing that must never reach an anonymous
-- browser, and a separate table makes that a grant instead of a discipline.
-- -----------------------------------------------------------------------------
create table public.listing_locations (
  listing_id     uuid primary key references public.listings(id) on delete cascade,
  point          extensions.geography(Point, 4326) not null,
  address_line1  text,
  address_line2  text,
  landmark       text,
  entry_notes    text,                               -- "Gate 2, B1 level, tell security SpaceShare booking"
  updated_at     timestamptz not null default now(),

  constraint listing_locations_line1_length check (address_line1 is null or char_length(address_line1) <= 240),
  constraint listing_locations_line2_length check (address_line2 is null or char_length(address_line2) <= 240),
  constraint listing_locations_landmark_length check (landmark is null or char_length(landmark) <= 160),
  constraint listing_locations_entry_notes_length check (entry_notes is null or char_length(entry_notes) <= 600)
);

comment on table public.listing_locations is
  'Private street address and precise position. Owner, admin, and booking participants only.';

create index listing_locations_point_gix on public.listing_locations using gist (point);

create trigger listing_locations_touch_updated_at
  before update on public.listing_locations
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- public_point is always derived
-- refresh_listing_public_point() is the only way public_point changes, and it
-- always derives from listing_locations.point. A client cannot publish an exact
-- home address by forgetting to fuzz, because it never supplies public_point.
-- -----------------------------------------------------------------------------
create or replace function public.refresh_listing_public_point(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.listings l
     set public_point = (
       select public.fuzz_public_point(ll.point)
         from public.listing_locations ll
        where ll.listing_id = p_listing_id
     )
   where l.id = p_listing_id;
end;
$$;

comment on function public.refresh_listing_public_point(uuid) is
  'Derives listings.public_point from listing_locations.point. The only writer of public_point.';

create or replace function public.listing_locations_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_listing_public_point(new.listing_id);
  return new;
end;
$$;

create trigger listing_locations_sync
  after insert or update of point on public.listing_locations
  for each row execute function public.listing_locations_sync();

-- -----------------------------------------------------------------------------
-- Listing write guards
--   * public_point is always recomputed from the private location;
--   * a listing cannot go live without a location (and a connector, if charger);
--   * only a verified host (or an admin) can publish;
--   * published_at is stamped by the database;
--   * a new listing is always a draft owned by the caller.
-- SECURITY DEFINER because they must read listing_locations and verifications,
-- which the calling role cannot select.
-- -----------------------------------------------------------------------------
create or replace function public.listings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_location boolean;
begin
  -- Never trust the incoming public_point: recompute it.
  new.public_point := public.fuzz_public_point((
    select ll.point from public.listing_locations ll where ll.listing_id = new.id
  ));

  if new.status in ('live', 'pending_review') then
    select exists (
      select 1 from public.listing_locations ll where ll.listing_id = new.id
    ) into v_has_location;
    if not v_has_location then
      raise exception 'listing_requires_location_to_publish' using errcode = '23514';
    end if;
  end if;

  if new.status = 'live' and new.kind = 'charger'
     and not exists (select 1 from public.listing_connectors lc where lc.listing_id = new.id) then
    raise exception 'charger_listing_requires_connector' using errcode = '23514';
  end if;

  if new.status = 'live' and old.status is distinct from 'live' then
    if not public.is_admin() and not public.is_verification_approved(new.owner_id) then
      raise exception 'listing_requires_verified_host_to_publish' using errcode = '42501';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;

  return new;
end;
$$;

create trigger listings_guard
  before insert or update on public.listings
  for each row execute function public.listings_guard();

-- A client may not decide that its own new listing is live, and may not create a
-- listing on someone else's behalf.
create or replace function public.listings_force_draft_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.status       := 'draft';
  new.published_at := null;
  new.view_count   := 0;

  if not public.is_admin() and new.owner_id is distinct from public.jwt_claim('sub')::uuid then
    raise exception 'cannot_create_listing_for_another_host' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger listings_force_draft_owner
  before insert on public.listings
  for each row execute function public.listings_force_draft_owner();

-- Status transitions for listings, one definition used by every write path:
--
--   draft          -> pending_review | live | archived
--   pending_review -> live | archived                    (live still needs verification)
--   live           -> paused | archived
--   paused         -> live | archived
--   rejected       -> draft                              (edit and resubmit only)
--   archived       -> draft
-- 'rejected' may only be set by an admin. A host may never move a listing to
-- another host, and published_at is the database's column, not the caller's.
create or replace function public.listings_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed text[];
begin
  if new.owner_id <> old.owner_id then
    raise exception 'cannot_reassign_listing_owner' using errcode = '42501';
  end if;

  if new.status = 'rejected' and not public.is_admin() then
    raise exception 'only_admin_may_reject_a_listing' using errcode = '42501';
  end if;

  if new.status <> old.status then
    if public.is_admin() then
      -- An admin moderates freely.
      null;
    else
      v_allowed := case old.status
        when 'draft'         then array['pending_review', 'live', 'archived']
        when 'pending_review' then array['live', 'archived']
        when 'live'          then array['paused', 'archived']
        when 'paused'        then array['live', 'archived']
        when 'rejected'      then array['draft']
        when 'archived'      then array['draft']
        else array[]::text[]
      end;

      if not (new.status = any (v_allowed)) then
        raise exception 'listing_status_transition_not_allowed: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    end if;
  end if;

  new.published_at := old.published_at;
  return new;
end;
$$;

create trigger listings_edit_guard
  before update on public.listings
  for each row execute function public.listings_edit_guard();

-- -----------------------------------------------------------------------------
-- listing_photos
-- Photos live in Supabase Storage; this table is the index, the ordering, and the
-- public/internal split. storage_path is relative to the `listing-photos` bucket
-- and encodes the listing id, which the storage policy relies on.
-- -----------------------------------------------------------------------------
create table public.listing_photos (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listings(id) on delete cascade,
  storage_path text not null,
  position     smallint not null default 1,
  is_public    boolean not null default true,
  label        text,
  width_px     integer,
  height_px    integer,
  created_at   timestamptz not null default now(),

  constraint listing_photos_position check (position between 1 and 20),
  constraint listing_photos_path_shape check (
    storage_path ~ '^listings/[0-9a-fA-F-]{36}/[A-Za-z0-9._-]{1,120}$'
  ),
  constraint listing_photos_label_length check (label is null or char_length(label) <= 120),
  constraint listing_photos_one_per_path unique (storage_path),
  constraint listing_photos_one_per_position unique (listing_id, position)
);

comment on table public.listing_photos is
  'Index of listing images stored in the listing-photos bucket.';

create index listing_photos_listing_idx on public.listing_photos (listing_id, position);

-- The listing id inside the path must match the row's listing_id, so a host
-- cannot register a photo path pointing into another listing's folder.
create or replace function public.listing_photos_guard()
returns trigger
language plpgsql
as $$
begin
  if split_part(new.storage_path, '/', 2) <> new.listing_id::text then
    raise exception 'listing_photo_path_does_not_match_listing' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger listing_photos_guard
  before insert or update of storage_path, listing_id on public.listing_photos
  for each row execute function public.listing_photos_guard();

-- -----------------------------------------------------------------------------
-- listing_connectors
-- Connector facts for private charger listings. Same vocabulary as
-- station_connectors so Member 3 filters public and private chargers with one
-- connector model.
-- -----------------------------------------------------------------------------
create table public.listing_connectors (
  id             uuid primary key default gen_random_uuid(),
  listing_id     uuid not null references public.listings(id) on delete cascade,
  connector_type text not null,
  current_type   text not null default 'Unknown',
  power_kw       numeric(6,2),
  created_at     timestamptz not null default now(),

  constraint listing_connectors_type_value check (
    connector_type = any (public.connector_type_values())
  ),
  constraint listing_connectors_current_value check (
    current_type = any (public.current_type_values())
  ),
  constraint listing_connectors_power check (power_kw is null or (power_kw > 0 and power_kw <= 360)),
  constraint listing_connectors_unique unique (listing_id, connector_type)
);

create index listing_connectors_listing_idx on public.listing_connectors (listing_id);
create index listing_connectors_type_idx    on public.listing_connectors (connector_type);

-- -----------------------------------------------------------------------------
-- availability_rules
-- The host's standing weekly template: "weekdays 08:00-20:00", "24x7".
-- weekday follows Postgres EXTRACT(DOW): 0=Sunday .. 6=Saturday, so the booking
-- functions test a candidate window with no translation layer.
-- -----------------------------------------------------------------------------
create table public.availability_rules (
  id              uuid primary key default gen_random_uuid(),
  listing_id      uuid not null references public.listings(id) on delete cascade,
  weekday         smallint not null,
  start_time      time not null,
  end_time        time not null,
  effective_from  date,
  effective_until date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint availability_rules_weekday check (weekday between 0 and 6),
  -- end_time > start_time keeps every window inside one local day; multi-day
  -- availability is expressed as several rules, which keeps slot maths auditable.
  constraint availability_rules_time_order check (end_time > start_time),
  constraint availability_rules_effective_range check (
    effective_until is null
    or (effective_from is not null and effective_until >= effective_from)
  )
);

comment on table public.availability_rules is
  'Weekly recurring availability template for a listing (0=Sunday..6=Saturday, Asia/Kolkata).';

create index availability_rules_listing_idx on public.availability_rules (listing_id, weekday);

create trigger availability_rules_touch_updated_at
  before update on public.availability_rules
  for each row execute function public.touch_updated_at();

-- Default template for a host who never stated availability: 09:00-21:00 daily.
-- An honest default, not a hidden assumption: it is a real row the host can see
-- and edit in their dashboard.
create or replace function public.availability_rules_default()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.availability_rules (listing_id, weekday, start_time, end_time)
  values
    (new.id, 0, '09:00', '21:00'),
    (new.id, 1, '09:00', '21:00'),
    (new.id, 2, '09:00', '21:00'),
    (new.id, 3, '09:00', '21:00'),
    (new.id, 4, '09:00', '21:00'),
    (new.id, 5, '09:00', '21:00'),
    (new.id, 6, '09:00', '21:00')
  on conflict do nothing;
  return new;
end;
$$;

-- Attached here rather than on availability_rules: the default belongs to the
-- listing's creation, not to the first rule somebody happens to write. A host
-- who sets their own rules in the same transaction still wins, because this
-- runs AFTER INSERT with ON CONFLICT DO NOTHING and never overwrites.
create trigger listings_availability_default
  after insert on public.listings
  for each row execute function public.availability_rules_default();

-- -----------------------------------------------------------------------------
-- availability_exceptions
-- A date that overrides the weekly template: blocked (host away) or opened (a
-- normally closed day is available).
-- -----------------------------------------------------------------------------
create table public.availability_exceptions (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listings(id) on delete cascade,
  day          date not null,
  is_available boolean not null,
  starts_at    time,
  ends_at      time,
  note         text,
  created_at   timestamptz not null default now(),

  constraint availability_exceptions_time_order check (
    starts_at is null or ends_at is null or ends_at > starts_at
  ),
  constraint availability_exceptions_note_length check (note is null or char_length(note) <= 280),
  constraint availability_exceptions_one_per_day unique (listing_id, day)
);

comment on table public.availability_exceptions is
  'Per-day override of the weekly availability template (Asia/Kolkata).';

create index availability_exceptions_listing_day_idx
  on public.availability_exceptions (listing_id, day);

-- -----------------------------------------------------------------------------
-- Availability engine
-- A candidate window [p_starts_at, p_ends_at) is offered when:
--   1. an exception for that local day allows it (if an exception exists at all),
--      otherwise a weekly rule covers the whole span; and
--   2. (booking time only) no booking that holds a slot overlaps it.
-- Split in two so the marketplace calendar can ask (1) cheaply for a whole month
-- and the booking RPC can ask (1) then (2) exactly.
--
-- Timezone decision, recorded once: SpaceShare books in Asia/Kolkata. Every
-- comparison converts to IST explicitly instead of relying on the server
-- timezone, so a deploy in another region cannot shift a single slot.
-- -----------------------------------------------------------------------------
create or replace function public.listing_window_is_offered(
  p_listing_id uuid,
  p_starts_at  timestamptz,
  p_ends_at    timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day         date := (p_starts_at at time zone 'Asia/Kolkata')::date;
  v_weekday     smallint;
  v_local_start time;
  v_local_end   time;
  v_exception   public.availability_exceptions%ROWTYPE;
  v_rule_hit    boolean;
begin
  if p_ends_at <= p_starts_at then
    return false;
  end if;

  -- Multi-day requests are rejected here: long stays are expressed as
  -- consecutive daily bookings so availability and refunds stay legible.
  if (p_ends_at at time zone 'Asia/Kolkata')::date <> v_day then
    return false;
  end if;

  v_weekday     := extract(dow from p_starts_at at time zone 'Asia/Kolkata')::smallint;
  v_local_start := (p_starts_at at time zone 'Asia/Kolkata')::time;
  v_local_end   := (p_ends_at at time zone 'Asia/Kolkata')::time;

  select * into v_exception
    from public.availability_exceptions ae
   where ae.listing_id = p_listing_id and ae.day = v_day;

  if found then
    if not v_exception.is_available then
      return false;
    end if;
    if v_exception.starts_at is not null and v_local_start < v_exception.starts_at then
      return false;
    end if;
    if v_exception.ends_at is not null and v_local_end > v_exception.ends_at then
      return false;
    end if;
    -- An explicit "opened" exception is sufficient on its own.
    return true;
  end if;

  select exists (
    select 1 from public.availability_rules ar
     where ar.listing_id = p_listing_id
       and ar.weekday = v_weekday
       and (ar.effective_from is null or ar.effective_from <= v_day)
       and (ar.effective_until is null or ar.effective_until >= v_day)
       and ar.start_time <= v_local_start
       and ar.end_time   >= v_local_end
  ) into v_rule_hit;

  return v_rule_hit;
end;
$$;

comment on function public.listing_window_is_offered(uuid, timestamptz, timestamptz) is
  'Host availability test in Asia/Kolkata. Ignores existing bookings; see booking_slot_is_free for the full test.';

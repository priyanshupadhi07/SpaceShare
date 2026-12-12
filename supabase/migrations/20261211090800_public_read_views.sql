-- =============================================================================
-- SpaceShare | Migration 08 | Public read views
-- Owner: Member 1 (Backend & Database Lead)
--
-- Every one of these views is created WITH (security_invoker = true), which means
-- the view runs as the READER, not as its owner: row-level security on the
-- underlying tables decides what each caller sees. A view can never become a way
-- around RLS, and it can never leak a column it does not explicitly select.
--
-- This is the read contract for Members 2, 3 and 4:
--   listings      -> listing_public / listing_detail / listing_search()
--   host cards    -> host_public      (no email, no phone, no address)
--   availability  -> listing_day_slots() (bookings migration)
--   chargers      -> ev_stations / station_connectors / nearby_ev_stations() (maps migration)
--   a booking     -> booking_visible  (participants only)
--   a booking's address -> booking_address (participants of that booking only)
--   the fee shown in checkout -> platform_fee_view (platform settings migration)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- listing_rating
-- Average of published reviews only. A hidden or unpublished review never moves
-- a public rating.
-- -----------------------------------------------------------------------------
create or replace view public.listing_rating
with (security_invoker = true) as
select
  r.listing_id,
  count(*)                                   as review_count,
  round(avg(r.rating)::numeric, 2)           as avg_rating,
  max(r.created_at)                          as latest_review_at
from public.reviews r
where r.is_published
group by r.listing_id;

-- -----------------------------------------------------------------------------
-- host_public
-- The host card a guest may see. Deliberately contains no email, no phone, no
-- address: Member 4's profile UI and Member 2's listing page both render this,
-- so "contact details are private" is enforced by the view the UI is told to use.
-- -----------------------------------------------------------------------------
create or replace view public.host_public
with (security_invoker = true) as
select
  p.id                                  as host_id,
  case
    when p.full_name is null or btrim(p.full_name) = '' then 'SpaceShare host'
    else split_part(btrim(p.full_name), ' ', 1)
  end                                   as display_name,
  p.city,
  p.avatar_path,
  p.created_at                          as member_since,
  public.is_verification_approved(p.id) as host_verified,
  count(l.id) filter (where l.status = 'live') as live_listing_count
from public.profiles p
left join public.listings l on l.owner_id = p.id
group by p.id;

-- -----------------------------------------------------------------------------
-- listing_public
-- What an anonymous visitor may see about any listing. This is the row the map
-- marker, the search result card, and the comparison screen are built from.
-- -----------------------------------------------------------------------------
create or replace view public.listing_public
with (security_invoker = true) as
select
  l.id,
  l.kind,
  l.status,
  l.title,
  l.description,
  l.locality,
  l.city,
  l.state,
  l.pincode,
  l.society_name,

  -- Public geometry only. lat/lng are provided because Member 3's marker
  -- contract takes plain numbers; public_point stays available for ST_ queries.
  extensions.st_y(l.public_point::extensions.geometry)::double precision as latitude,
  extensions.st_x(l.public_point::extensions.geometry)::double precision as longitude,
  l.public_point,

  l.price_paise,
  public.paise_to_inr(l.price_paise)   as price_inr,
  l.price_unit,
  l.deposit_paise,
  public.paise_to_inr(l.deposit_paise) as deposit_inr,
  l.cleaning_fee_paise,
  public.paise_to_inr(l.cleaning_fee_paise) as cleaning_fee_inr,

  l.min_duration_value,
  l.max_duration_value,
  l.booking_lead_minutes,
  l.cancel_free_hours,
  l.instant_booking,
  l.covered_parking,
  l.vehicles_allowed,
  l.access_notes,
  l.ev_compatible,
  l.charge_speed_kw,
  l.outlet_type,
  l.view_count,
  l.published_at,
  l.created_at,
  l.updated_at,

  h.host_id,
  h.display_name,
  h.host_verified,

  coalesce(rt.review_count, 0)  as review_count,
  coalesce(rt.avg_rating, 0)    as avg_rating,
  rt.latest_review_at,

  (l.search_vector)             as search_vector
from public.listings l
join public.host_public h on h.host_id = l.owner_id
left join public.listing_rating rt on rt.listing_id = l.id;

comment on view public.listing_public is
  'Public-safe projection of a listing. Contains no street address and no precise position.';

-- -----------------------------------------------------------------------------
-- listing_photos_public
-- The gallery an anonymous visitor may render. Signed URLs are minted by
-- Member 4's client using these storage_paths; this view only says which photos
-- exist and in what order.
-- -----------------------------------------------------------------------------
create or replace view public.listing_photos_public
with (security_invoker = true) as
select
  lp.listing_id,
  lp.id           as photo_id,
  lp.storage_path,
  lp.position,
  lp.label,
  lp.width_px,
  lp.height_px
from public.listing_photos lp
join public.listings l on l.id = lp.listing_id
where lp.is_public and l.status = 'live';

-- -----------------------------------------------------------------------------
-- listing_connectors_public
-- -----------------------------------------------------------------------------
create or replace view public.listing_connectors_public
with (security_invoker = true) as
select lc.listing_id, lc.connector_type, lc.current_type, lc.power_kw
from public.listing_connectors lc
join public.listings l on l.id = lc.listing_id
where l.status = 'live';

-- -----------------------------------------------------------------------------
-- listing_detail
-- One function instead of a view, because PostgREST cannot filter a view of
-- joins cleanly (it would fan out photos and connectors into cartesian rows).
-- Returns one row with the gallery and connectors as JSON arrays.
-- -----------------------------------------------------------------------------
create or replace function public.listing_detail(p_listing_id uuid)
returns table (
  listing          jsonb,
  photos           jsonb,
  connectors       jsonb,
  host             jsonb,
  availability_now jsonb
)
language plpgsql
stable
-- SECURITY INVOKER: RLS decides visibility. An invisible listing returns no rows
-- rather than an error, so a probe cannot distinguish "hidden" from "missing".
security invoker
as $$
begin
  return query
  select
    -- search_vector is stripped: it is a ranking index, not data the UI renders,
    -- and shipping it would make every listing payload several kilobytes bigger.
    (to_jsonb(lp) - 'search_vector') as listing,
    -- jsonb_agg(... order by ...) keeps the gallery in the host's chosen order.
    coalesce((
      select jsonb_agg(photo_item order by photo_position)
      from (
        select
          jsonb_build_object(
            'photo_id', ph.photo_id,
            'storage_path', ph.storage_path,
            'position', ph.position,
            'label', ph.label,
            'width_px', ph.width_px,
            'height_px', ph.height_px
          ) as photo_item,
          ph.position as photo_position
        from public.listing_photos_public ph
        where ph.listing_id = p_listing_id
      ) ordered_photos
    ), '[]'::jsonb) as photos,
    coalesce((
      select jsonb_agg(connector_item order by connector_type)
      from (
        select
          to_jsonb(c) as connector_item,
          c.connector_type as connector_type
        from public.listing_connectors_public c
        where c.listing_id = p_listing_id
      ) ordered_connectors
    ), '[]'::jsonb) as connectors,
    -- listing_public carries the host under host_id (only the underlying listings
    -- table is named owner_id), so joining on lp.host_id is what matches here.
    (select to_jsonb(h) from public.host_public h where h.host_id = lp.host_id) as host,
    jsonb_build_object(
      'day', (now() at time zone 'Asia/Kolkata')::date,
      'slots', coalesce((
        select jsonb_agg(slot_item order by slot_start)
        from (
          select
            jsonb_build_object(
              'starts_at', s.slot_start,
              'ends_at', s.slot_end,
              'offered', s.is_offered,
              'free', s.is_free
            ) as slot_item,
            s.slot_start as slot_start
          from public.listing_day_slots(lp.id, (now() at time zone 'Asia/Kolkata')::date) s
        ) ordered_slots
      ), '[]'::jsonb)
    ) as availability_now
  from public.listing_public lp
  where lp.id = p_listing_id;
end;
$$;

-- Constraint comment (the COMMENT ON CONSTRAINT <table>.<constraint> grammar
  -- variant used here is not universally supported across Postgres versions, so
  -- the guarantee is documented above instead).
comment on function public.listing_detail(uuid) is
  'Single-call listing page payload: listing + ordered gallery + connectors + host + today''s slots.';

-- -----------------------------------------------------------------------------
-- listing_search
-- The marketplace query. All filters are optional; results are paginated and
-- never unbounded, because an unbounded "give me every listing" is both a bad
-- API and a way to scrape the marketplace.
--
-- Member 2 contract: p_limit is capped at 60, p_offset is how paging works, and
-- distance_meters is only computed when the caller supplies a position.
-- -----------------------------------------------------------------------------
create or replace function public.listing_search(
  p_query          text   default null,
  p_kind           text   default null,          -- 'parking' | 'charger'
  p_city           text   default null,
  p_locality       text   default null,
  p_min_price_paise bigint default null,
  p_max_price_paise bigint default null,
  p_latitude       double precision default null,
  p_longitude      double precision default null,
  p_radius_meters  double precision default 15000,
  p_covered        boolean default null,
  p_instant        boolean default null,
  p_ev_compatible  boolean default null,
  p_vehicle        text   default null,          -- 'car' | 'suv' | 'bike' | 'two_wheeler' | 'commercial'
  p_min_rating     numeric default null,
  p_connector_type text   default null,
  p_sort           text   default 'relevance',   -- relevance | price_asc | price_desc | rating_desc | newest | distance
  p_limit          integer default 20,
  p_offset         integer default 0
)
returns table (
  id               uuid,
  kind             text,
  title            text,
  locality         text,
  city             text,
  society_name     text,
  price_paise      bigint,
  price_inr        numeric,
  price_unit       text,
  avg_rating       numeric,
  review_count     bigint,
  host_verified    boolean,
  instant_booking  boolean,
  covered_parking  boolean,
  ev_compatible    boolean,
  charge_speed_kw  numeric,
  latitude         double precision,
  longitude        double precision,
  distance_meters  double precision,
  relevance        double precision
)
language plpgsql
stable
security invoker
as $$
declare
  v_limit integer;
  v_ts_query tsquery;
begin
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 60);
  if p_offset is null or p_offset < 0 then
    p_offset := 0;
  end if;

  if p_query is not null and btrim(p_query) <> '' then
    -- websearch_to_tsquery is forgiving: quotes and stray operators from a
    -- search box cannot break the query or turn it into an operator injection.
    v_ts_query := websearch_to_tsquery('simple', btrim(p_query));
  end if;

  return query
  with filtered as (
    select
      lp.id, lp.kind, lp.title, lp.locality, lp.city, lp.society_name,
      lp.price_paise, lp.price_inr, lp.price_unit,
      lp.avg_rating, lp.review_count, lp.host_verified, lp.instant_booking,
      lp.covered_parking, lp.ev_compatible, lp.charge_speed_kw,
      lp.latitude, lp.longitude, lp.public_point, lp.published_at,
      case
        when p_latitude is not null and p_longitude is not null and lp.public_point is not null
          then extensions.st_distance(
            lp.public_point,
            extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography
          )
        else null
      end as distance_meters,
      case
        -- Relevance blends text match quality with rating proof and freshness,
        -- the same shape the prototype used (rating * ln(reviews+2)) but computed
        -- where the data actually is.
        when v_ts_query is not null
          then ts_rank(lp.search_vector, v_ts_query)
               + coalesce(lp.avg_rating, 0) / 10.0
               + ln(coalesce(lp.review_count, 0) + 2) / 20.0
        else coalesce(lp.avg_rating, 0) / 10.0 + ln(coalesce(lp.review_count, 0) + 2) / 20.0
      end as relevance
    from public.listing_public lp
    where lp.status = 'live'
      and (p_kind           is null or lp.kind = p_kind)
      and (p_city           is null or lp.city = p_city)
      and (p_locality       is null or lp.locality = p_locality)
      and (p_min_price_paise is null or lp.price_paise >= p_min_price_paise)
      and (p_max_price_paise is null or lp.price_paise <= p_max_price_paise)
      and (p_covered        is null or lp.covered_parking = p_covered)
      and (p_instant        is null or lp.instant_booking = p_instant)
      and (p_ev_compatible  is null or lp.ev_compatible = p_ev_compatible)
      and (p_vehicle        is null or p_vehicle = any (lp.vehicles_allowed))
      and (p_min_rating     is null or lp.avg_rating >= p_min_rating)
      and (p_connector_type is null or exists (
             select 1 from public.listing_connectors_public lc
              where lc.listing_id = lp.id and lc.connector_type = p_connector_type
           ))
      and (v_ts_query is null or lp.search_vector @@ v_ts_query)
      and (
        p_latitude is null or p_longitude is null or lp.public_point is null
        or extensions.st_dwithin(
             lp.public_point,
             extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
             least(greatest(coalesce(p_radius_meters, 15000), 500), 100000)
           )
      )
  )
  select f.id, f.kind, f.title, f.locality, f.city, f.society_name,
         f.price_paise, f.price_inr, f.price_unit,
         f.avg_rating, f.review_count, f.host_verified, f.instant_booking,
         f.covered_parking, f.ev_compatible, f.charge_speed_kw,
         f.latitude, f.longitude, f.distance_meters, f.relevance
  from filtered f
  order by
    case when p_sort = 'price_asc'   then f.price_paise end asc nulls last,
    case when p_sort = 'price_desc'  then f.price_paise end desc nulls last,
    case when p_sort = 'rating_desc' then f.avg_rating   end desc nulls last,
    case when p_sort = 'newest'      then f.published_at end desc nulls last,
    case when p_sort = 'distance'    then f.distance_meters end asc nulls last,
    case when p_sort = 'distance'    then null end nulls last,
    f.relevance desc nulls last,
    f.id
  limit v_limit offset p_offset;
exception
  when others then
    -- A malformed filter is a client bug, not a server fault: answer honestly.
    raise exception 'listing_search_invalid_input: %', sqlerrm using errcode = '22000';
end;
$$;

comment on function public.listing_search(text, text, text, text, bigint, bigint, double precision, double precision, double precision, boolean, boolean, boolean, text, numeric, text, text, integer, integer) is
  'Marketplace search over live listings. Paginated, capped at 60 rows, distance computed only when a position is supplied.';

-- -----------------------------------------------------------------------------
-- booking_visible
-- The booking row a participant may read, with the display facts the dashboard
-- needs. Address and precise location are NOT here: see booking_address.
-- -----------------------------------------------------------------------------
create or replace view public.booking_visible
with (security_invoker = true) as
select
  b.id,
  b.listing_id,
  b.driver_id,
  b.host_id,
  b.status,
  b.starts_at,
  b.ends_at,
  b.timezone,
  (b.starts_at at time zone 'Asia/Kolkata')::date as local_date,
  to_char(b.starts_at at time zone 'Asia/Kolkata', 'HH24:MI') as local_start,
  to_char(b.ends_at   at time zone 'Asia/Kolkata', 'HH24:MI') as local_end,

  b.unit_price_paise,
  b.price_unit,
  b.quantity,
  b.subtotal_paise,
  b.service_fee_bps,
  b.service_fee_paise,
  b.cleaning_fee_paise,
  b.deposit_paise,
  b.total_paise,
  public.paise_to_inr(b.total_paise) as total_inr,

  b.payment_status,
  b.hold_expires_at,
  b.approved_by_host_at,
  b.cancelled_at,
  b.confirmed_at,
  b.completed_at,
  b.cancellation_reason,
  b.host_note,
  b.guest_note,
  b.created_at,

  l.title        as listing_title,
  l.kind         as listing_kind,
  l.locality     as listing_locality,
  l.city         as listing_city,
  l.status       as listing_status,
  l.cancel_free_hours,
  l.instant_booking,

  dp.full_name   as driver_name,
  hp.full_name   as host_name,

  -- A guest may cancel without penalty while outside the paid window and before
  -- the listing's free-cancellation deadline. One definition, server-side.
  (b.status in ('requested', 'held', 'pending_payment', 'confirmed')
   and b.starts_at - (coalesce(l.cancel_free_hours, 0) * interval '1 hour') > now()) as cancel_is_free
from public.bookings b
join public.listings l on l.id = b.listing_id
left join public.profiles dp on dp.id = b.driver_id
left join public.profiles hp on hp.id = b.host_id;

comment on view public.booking_visible is
  'Booking row plus display facts, visible to its driver, its host, and admins through RLS.';

-- -----------------------------------------------------------------------------
-- booking_address
-- The only view that reveals a listing's street address and precise position,
-- and only to the two people who need it, only while the booking is live or
-- recent. A cancelled or expired booking loses access; that is the privacy rule
-- the marketplace promise depends on.
-- -----------------------------------------------------------------------------
create or replace view public.booking_address
with (security_invoker = true) as
select
  b.id as booking_id,
  b.listing_id,
  b.driver_id,
  b.host_id,
  ll.address_line1,
  ll.address_line2,
  ll.landmark,
  ll.entry_notes,
  extensions.st_y(ll.point::extensions.geometry)::double precision as latitude,
  extensions.st_x(ll.point::extensions.geometry)::double precision as longitude
from public.bookings b
join public.listing_locations ll on ll.listing_id = b.listing_id
where b.status in ('held', 'pending_payment', 'confirmed', 'completed')
  -- History stays reachable for 30 days after the visit, then it goes quiet.
  and (b.ends_at > now() - interval '30 days');

comment on view public.booking_address is
  'Precise address for the participants of a live or recent booking. Nobody else can read it.';

-- -----------------------------------------------------------------------------
-- host_earnings_summary
-- Host dashboard money. Derived from payouts + confirmed/completed bookings, so
-- the dashboard cannot be fed invented numbers from the client.
-- -----------------------------------------------------------------------------
create or replace view public.host_earnings_summary
with (security_invoker = true) as
select
  b.host_id,
  count(*) filter (where b.status = 'completed')                                   as completed_bookings,
  coalesce(sum(b.subtotal_paise) filter (where b.status in ('confirmed', 'completed')), 0) as gross_paise,
  coalesce(sum(b.service_fee_paise) filter (where b.status in ('confirmed', 'completed')), 0) as platform_fee_paise,
  coalesce(sum(b.subtotal_paise - b.service_fee_paise) filter (where b.status in ('confirmed', 'completed')), 0) as net_paise,
  coalesce(sum(p.net_payout_paise) filter (where p.status = 'transferred'), 0)     as paid_out_paise,
  coalesce(sum(p.net_payout_paise) filter (where p.status in ('pending', 'scheduled')), 0) as awaiting_payout_paise
from public.bookings b
left join public.payouts p on p.booking_id = b.id
group by b.host_id;

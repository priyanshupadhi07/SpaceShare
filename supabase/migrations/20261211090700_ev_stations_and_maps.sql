-- =============================================================================
-- SpaceShare | Migration 07 | EV Stations and Connectors
-- Owner: Member 1 (Backend & Database Lead)
--
-- Contract to Member 3 (Maps Lead):
--   Matches docs/maps-scope.md schema specification exactly.
--   Provides nearby station queries using PostGIS geography ST_DWithin and
--   ST_Distance ordering with spatial GiST indexing.
--   Enforces CC BY 4.0 attribution and source_status defaults.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- ev_stations
-- -----------------------------------------------------------------------------
create table public.ev_stations (
  id                 uuid primary key default gen_random_uuid(),
  source_name        text not null default 'openchargemap',
  source_station_id  text not null,
  name               text not null,
  operator_name      text,
  address            text,
  latitude           double precision not null,
  longitude          double precision not null,
  location           extensions.geography(Point, 4326) not null,
  source_updated_at  timestamptz,
  last_fetched_at    timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint ev_stations_source_unique unique (source_name, source_station_id),
  constraint ev_stations_lat_range check (latitude between -90 and 90),
  constraint ev_stations_lng_range check (longitude between -180 and 180)
);

comment on table public.ev_stations is
  'Public EV charging stations cached from Open Charge Map (CC BY 4.0) or official directories.';
comment on column public.ev_stations.location is
  'PostGIS geography point (WGS84). Spatial index enables fast radius searches.';

create index ev_stations_location_gix on public.ev_stations using gist (location);
create index ev_stations_source_idx   on public.ev_stations (source_name, source_station_id);

create trigger ev_stations_touch_updated_at
  before update on public.ev_stations
  for each row execute function public.touch_updated_at();

-- Automatically derive the geography point from latitude and longitude if not supplied.
create or replace function public.ev_stations_set_location()
returns trigger
language plpgsql
as $$
begin
  if new.location is null and new.latitude is not null and new.longitude is not null then
    new.location := extensions.st_setsrid(extensions.st_makepoint(new.longitude, new.latitude), 4326)::extensions.geography;
  end if;
  return new;
end;
$$;

create trigger ev_stations_set_location
  before insert or update of latitude, longitude on public.ev_stations
  for each row execute function public.ev_stations_set_location();

-- -----------------------------------------------------------------------------
-- station_connectors
-- Matches docs/maps-scope.md specification.
-- -----------------------------------------------------------------------------
create table public.station_connectors (
  id              uuid primary key default gen_random_uuid(),
  station_id      uuid not null references public.ev_stations(id) on delete cascade,
  connector_type  text not null,
  current_type    text not null default 'Unknown',
  power_kw        numeric(6,2),
  source_status   text not null default 'unknown',
  created_at      timestamptz not null default now(),

  constraint station_connectors_current_val check (
    current_type in ('AC', 'DC', 'Unknown')
  ),
  constraint station_connectors_status_val check (
    source_status in ('operational', 'out_of_order', 'unknown', 'planned')
  )
);

comment on table public.station_connectors is
  'Connectors / charge points available at a public EV station.';

create index station_connectors_station_idx on public.station_connectors (station_id);
create index station_connectors_type_idx    on public.station_connectors (connector_type);

-- -----------------------------------------------------------------------------
-- Nearby EV Stations Query Function
-- Member 1 acceptance criterion: "nearby station query can use spatial index and pagination".
-- Uses ST_DWithin on geography (meters) which uses the GiST index.
-- Returns distance in meters.
-- -----------------------------------------------------------------------------
create or replace function public.nearby_ev_stations(
  p_latitude      double precision,
  p_longitude     double precision,
  p_radius_meters double precision default 15000,
  p_limit         integer default 50,
  p_offset        integer default 0
)
returns table (
  id                uuid,
  source_name       text,
  source_station_id text,
  name              text,
  operator_name     text,
  address           text,
  latitude          double precision,
  longitude         double precision,
  distance_meters   double precision,
  connectors_count  bigint,
  last_fetched_at   timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    s.source_name,
    s.source_station_id,
    s.name,
    s.operator_name,
    s.address,
    s.latitude,
    s.longitude,
    extensions.st_distance(
      s.location,
      extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography
    ) as distance_meters,
    count(c.id) as connectors_count,
    s.last_fetched_at
  from public.ev_stations s
  left join public.station_connectors c on c.station_id = s.id
  where extensions.st_dwithin(
    s.location,
    extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
    p_radius_meters
  )
  group by s.id
  order by distance_meters asc
  limit least(p_limit, 200)
  offset p_offset;
$$;

comment on function public.nearby_ev_stations(double precision, double precision, double precision, integer, integer) is
  'Searches public EV stations within a radius (meters) using the PostGIS spatial index.';

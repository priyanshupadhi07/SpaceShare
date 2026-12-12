-- =============================================================================
-- SpaceShare | Migration 06 | Engagement entities (favorites, reviews, notifications)
-- Owner: Member 1 (Backend & Database Lead)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- favorites
-- -----------------------------------------------------------------------------
create table public.favorites (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  listing_id  uuid not null references public.listings(id) on delete cascade,
  created_at  timestamptz not null default now(),

  constraint favorites_user_listing_unique unique (user_id, listing_id)
);

comment on table public.favorites is 'User saved listings.';
create index favorites_user_idx on public.favorites (user_id);

-- -----------------------------------------------------------------------------
-- reviews
-- Verified reviews only: a driver may review a listing ONLY after completing a booking.
-- -----------------------------------------------------------------------------
create table public.reviews (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references public.bookings(id) on delete restrict,
  listing_id    uuid not null references public.listings(id) on delete cascade,
  author_id     uuid not null references public.profiles(id) on delete cascade,
  host_id       uuid not null references public.profiles(id) on delete cascade,

  rating        smallint not null,
  comment       text,
  host_response text,
  host_responded_at timestamptz,

  is_published  boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint reviews_rating_range check (rating between 1 and 5),
  constraint reviews_comment_length check (comment is null or char_length(comment) <= 2000),
  constraint reviews_response_length check (host_response is null or char_length(host_response) <= 1000),
  constraint reviews_one_per_booking unique (booking_id)
);

comment on table public.reviews is 'Verified booking reviews (1-5 stars) left by drivers after a stay.';

create index reviews_listing_idx on public.reviews (listing_id, is_published, created_at desc);
create index reviews_author_idx  on public.reviews (author_id);
create index reviews_host_idx    on public.reviews (host_id);

create trigger reviews_touch_updated_at
  before update on public.reviews
  for each row execute function public.touch_updated_at();

-- Enforce verified booking requirement and derive listing/host.
create or replace function public.reviews_guard()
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
    raise exception 'review_booking_not_found' using errcode = '23503';
  end if;

  if v_booking.status <> 'completed' then
    raise exception 'review_requires_completed_booking' using errcode = '42501';
  end if;

  new.author_id  := v_booking.driver_id;
  new.listing_id := v_booking.listing_id;
  new.host_id    := v_booking.host_id;

  if new.host_response is not null and old.host_response is null then
    new.host_responded_at := now();
  end if;

  return new;
end;
$$;

create trigger reviews_guard
  before insert or update on public.reviews
  for each row execute function public.reviews_guard();

-- -----------------------------------------------------------------------------
-- notifications
-- -----------------------------------------------------------------------------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,

  kind        text not null,                     -- 'booking_requested','booking_confirmed','booking_cancelled','payout_sent','review_received','system'
  title       text not null,
  body        text not null,
  link_route  text,                              -- e.g. '#/dashboard?tab=bookings&id=...'

  is_read     boolean not null default false,
  read_at     timestamptz,
  created_at  timestamptz not null default now(),

  constraint notifications_title_length check (char_length(title) between 2 and 120),
  constraint notifications_body_length check (char_length(body) <= 1000)
);

comment on table public.notifications is 'In-app user notification inbox.';

create index notifications_user_unread_idx on public.notifications (user_id, is_read, created_at desc);

-- Helper to push an in-app notification securely from triggers or RPCs.
create or replace function public.push_notification(
  p_user_id    uuid,
  p_kind       text,
  p_title      text,
  p_body       text,
  p_link_route text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (user_id, kind, title, body, link_route)
  values (p_user_id, p_kind, p_title, p_body, p_link_route)
  returning id into v_id;
  return v_id;
end;
$$;

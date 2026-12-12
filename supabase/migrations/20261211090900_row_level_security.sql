-- =============================================================================
-- SpaceShare | Migration 09 | Row Level Security, grants, and actor guards
-- Owner: Member 1 (Backend & Database Lead)
--
-- Acceptance criterion this migration answers:
--   "RLS blocks unauthorized reads/writes for driver / host / admin."
--
-- Four rules this whole file follows:
--   1. RLS is ON for every table. There is no table in this schema that an
--      unauthenticated request can read in full.
--   2. A policy answers "may this caller touch this ROW". Column discipline
--      ("may they change status but not price") is not expressible in RLS, so it
--      lives in the guard triggers defined or re-checked here.
--   3. Helpers that a policy needs from ANOTHER table are SECURITY DEFINER with a
--      pinned search_path. That is deliberate: it stops policies from reading
--      each other's tables, which would recurse.
--   4. Privileged writes go through SECURITY DEFINER RPCs or service_role.
--      anon and authenticated get DML only where a real user flow needs it, and
--      every grant is paired with a policy and, where columns matter, a guard.
--
-- Role vocabulary (Supabase, fixed):
--   anon          - logged out visitor
--   authenticated - logged in user; their id is the JWT "sub" claim
--   service_role  - BYPASSRLS; only Edge Functions hold this key, never the browser
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper predicates used by policies
--
-- SECURITY DEFINER here means: the helper runs as its owner (postgres), which is
-- the table owner, so it reads through without re-entering the policy that is
-- asking the question. Without this, listing_locations -> booking_address ->
-- listing_locations would recurse until Postgres errors out.
-- -----------------------------------------------------------------------------

-- Is p_profile_id the other person in one of my bookings?
-- Lets a driver see the host's name and a host see the driver's name, without
-- either being able to read the user table.
create or replace function public.is_booking_counterparty(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bookings b
    where b.created_at > now() - interval '2 years'
      and (
        (b.driver_id = p_profile_id and b.host_id = public.jwt_claim('sub')::uuid)
        or
        (b.host_id  = p_profile_id and b.driver_id = public.jwt_claim('sub')::uuid)
      )
  );
$$;

-- Is this listing mine?
create or replace function public.owns_listing(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listings l
    where l.id = p_listing_id
      and l.owner_id = public.jwt_claim('sub')::uuid
  );
$$;

-- May I read this listing at all? (it is live, or it is mine, or I moderate)
create or replace function public.listing_is_readable(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listings l
    where l.id = p_listing_id
      and (
        l.status = 'live'
        or l.owner_id = public.jwt_claim('sub')::uuid
        or public.is_admin()
      )
  );
$$;

-- Am I a participant of this booking?
create or replace function public.is_booking_participant(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    where b.id = p_booking_id
      and (b.driver_id = public.jwt_claim('sub')::uuid or b.host_id = public.jwt_claim('sub')::uuid)
  );
$$;

-- THE address-disclosure rule, defined exactly once.
-- A guest may read a listing's precise location only for a booking they hold or
-- have just completed. Change the window here and everywhere agrees.
create or replace function public.booking_address_is_disclosable(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bookings b
    where b.listing_id = p_listing_id
      and b.driver_id = public.jwt_claim('sub')::uuid
      and b.status in ('held', 'pending_payment', 'confirmed', 'completed')
      and b.ends_at > now() - interval '30 days'
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. RLS ON everywhere. One block so a reviewer can see the complete list.
--
-- Note on FORCE ROW LEVEL SECURITY: deliberately NOT used. The SECURITY DEFINER
-- helpers above depend on the table owner reading through RLS, and FORCE would
-- turn every helper into a zero-row query. Every request that reaches the app
-- arrives as anon / authenticated / service_role, never as the owner, so RLS
-- applies to every path a browser or Edge Function can take.
-- -----------------------------------------------------------------------------
alter table public.profiles                enable row level security;
alter table public.user_roles              enable row level security;
alter table public.verifications           enable row level security;
alter table public.audit_logs              enable row level security;
alter table public.listings                enable row level security;
alter table public.listing_locations       enable row level security;
alter table public.listing_photos          enable row level security;
alter table public.listing_connectors      enable row level security;
alter table public.availability_rules      enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.platform_settings       enable row level security;
alter table public.bookings                enable row level security;
alter table public.payments                enable row level security;
alter table public.refunds                 enable row level security;
alter table public.payouts                 enable row level security;
alter table public.payment_events          enable row level security;
alter table public.favorites               enable row level security;
alter table public.reviews                 enable row level security;
alter table public.notifications           enable row level security;
alter table public.ev_stations             enable row level security;
alter table public.station_connectors      enable row level security;

-- -----------------------------------------------------------------------------
-- 3. profiles
--
-- Email and phone live here, so there is NO anonymous policy. The public host card
-- is the host_public view, whose column list is the privacy guarantee.
-- -----------------------------------------------------------------------------
drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin on public.profiles
  for select
  to authenticated
  using (
    id = public.jwt_claim('sub')::uuid
    or public.is_admin()
    or public.is_booking_counterparty(id)
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update
  to authenticated
  using      (id = public.jwt_claim('sub')::uuid)
  with check (id = public.jwt_claim('sub')::uuid);
-- No INSERT policy: Migration 01's on_auth_user_created trigger creates the row
-- as supabase_auth_admin. No DELETE policy: an account is deleted through Auth,
-- which cascades here.

-- -----------------------------------------------------------------------------
-- 4. user_roles  (role escalation is the scariest attack on this schema)
-- -----------------------------------------------------------------------------
drop policy if exists user_roles_select_self_or_admin on public.user_roles;
create policy user_roles_select_self_or_admin on public.user_roles
  for select
  to authenticated
  using (user_id = public.jwt_claim('sub')::uuid or public.is_admin());
-- No write policy for authenticated users at all: only an admin (Migration 01's
-- guard) or service_role may grant a role.

-- -----------------------------------------------------------------------------
-- 5. verifications
-- -----------------------------------------------------------------------------
drop policy if exists verifications_select_self_or_admin on public.verifications;
create policy verifications_select_self_or_admin on public.verifications
  for select
  to authenticated
  using (user_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists verifications_insert_self on public.verifications;
create policy verifications_insert_self on public.verifications
  for insert
  to authenticated
  with check (user_id = public.jwt_claim('sub')::uuid);

drop policy if exists verifications_update_self_or_admin on public.verifications;
create policy verifications_update_self_or_admin on public.verifications
  for update
  to authenticated
  using      (user_id = public.jwt_claim('sub')::uuid or public.is_admin())
  with check (user_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists verifications_delete_admin on public.verifications;
create policy verifications_delete_admin on public.verifications
  for delete
  to authenticated
  using (public.is_admin());

-- The column discipline RLS cannot express: a submitter must not approve
-- themselves, and must not invent an expiry or a reviewer.
create or replace function public.verifications_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trusted boolean := public.is_admin() or public.is_service_role();
begin
  if not v_trusted then
    if new.user_id is distinct from old.user_id then
      raise exception 'cannot_move_verification_to_another_user'
        using errcode = '42501';
    end if;
    -- A submitter may only (re)submit. approved / rejected / expired are review
    -- outcomes, never self-claims.
    if new.status is distinct from old.status
       and new.status not in ('pending', 'requires_resubmission') then
      raise exception 'verification_status_is_reviewed_by_staff_only'
        using errcode = '42501';
    end if;
    new.verified_at := old.verified_at;
    new.reviewed_by := old.reviewed_by;
    new.review_note := old.review_note;
    new.expires_at  := old.expires_at;
  else
    if new.status in ('approved', 'rejected', 'expired', 'requires_resubmission')
       and new.reviewed_by is null then
      new.reviewed_by := coalesce(public.jwt_claim('sub')::uuid, new.reviewed_by);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists verifications_guard on public.verifications;
create trigger verifications_guard
  before update on public.verifications
  for each row execute function public.verifications_guard();

-- -----------------------------------------------------------------------------
-- 6. audit_logs  (read: staff only; write: write_audit() only)
-- -----------------------------------------------------------------------------
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());
-- No insert/update/delete policy: Migration 01 makes audit_logs append-only and
-- routes every write through public.write_audit().

-- -----------------------------------------------------------------------------
-- 7. listings
-- -----------------------------------------------------------------------------
drop policy if exists listings_select_public_live on public.listings;
create policy listings_select_public_live on public.listings
  for select
  to anon, authenticated
  using (status = 'live');

drop policy if exists listings_select_owner on public.listings;
create policy listings_select_owner on public.listings
  for select
  to authenticated
  using (owner_id = public.jwt_claim('sub')::uuid);

drop policy if exists listings_select_admin on public.listings;
create policy listings_select_admin on public.listings
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists listings_insert_owner on public.listings;
create policy listings_insert_owner on public.listings
  for insert
  to authenticated
  with check (owner_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists listings_update_owner_or_admin on public.listings;
create policy listings_update_owner_or_admin on public.listings
  for update
  to authenticated
  using      (owner_id = public.jwt_claim('sub')::uuid or public.is_admin())
  with check (owner_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists listings_delete_owner_or_admin on public.listings;
create policy listings_delete_owner_or_admin on public.listings
  for delete
  to authenticated
  using (owner_id = public.jwt_claim('sub')::uuid or public.is_admin());

-- -----------------------------------------------------------------------------
-- 8. listing_locations  (the private address)
-- -----------------------------------------------------------------------------
drop policy if exists listing_locations_select_owner_admin_guest on public.listing_locations;
create policy listing_locations_select_owner_admin_guest on public.listing_locations
  for select
  to authenticated
  using (
    public.owns_listing(listing_id)
    or public.is_admin()
    or public.booking_address_is_disclosable(listing_id)
  );

drop policy if exists listing_locations_write_owner_or_admin on public.listing_locations;
create policy listing_locations_write_owner_or_admin on public.listing_locations
  for all
  to authenticated
  using      (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 9. listing_photos / listing_connectors
--    Readable exactly when the listing is readable.
-- -----------------------------------------------------------------------------
drop policy if exists listing_photos_select_with_listing on public.listing_photos;
create policy listing_photos_select_with_listing on public.listing_photos
  for select
  to anon, authenticated
  using (is_public and public.listing_is_readable(listing_id));

drop policy if exists listing_photos_write_owner_or_admin on public.listing_photos;
create policy listing_photos_write_owner_or_admin on public.listing_photos
  for all
  to authenticated
  using      (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());

drop policy if exists listing_connectors_select_with_listing on public.listing_connectors;
create policy listing_connectors_select_with_listing on public.listing_connectors
  for select
  to anon, authenticated
  using (public.listing_is_readable(listing_id));

drop policy if exists listing_connectors_write_owner_or_admin on public.listing_connectors;
create policy listing_connectors_write_owner_or_admin on public.listing_connectors
  for all
  to authenticated
  using      (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 10. availability_rules / availability_exceptions
--     Guests never read the host's calendar raw. Availability reaches the browser
--     through listing_day_slots() and listing_window_is_offered(), which decide it
--     server-side.
-- -----------------------------------------------------------------------------
drop policy if exists availability_rules_owner_or_admin on public.availability_rules;
create policy availability_rules_owner_or_admin on public.availability_rules
  for all
  to authenticated
  using      (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());

drop policy if exists availability_exceptions_owner_or_admin on public.availability_exceptions;
create policy availability_exceptions_owner_or_admin on public.availability_exceptions
  for all
  to authenticated
  using      (public.owns_listing(listing_id) or public.is_admin())
  with check (public.owns_listing(listing_id) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 11. platform_settings
--     Base table: staff only. The public reads platform_fee_view, which names its
--     columns explicitly, so adding a sensitive setting later cannot leak through
--     PostgREST by accident.
-- -----------------------------------------------------------------------------
drop policy if exists platform_settings_select_admin on public.platform_settings;
create policy platform_settings_select_admin on public.platform_settings
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists platform_settings_update_admin on public.platform_settings;
create policy platform_settings_update_admin on public.platform_settings
  for update
  to authenticated
  using      (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 12. bookings
-- -----------------------------------------------------------------------------
drop policy if exists bookings_select_participant on public.bookings;
create policy bookings_select_participant on public.bookings
  for select
  to authenticated
  using (
    driver_id = public.jwt_claim('sub')::uuid
    or host_id = public.jwt_claim('sub')::uuid
    or public.is_admin()
  );

drop policy if exists bookings_insert_driver on public.bookings;
create policy bookings_insert_driver on public.bookings
  for insert
  to authenticated
  with check (driver_id = public.jwt_claim('sub')::uuid);
-- host_id is derived by bookings_guard(), so a caller cannot name their own host.

drop policy if exists bookings_update_participant on public.bookings;
create policy bookings_update_participant on public.bookings
  for update
  to authenticated
  using      (driver_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid or public.is_admin())
  with check (driver_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid or public.is_admin());
-- WHICH transition each participant may perform is bookings_guard()'s job: a guest
-- may cancel, a host may approve, and neither may mark completed or refunded.
-- No DELETE policy: a booking is cancelled, never erased.

-- -----------------------------------------------------------------------------
-- 13. payments  (the guest and staff see the instrument; the host sees only money)
-- -----------------------------------------------------------------------------
drop policy if exists payments_select_payer_or_admin on public.payments;
create policy payments_select_payer_or_admin on public.payments
  for select
  to authenticated
  using (payer_id = public.jwt_claim('sub')::uuid or public.is_admin());

-- No INSERT policy and no insert grant: authenticated may not write payments at
-- all. See the grant list below -- this table is written by confirm_booking()
-- (SECURITY DEFINER, so it runs as its owner and needs no grant to the caller)
-- and by the payment webhook (service_role, which bypasses RLS by design).
--
-- Leaving a direct insert open defeats the confirmed-needs-payment rule. Measured
-- before the revoke: a guest POSTed
--   { "booking_id": <own held booking>, "provider": "manual_simulated",
--     "status": "captured" }
-- and then PATCHed that booking to confirmed/paid successfully. payments_guard()
-- pinned the payer and the amount, so the fake looked perfectly consistent --
-- right guest, right total -- but "captured" was a lie typed into a JSON body.
-- A guard that asks "does a captured payment exist?" is only as strong as who is
-- allowed to write the word "captured".
--
-- No UPDATE policy either: payment status changes come from the webhook
-- (service_role) or from staff. Never from the guest waiting for a result.

-- -----------------------------------------------------------------------------
-- 14. refunds / payouts
-- -----------------------------------------------------------------------------
drop policy if exists refunds_select_participant_or_admin on public.refunds;
create policy refunds_select_participant_or_admin on public.refunds
  for select
  to authenticated
  using (
    requested_by = public.jwt_claim('sub')::uuid
    or public.is_booking_participant(booking_id)
    or public.is_admin()
  );
-- INSERT/UPDATE: staff or service_role only, through the cancellation/refund RPC.

drop policy if exists payouts_select_host_or_admin on public.payouts;
create policy payouts_select_host_or_admin on public.payouts
  for select
  to authenticated
  using (host_id = public.jwt_claim('sub')::uuid or public.is_admin());

-- -----------------------------------------------------------------------------
-- 15. payment_events  (raw provider JSON can contain personal data)
-- -----------------------------------------------------------------------------
drop policy if exists payment_events_select_admin on public.payment_events;
create policy payment_events_select_admin on public.payment_events
  for select
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 16. favorites
-- -----------------------------------------------------------------------------
drop policy if exists favorites_own on public.favorites;
create policy favorites_own on public.favorites
  for all
  to authenticated
  using      (user_id = public.jwt_claim('sub')::uuid)
  with check (user_id = public.jwt_claim('sub')::uuid);

-- -----------------------------------------------------------------------------
-- 17. reviews
--     Published reviews are public: that is what makes a marketplace trustworthy.
--     Unpublished ones are visible only to their author, the host, and staff.
-- -----------------------------------------------------------------------------
drop policy if exists reviews_select_published on public.reviews;
create policy reviews_select_published on public.reviews
  for select
  to anon, authenticated
  using (is_published);

drop policy if exists reviews_select_author_or_host on public.reviews;
create policy reviews_select_author_or_host on public.reviews
  for select
  to authenticated
  using (author_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists reviews_insert_author on public.reviews;
create policy reviews_insert_author on public.reviews
  for insert
  to authenticated
  with check (author_id = public.jwt_claim('sub')::uuid);
-- reviews_guard() derives author/listing/host from the booking and refuses anything
-- but a completed booking, so "review a stay you did not take" is closed twice.

drop policy if exists reviews_update_participant on public.reviews;
create policy reviews_update_participant on public.reviews
  for update
  to authenticated
  using      (author_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid or public.is_admin())
  with check (author_id = public.jwt_claim('sub')::uuid or host_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists reviews_delete_admin on public.reviews;
create policy reviews_delete_admin on public.reviews
  for delete
  to authenticated
  using (public.is_admin());

-- Column discipline: the author edits the text, the host edits the reply, staff
-- moderate. Nobody edits the rating or the identity columns of an existing review.
create or replace function public.reviews_actor_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author  boolean := new.author_id = public.jwt_claim('sub')::uuid;
  v_host    boolean := new.host_id   = public.jwt_claim('sub')::uuid;
  v_trusted boolean := public.is_admin() or public.is_service_role();
begin
  if v_trusted then
    return new;
  end if;

  new.rating       := old.rating;
  new.booking_id   := old.booking_id;
  new.listing_id   := old.listing_id;
  new.author_id    := old.author_id;
  new.host_id      := old.host_id;
  new.is_published := old.is_published;

  if not v_author and not v_host then
    raise exception 'review_edit_requires_author_or_host' using errcode = '42501';
  end if;

  if v_author then
    new.host_response     := old.host_response;
    new.host_responded_at := old.host_responded_at;
  end if;
  if v_host then
    new.comment := old.comment;
    -- Only the reply changes here. Anything else the host sends is discarded.
    new.host_response := coalesce(new.host_response, old.host_response);
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_actor_guard on public.reviews;
create trigger reviews_actor_guard
  before update on public.reviews
  for each row execute function public.reviews_actor_guard();

-- -----------------------------------------------------------------------------
-- 18. notifications
-- -----------------------------------------------------------------------------
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select
  to authenticated
  using (user_id = public.jwt_claim('sub')::uuid or public.is_admin());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update
  to authenticated
  using      (user_id = public.jwt_claim('sub')::uuid)
  with check (user_id = public.jwt_claim('sub')::uuid);
-- No INSERT policy: push_notification() (a SECURITY DEFINER RPC) is the only writer,
-- so a user cannot inject a notification into someone else's inbox.

-- -----------------------------------------------------------------------------
-- 19. ev_stations / station_connectors
--     Public reference data. Written only by the importer (service_role) or staff.
-- -----------------------------------------------------------------------------
drop policy if exists ev_stations_select_public on public.ev_stations;
create policy ev_stations_select_public on public.ev_stations
  for select
  to anon, authenticated
  using (true);

drop policy if exists ev_stations_write_admin on public.ev_stations;
create policy ev_stations_write_admin on public.ev_stations
  for all
  to authenticated
  using      (public.is_admin())
  with check (public.is_admin());

drop policy if exists station_connectors_select_public on public.station_connectors;
create policy station_connectors_select_public on public.station_connectors
  for select
  to anon, authenticated
  using (true);

drop policy if exists station_connectors_write_admin on public.station_connectors;
create policy station_connectors_write_admin on public.station_connectors
  for all
  to authenticated
  using      (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 20. Views: the two deliberate DEFINER views are restated here.
--
-- host_public and platform_fee_view run as their owner on purpose: they are the
-- public-safe projection of a table the public must NOT read directly (profiles,
-- platform_settings). Each names its columns, so "what leaks" is one reviewable
-- line of SQL instead of "whatever the table has today".
-- Every other view stays security_invoker, so RLS on the base table decides.
-- -----------------------------------------------------------------------------
create or replace view public.host_public
with (security_invoker = false) as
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

create or replace view public.platform_fee_view
with (security_invoker = false) as
select
  ps.commission_bps,
  round((ps.commission_bps::numeric / 100.0), 2)::numeric(6,2) as commission_percent,
  ps.hold_minutes,
  ps.default_cancel_free_hours,
  ps.currency_code,
  ps.day_starts_hour,
  ps.day_ends_hour,
  ps.station_attribution_text
from public.platform_settings ps
where ps.id = true;

-- -----------------------------------------------------------------------------
-- 21. Grants.
--
-- Select is broad because RLS decides the rows: anon can "select from bookings"
-- and get zero rows. DML is narrow and listed by name, so "who may write what"
-- is one readable block instead of a set of defaults nobody checked.
--
-- service_role is NOT revoked anywhere: it bypasses RLS by design and its key
-- lives only in Edge Function secrets, never in a VITE_ variable.
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on all tables   in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ALL TABLES covers tables and views alike (there is no "ALL VIEWS" grammar).
grant select on all tables in schema public to anon;
grant select on all tables in schema public to authenticated;

-- Self-service profile and self-submitted verification requests (policies plus
-- verifications_guard decide what those writes can actually contain).
grant insert, update on public.profiles      to authenticated;
grant insert, update on public.verifications to authenticated;

-- A host manages their own listing and everything attached to it.
grant insert, update, delete on public.listings                to authenticated;
grant insert, update, delete on public.listing_locations        to authenticated;
grant insert, update, delete on public.listing_photos           to authenticated;
grant insert, update, delete on public.listing_connectors       to authenticated;
grant insert, update, delete on public.availability_rules       to authenticated;
grant insert, update, delete on public.availability_exceptions  to authenticated;

-- A guest books, and cancels, through these two.
grant insert, update on public.bookings to authenticated;
-- payments is deliberately absent: see policy note 13 above. A guest's payment
-- row is written by confirm_booking(), which runs as its owner, not by the guest.

-- Saved places, and the guest's own review.
grant insert, delete on public.favorites to authenticated;
grant insert, update on public.reviews   to authenticated;

-- Triggers need their functions callable, and the policy predicates are already
-- observable through the policies themselves, so execute stays broad, then the
-- money-and-status RPCs are taken back. Trigger functions cannot be called
-- directly by a client at all (Postgres refuses), so the guards are unreachable
-- from the browser regardless.
grant execute on all functions in schema public to anon, authenticated;

-- Not callable from a browser session. These belong to Edge Functions (service_role)
-- or to a staff member running SQL.
revoke execute on function public.write_audit(text, text, text, jsonb)     from anon, authenticated;
revoke execute on function public.release_expired_holds()                  from anon, authenticated;
revoke execute on function public.refresh_listing_public_point(uuid)       from anon, authenticated;
revoke execute on function public.push_notification(uuid, text, text, text, text) from anon, authenticated;
revoke execute on function public.inr_to_paise(numeric)                    from anon, authenticated;

-- Future tables, sequences, and functions in public start invisible to the API
-- and must be granted on purpose. That is a fail-closed default: a forgotten
-- grant is a 403/404 a developer sees immediately, not a leak discovered later.
-- Every migration after this one names its own grants.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- =============================================================================
-- SpaceShare | Migration 01 | Identity: profiles, roles, verifications, audit
-- Owner: Member 1 (Backend & Database Lead)
--
-- Contract to Member 4 (Frontend/Auth lead):
--   * Every auth.users row automatically gets exactly one public.profiles row
--     keyed by the same UUID. You never have to create a profile yourself.
--   * Roles live in public.user_roles, never in a profile column and never in
--     client metadata. `admin` can only be granted by an existing admin or by
--     the service role.
--   * Read the caller's profile through public.me() (RPC) or public.profiles
--     filtered by auth.uid(). Public-facing "who is the host" data comes from
--     the public_host_profiles VIEW, which contains no phone/email/address.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Current-request helpers
-- These read the PostgREST request context. They are SECURITY DEFINER so that
-- role checks still work when RLS would otherwise hide user_roles from the
-- very user trying to prove who they are. Each one pins search_path.
-- -----------------------------------------------------------------------------

create or replace function public.jwt_claim(p_claim text)
returns text
language sql
stable
security invoker
as $$
  -- current_setting(..., true) returns NULL instead of raising when unset.
  select nullif(
    (nullif(current_setting('request.jwt.claims', true), ''))::jsonb ->> p_claim,
    ''
  )
$$;

comment on function public.jwt_claim(text) is
  'Reads one claim from the PostgREST JWT claims setting. NULL outside a request context.';

-- THE acting role of the current request, or NULL when there is no request.
--
-- Why this exists instead of just using current_user: every guard trigger and
-- helper in this schema is SECURITY DEFINER, and inside such a function
-- current_user is the FUNCTION OWNER (postgres), not the person who sent the
-- request. Verified against a live Supabase stack:
--     anon REST request  -> security invoker : current_user = anon
--     anon REST request  -> security definer : current_user = postgres,
--                                               session_user = authenticator
-- So "is the caller an admin?" cannot be answered by current_user anywhere in
-- this schema. The JWT claims are GUCs set by PostgREST and survive the DEFINER
-- hop, so they are the only trustworthy source. Measured, not assumed.
create or replace function public.request_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  )
$$;

comment on function public.request_role() is
  'Role claim of the current request, or NULL outside a request context. Survives a SECURITY DEFINER hop; current_user does not.';

-- The principal responsible for the current statement, for audit trails.
-- In a request: the claimed role. Outside one (migration, seed, psql, test run):
-- session_user, which is the real login. Never current_user: a SECURITY DEFINER
-- hop rewrites current_user to the function owner and would record every action
-- as if the table owner had performed it.
create or replace function public.current_jwt_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.request_role(), session_user::text)
$$;

create or replace function public.is_service_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The claim, not current_user: inside a SECURITY DEFINER trigger current_user
  -- is the owner, so testing it here would answer 'no' to an Edge Function that
  -- really is the service role, and 'yes' to nothing else.
  select public.request_role() = 'service_role'
     or (public.request_role() is null and session_user::text = 'service_role')
$$;

comment on function public.is_service_role() is
  'True only when the acting role is service_role (an Edge Function or other server caller). False for anon, authenticated, and for a migration/seed/psql session.';

-- -----------------------------------------------------------------------------
-- Trusted-caller helper
--
-- Some guards must be bypassable by the platform but NOT by a browser. This is
-- the predicate that means "this statement was issued by the platform itself":
-- the service role (an Edge Function, a webhook handler, the SQL editor) or a
-- plain migration/seed/psql/test session, which has no JWT in flight at all.
--
-- A browser request is anon or authenticated and always carries a JWT, so
-- request_role() is non-null there and this returns false -- which is the exact
-- split these guards need: the server may perform a write the client may not.
--
-- Deliberately broader than is_service_role(). A migration or a smoke test runs
-- as postgres with no JWT; if it had to pass is_service_role() it would be
-- refused by its own guard, and the migration would fail for a reason that has
-- nothing to do with security. Use is_service_role() when the caller must be an
-- Edge Function; use this one when the only thing being ruled out is a browser.
-- -----------------------------------------------------------------------------
create or replace function public.trusted_caller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.request_role() is null
      or public.request_role() in ('service_role', 'postgres')
$$;

comment on function public.trusted_caller() is
  'True for the service role and for non-request sessions (migration, seed, psql, tests). False for any anon or authenticated browser request. Use for guards the server may perform and the client may not.';

-- -----------------------------------------------------------------------------
-- profiles
-- 1:1 with auth.users. Sensitive columns (phone) exist here but are never
-- granted to anon; see the RLS migration and the public_host_profiles view.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key,           -- same UUID as auth.users.id
  full_name       text not null default '',
  email           text not null,
  phone           text,                       -- optional; E.164 India form only
  avatar_path     text,                       -- storage object path, not a URL
  city            text not null default 'New Delhi',
  bio             text,
  is_visible      boolean not null default true,  -- host may hide their profile card
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint profiles_id_not_null check (id is not null),

  -- Email is not owned here (auth owns it) but is copied for convenience.
  constraint profiles_email_shape check (position('@' in email) > 1),

  -- Only Indian mobile numbers in E.164. Anything else is rejected at the door,
  -- which keeps phone matching predictable and avoids storing stray formats.
  constraint profiles_phone_shape check (
    phone is null
    or phone ~ '^\+91[6-9][0-9]{9}$'
  ),

  constraint profiles_full_name_length check (char_length(full_name) <= 120),
  constraint profiles_city_length check (char_length(city) <= 120),
  constraint profiles_avatar_path_length check (char_length(avatar_path) <= 512)
);

comment on table public.profiles is
  'Application profile, one row per auth user. Member 1 owns this table; Member 4 owns the OAuth flow that creates auth users.';
comment on column public.profiles.avatar_path is
  'Relative path inside the avatars storage bucket. Never a signed URL.';

create index profiles_city_idx on public.profiles (city);

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Automatic profile creation on signup
-- GoTrue inserts into auth.users as supabase_auth_admin, which has no rights
-- on public.profiles, so this trigger must be SECURITY DEFINER.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_email     text;
begin
  v_email := coalesce(new.email, new.phone, new.id::text || '@unset.spaceshare.local');

  -- Prefer a real display name from the OAuth provider; fall back to the
  -- local part of the email so a brand-new Google user is never nameless.
  v_full_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    split_part(v_email, '@', 1)
  );

  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    left(v_full_name, 120),
    v_email,
    nullif(new.phone, '')
  )
  on conflict (id) do update
    set email     = excluded.email,
        full_name = public.profiles.full_name;  -- never overwrite a user-edited name

  return new;
end;
$$;

comment on function public.handle_new_auth_user() is
  'Creates the public.profiles row for every new auth user (password or Google OAuth). Idempotent.';

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Keep profiles.email aligned when the auth identity changes (email change,
-- Google linking). Name is deliberately NOT touched.
create or replace function public.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set email = new.email,
         phone = coalesce(nullif(new.phone, ''), phone)
   where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of email, phone on auth.users
  for each row execute function public.handle_auth_user_email_change();

-- -----------------------------------------------------------------------------
-- user_roles
-- One row per (user, role). A user may hold driver and host together, which is
-- the normal SpaceShare case: someone rents a bay and also lists their charger.
-- -----------------------------------------------------------------------------
create table public.user_roles (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null,
  granted_by  uuid references public.profiles(id) on delete set null,
  granted_at  timestamptz not null default now(),

  primary key (user_id, role),

  constraint user_roles_role_value check (role in ('driver', 'host', 'admin'))
);

comment on table public.user_roles is
  'Authoritative role assignment. Admin is never self-service: see user_roles_guard_insert.';

create index user_roles_role_idx on public.user_roles (role);

-- Does the acting principal hold admin (or is it the service role)?
-- Same rule as is_admin(): the request's JWT decides, because current_user is
-- the function owner inside this SECURITY DEFINER body and proves nothing about
-- who sent the request.
create or replace function public.actor_may_grant_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_uid  uuid;
begin
  v_role := public.request_role();

  if v_role = 'service_role' then
    return true;                              -- Edge Function / server-side grant
  end if;

  if v_role is null then
    -- No request context: only a maintenance login may bootstrap the first admin.
    return session_user::text in ('postgres', 'supabase_auth_admin');
  end if;

  v_uid := public.jwt_claim('sub');
  if v_uid is null then
    return false;
  end if;

  return exists (
    select 1 from public.user_roles ur
     where ur.user_id = v_uid and ur.role = 'admin'
  );
end;
$$;

-- Guard 1: nobody grants admin unless they already are admin (or the service role).
create or replace function public.user_roles_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'admin' and not public.actor_may_grant_admin() then
    raise exception 'admin_role_requires_trusted_grant'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Guard 2: the last admin cannot be demoted or removed, so the platform can
-- never lock itself out of administration.
create or replace function public.user_roles_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_count integer;
begin
  if old.role = 'admin' then
    select count(*) into v_admin_count from public.user_roles where role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'cannot_remove_last_admin' using errcode = '23514';
    end if;
  end if;
  return old;
end;
$$;

create trigger user_roles_guard_insert
  before insert on public.user_roles
  for each row execute function public.user_roles_guard_insert();

create trigger user_roles_guard_delete
  before delete on public.user_roles
  for each row execute function public.user_roles_guard_delete();

-- Convenience predicates used by RLS policies. SECURITY DEFINER so a policy can
-- ask "is this user a host/admin" without granting read access to user_roles.
create or replace function public.has_role(p_user_id uuid, p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1 from public.user_roles ur
     where ur.user_id = p_user_id and ur.role = p_role
  )
$$;

-- Is the principal behind the current statement an administrator?
--
-- This function used to end with:
--     or current_user::text in ('service_role', 'postgres')
-- which is always TRUE inside a SECURITY DEFINER function, because such a
-- function runs as its owner. Since is_admin() is DEFINER, and since it is
-- called both from guard triggers and from RLS policies, that arm silently
-- answered "yes, you are an admin" to every anon and authenticated request that
-- reached it -- opening listings_delete_owner_or_admin, bookings_update_participant,
-- verifications_update_self_or_admin and every other admin arm in the policy set.
-- current_user is therefore not usable for authorisation anywhere in this schema.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    -- A real request reached us. Its JWT is the only admissible evidence.
    when public.request_role() is not null then
         public.request_role() = 'service_role'            -- server-side principal
      or public.has_role(public.jwt_claim('sub')::uuid, 'admin')
    -- No request at all: a migration, a seed, a psql session, a test run.
    -- Not reachable from HTTP, because PostgREST always sets the claims.
    else session_user::text in ('postgres', 'supabase_auth_admin')
  end
$$;

comment on function public.is_admin() is
  'True for the service role, for a user holding admin in user_roles, or for a maintenance session with no request context. Never inferred from current_user.';

-- -----------------------------------------------------------------------------
-- verifications
-- Only the FACT that a check happened is stored: which provider, an opaque
-- provider reference, a consent timestamp and a status. No Aadhaar number,
-- no Aadhaar OTP, no document image, no biometrics.
-- -----------------------------------------------------------------------------
create table public.verifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  provider      text not null,
  provider_ref  text,
  status        text not null default 'pending',
  consent_at    timestamptz not null default now(),
  verified_at   timestamptz,
  expires_at    timestamptz,
  reviewed_by   uuid references public.profiles(id) on delete set null,
  review_note   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint verifications_provider_value check (
    provider in ('phone_otp', 'email', 'pan', 'driver_licence', 'guest', 'kyc_vendor', 'manual_review')
  ),
  constraint verifications_status_value check (
    status in ('pending', 'in_review', 'approved', 'rejected', 'expired', 'requires_resubmission')
  ),

  -- Active guard against the most likely way this table gets abused: a 12-digit
  -- Aadhaar number pasted into provider_ref. Aadhaar identity may only ever be
  -- referenced through a compliant vendor's opaque token.
  constraint verifications_no_raw_aadhaar_number check (
    provider_ref is null
    or provider_ref !~ '^[0-9]{12}$'
  ),

  constraint verifications_review_note_length check (char_length(review_note) <= 1000),

  -- A re-check replaces the previous attempt for the same provider rather than
  -- piling up rows.
  constraint verifications_one_per_provider unique (user_id, provider),

  constraint verifications_verified_not_before_consent check (
    verified_at is null or verified_at >= consent_at
  )
);

comment on table public.verifications is
  'KYC/identity status only. Raw Aadhaar numbers, Aadhaar OTPs and biometrics must never be written here.';

create index verifications_user_idx on public.verifications (user_id);
create index verifications_status_idx on public.verifications (status);

create trigger verifications_touch_updated_at
  before update on public.verifications
  for each row execute function public.touch_updated_at();

-- A user is a "verified host" when a host-grade check is approved and unexpired.
create or replace function public.is_verification_approved(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.verifications v
     where v.user_id = p_user_id
       and v.status = 'approved'
       and (v.expires_at is null or v.expires_at > now())
  )
$$;

-- -----------------------------------------------------------------------------
-- audit_logs
-- Append-only. Written only by SECURITY DEFINER functions. Readable by admin
-- and service role only.
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id            bigint generated always as identity primary key,
  actor_id      uuid references public.profiles(id) on delete set null,
  actor_role    text,                      -- JWT role claim captured at write time
  action        text not null,             -- e.g. 'booking.create', 'payout.mark_paid'
  target_table  text,
  target_id     text,
  payload       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),

  constraint audit_logs_action_length check (char_length(action) between 3 and 120),
  constraint audit_logs_payload_object check (jsonb_typeof(payload) = 'object')
);

comment on table public.audit_logs is
  'Append-only trail of money and state transitions. Must never contain payment secrets, JWTs or document numbers.';

create index audit_logs_target_idx on public.audit_logs (target_table, target_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- Append-only enforcement: no UPDATE and no DELETE on an audit table.
create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs are append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update
  before update on public.audit_logs
  for each row execute function public.audit_logs_immutable();

create trigger audit_logs_no_delete
  before delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

-- Write helper. SECURITY DEFINER: application roles insert audit rows only via
-- this function, which also snapshots the actor.
create or replace function public.write_audit(
  p_action text,
  p_target_table text default null,
  p_target_id text default null,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, actor_role, action, target_table, target_id, payload)
  values (
    public.jwt_claim('sub')::uuid,
    public.current_jwt_role(),
    p_action,
    p_target_table,
    p_target_id,
    coalesce(p_payload, '{}'::jsonb)
  );
end;
$$;

-- =============================================================================
-- SpaceShare | Migration 11 | Storage buckets and RLS policies
-- Owner: Member 1 (Backend & Database Lead)
--
-- Purpose:
--   Sets up RLS policies for storage.objects to ensure files in the
--   listing-photos and avatars buckets are only accessible by authorized users.
--
-- Buckets (must be created via Supabase CLI before running):
--   - listing-photos: Public-read for live listings, write by owner
--   - avatars: Authenticated only for user profile pictures
--
-- Storage path format: listings/{uuid}/{filename} or avatars/{id}
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Storage buckets are managed by Supabase Storage service.
-- Do not create tables manually. The storage schema is owned by 'authenticator'.
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- Helper functions for storage RLS policy evaluation
-- These run in SECURITY DEFINER context to check ownership from profiles.
-- Storage path format: listings/{uuid}/{filename}
-- -----------------------------------------------------------------------------

-- Check if a profile's avatar_path matches the given storage path
create or replace function public.avatar_is_owned(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p.avatar_path = p_name
  from public.profiles p
  where p.id = public.jwt_claim('sub')::uuid;
$$;

-- Check if a listing photo belongs to a listing owned by the caller
-- Storage path format: listings/{uuid}/{filename}
-- split_part(path, '/', 2) = listing UUID
create or replace function public.listing_photo_is_owned(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
  declare
    v_listing_id uuid;
  begin
    -- Extract listing UUID from path: listings/{uuid}/...
    v_listing_id := split_part(p_name, '/', 2)::uuid;
    return public.owns_listing(v_listing_id);
  exception when others then
    return false;
  end;
$$;

-- Check if a listing is live (publicly readable for storage access)
-- Storage path format: listings/{uuid}/{filename}
-- split_part(path, '/', 2) = listing UUID
create or replace function public.listing_is_live(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
  declare
    v_listing_id uuid;
  begin
    v_listing_id := split_part(p_name, '/', 2)::uuid;
    return exists (
      select 1 from public.listings l
      where l.id = v_listing_id
        and l.status = 'live'
    );
  exception when others then
    return false;
  end;
$$;

-- -----------------------------------------------------------------------------
-- Storage object security
-- storage.objects inherits RLS from no policy, meaning all reads are denied
-- by default. We explicitly grant what we need.
-- The storage schema owner is 'authenticator', so we use SECURITY DEFINER functions.
-- -----------------------------------------------------------------------------

-- -------------------------------------------------------------------------
-- Listings bucket policies
-- Photos for live listings: public read, owner write
-- Photos for draft/pending listings: owner only (authenticated)
-- -------------------------------------------------------------------------

-- Public read for listing photos: can read if listing is live
drop policy if exists listing_photos_public_select on storage.objects;
create policy listing_photos_public_select on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'listing-photos'
    and public.listing_is_live(name)
  );

-- Owner read for listing photos (also covers public read for owned listings)
drop policy if exists listing_photos_owner_select on storage.objects;
create policy listing_photos_owner_select on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and public.listing_photo_is_owned(name)
  );

-- Owner write for listing photos
drop policy if exists listing_photos_owner_write on storage.objects;
create policy listing_photos_owner_write on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and public.listing_photo_is_owned(name)
  )
  with check (
    bucket_id = 'listing-photos'
    and (
      public.listing_photo_is_owned(name)
      or public.is_admin()
      or public.is_service_role()
    )
  );

-- -------------------------------------------------------------------------
-- Avatars bucket policies
-- Owner read/write only
-- -------------------------------------------------------------------------

-- Owner read for avatars (authenticated only)
drop policy if exists avatars_owner_select on storage.objects;
create policy avatars_owner_select on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and public.avatar_is_owned(name)
  );

-- Owner write for avatars (authenticated only)
drop policy if exists avatars_owner_write on storage.objects;
create policy avatars_owner_write on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'avatars'
    and public.avatar_is_owned(name)
  )
  with check (
    bucket_id = 'avatars'
    and (
      public.avatar_is_owned(name)
      or public.is_admin()
      or public.is_service_role()
    )
  );

-- -----------------------------------------------------------------------------
-- Comments
-- -----------------------------------------------------------------------------
comment on function public.avatar_is_owned(text) is
  'Check if the caller owns the avatar at the given storage path.';
comment on function public.listing_photo_is_owned(text) is
  'Check if the caller owns the listing that the photo belongs to.';
comment on function public.listing_is_live(text) is
  'Check if the listing for the photo is in live status (publicly readable).';
comment on policy listing_photos_public_select on storage.objects is
  'Public read access for listing photos when listing is live.';
comment on policy listing_photos_owner_select on storage.objects is
  'Owner can read their own listing photos.';
comment on policy listing_photos_owner_write on storage.objects is
  'Owner and admin can modify listing photos. Service role bypasses.';
comment on policy avatars_owner_select on storage.objects is
  'Owner can read their own avatar (authenticated only).';
comment on policy avatars_owner_write on storage.objects is
  'Users can modify their own avatars; admins and service role can modify all.';
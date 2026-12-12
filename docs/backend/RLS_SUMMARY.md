# Row-Level Security Summary

> **Member 1 (Backend & Database Lead)**

## Policy Philosophy

1. **RLS is ON for every table** - No unprotected tables
2. **Policies answer "may this caller touch this ROW"** - Column-level discipline lives in triggers/guards
3. **Helper predicates are SECURITY DEFINER** - Prevents policy recursion
4. **Privileged writes through SECURITY DEFINER RPCs or service_role**

---

## Role Vocabulary

| Role | Description |
|------|-------------|
| `anon` | Unauthenticated visitor |
| `authenticated` | Logged-in user (JWT `sub` claim) |
| `service_role` | Bypasses RLS; **Edge Functions only**, never client-side |

---

## Key Security Functions

### `jwt_claim(text)` → text
Reads one claim from `request.jwt.claims` GUC. Returns NULL if not found.

```sql
select nullif(
  (nullif(current_setting('request.jwt.claims', true), ''))::jsonb ->> p_claim,
  ''
);
```

### `request_role()` → text
Returns the JWT `role` claim, or NULL. Survives SECURITY DEFINER hops.

### `is_admin()` → boolean
True for admin users or service_role.

### `is_service_role()` → boolean
True when `request_role() = 'service_role'` or `session_user = 'service_role'`.

### `owns_listing(uuid)` → boolean
Checks if the caller owns the listing.

### `listing_is_readable(uuid)` → boolean
True if listing status='live', owned by caller, or caller is admin.

### `listing_is_live(text)` → boolean
True if listing is live, checking via storage path (for storage RLS policies).
Path format: `listings/{uuid}/{filename}`.
**NOTE:** This function is used in SECURITY DEFINER context to check listing status
for public read access to listing photos.

### `avatars` bucket policies (auth-only)

| Bucket | Policy | Access |
|--------|--------|--------|
| `avatars` | Owner read | `avatar_is_owned(name)` - checks if caller owns the avatar (authenticated only) |
| `avatars` | Authenticated write | `avatar_is_owned(name) OR is_admin() OR is_service_role()` |

**Rationale:** Avatars are user profile pictures and should NOT be publicly readable.
Only the owner (authenticated) or admin can access them.

### `listing_photo_is_owned(text)` → boolean
True if caller owns the listing (via storage path), for storage RLS.

### `avatar_is_owned(text)` → boolean
True if caller's avatar_path matches the given storage path.

---

## Storage Buckets

Storage buckets are managed by Supabase Storage service. Create via CLI:

```bash
supabase storage create-bucket listing-photos --public --file-size-limit=10MB
supabase storage create-bucket avatars --public=false --file-size-limit=5MB
```

| Bucket | Policy | Access |
|--------|--------|--------|
| `listing-photos` | Public read | `listing_is_live(name)` - checks if listing is live |
| `listing-photos` | Authenticated read | `listing_photo_is_owned(name)` - checks if caller owns the listing |
| `listing-photos` | Owner write | `listing_photo_is_owned(name) OR is_admin() OR is_service_role()` |
| `avatars` | Authenticated read | `avatar_is_owned(name)` - checks if caller owns the avatar (authenticated only) |
| `avatars` | Authenticated write | `avatar_is_owned(name) OR is_admin() OR is_service_role()` |

---

## SECURITY DEFINER Context

**Critical:** Inside SECURITY DEFINER functions:
- `current_user` = `postgres` (function owner)
- `session_user` = `authenticator` or `service_role`

❌ **WRONG:** `current_user = 'postgres'` always returns true

✅ **CORRECT:** Use `request.jwt.claims` via `jwt_claim()` or `request_role()`

---

## Table Policies

### profiles

| Policy | Role | Access |
|--------|------|--------|
| `profiles_select_self_or_admin` | authenticated | `id = current_user OR is_admin()` |
| `profiles_update_self` | authenticated | `id = current_user` |
| INSERT/DELETE | - | None (trigger handles, cascade delete) |

### user_roles

| Policy | Role | Access |
|--------|------|--------|
| `user_roles_select_self_or_admin` | authenticated | `user_id = current_user OR is_admin()` |
| INSERT/UPDATE/DELETE | - | Admin/service_role only via guard triggers |

### verifications

| Policy | Role | Access |
|--------|------|--------|
| `verifications_select_self_or_admin` | authenticated | `user_id = current_user OR is_admin()` |
| `verifications_insert_self` | authenticated | `user_id = current_user` |
| `verifications_update_self_or_admin` | authenticated | `user_id = current_user OR is_admin()` |
| `verifications_delete_admin` | authenticated | `is_admin()` |

**Guard:** `verifications_guard()` prevents self-approval of verifications.

### listings

| Policy | Role | Access |
|--------|------|--------|
| `listings_select_public_live` | anon, authenticated | `status = 'live'` |
| `listings_select_owner` | authenticated | `owner_id = current_user` |
| `listings_select_admin` | authenticated | `is_admin()` |
| `listings_insert_owner` | authenticated | `owner_id = current_user OR is_admin()` |
| `listings_update_owner_or_admin` | authenticated | `owner_id = current_user OR is_admin()` |
| `listings_delete_owner_or_admin` | authenticated | `owner_id = current_user OR is_admin()` |

### listing_locations

| Policy | Role | Access |
|--------|------|--------|
| `listing_locations_select_owner_admin_guest` | authenticated | `owns_listing() OR is_admin() OR booking_address_is_disclosable()` |
| `listing_locations_write_owner_or_admin` | authenticated | `owns_listing() OR is_admin()` |

**Guard:** `listings_guard()` validates publishing rules.
**Guard:** `listings_force_draft_owner()` sets `status='draft'` on insert.
**Guard:** `listings_edit_guard()` validates status transitions.

### listing_photos

| Policy | Role | Access |
|--------|------|--------|
| `listing_photos_select_with_listing` | anon, authenticated | `is_public AND listing_is_readable()` |
| `listing_photos_write_owner_or_admin` | authenticated | `owns_listing() OR is_admin()` |

**Guard:** `listing_photos_guard()` ensures storage path matches listing_id.

### listing_connectors

| Policy | Role | Access |
|--------|------|--------|
| `listing_connectors_select_with_listing` | anon, authenticated | `listing_is_readable()` |
| `listing_connectors_write_owner_or_admin` | authenticated | `owns_listing() OR is_admin()` |

### availability_rules / availability_exceptions

| Policy | Role | Access |
|--------|------|--------|
| Full access | authenticated | `owns_listing() OR is_admin()` |

### platform_settings

| Policy | Role | Access |
|--------|------|--------|
| `platform_settings_select_admin` | authenticated | `is_admin()` |
| `platform_settings_update_admin` | authenticated | `is_admin()` |

**View:** `platform_fee_view` runs SECURITY DEFINER, exposes only needed columns.

### bookings

| Policy | Role | Access |
|--------|------|--------|
| `bookings_select_participant` | authenticated | `driver_id = current_user OR host_id = current_user OR is_admin()` |
| `bookings_insert_driver` | authenticated | `driver_id = current_user` |
| `bookings_update_participant` | authenticated | `driver_id = current_user OR host_id = current_user OR is_admin()` |

**Guard:** `bookings_guard()` enforces status transitions and price locking.

### payments

| Policy | Role | Access |
|--------|------|--------|
| `payments_select_payer_or_admin` | authenticated | `payer_id = current_user OR is_admin()` |
| `payments_insert_payer` | authenticated | `payer_id = current_user` |

**Guard:** `payments_guard()` derives payer_id from booking, validates amount.

### refunds / payouts

| Policy | Role | Access |
|--------|------|--------|
| `refunds_select_participant_or_admin` | authenticated | `requested_by = current_user OR is_booking_participant() OR is_admin()` |
| `payouts_select_host_or_admin` | authenticated | `host_id = current_user OR is_admin()` |

### payment_events

| Policy | Role | Access |
|--------|------|--------|
| `payment_events_select_admin` | authenticated | `is_admin()` |

### favorites

| Policy | Role | Access |
|--------|------|--------|
| `favorites_own` | authenticated | `user_id = current_user` |

### reviews

| Policy | Role | Access |
|--------|------|--------|
| `reviews_select_published` | anon, authenticated | `is_published = true` |
| `reviews_select_author_or_host` | authenticated | `author_id = current_user OR host_id = current_user OR is_admin()` |
| `reviews_insert_author` | authenticated | `author_id = current_user` |
| `reviews_update_participant` | authenticated | `author_id = current_user OR host_id = current_user OR is_admin()` |
| `reviews_delete_admin` | authenticated | `is_admin()` |

**Guard:** `reviews_actor_guard()` prevents unauthorized edits.

### notifications

| Policy | Role | Access |
|--------|------|--------|
| `notifications_select_own` | authenticated | `user_id = current_user OR is_admin()` |
| `notifications_update_own` | authenticated | `user_id = current_user` |

### ev_stations / station_connectors

| Policy | Role | Access |
|--------|------|--------|
| `ev_stations_select_public` | anon, authenticated | `true` (public data) |
| `ev_stations_write_admin` | authenticated | `is_admin()` |
| `station_connectors_select_public` | anon, authenticated | `true` (public data) |
| `station_connectors_write_admin` | authenticated | `is_admin()` |

### Storage (storage.objects)

| Bucket | Policy | Access |
|--------|--------|--------|
| `listing-photos` | Public read | `listing_is_live(name)` - checks if listing is live |
| `listing-photos` | Authenticated read | `listing_photo_is_owned(name)` - checks if caller owns the listing |
| `listing-photos` | Owner write | `listing_photo_is_owned(name) OR is_admin() OR is_service_role()` |
| `avatars` | Authenticated read | `avatar_is_owned(name)` - checks if caller owns the avatar |
| `avatars` | Authenticated write | `avatar_is_owned(name) OR is_admin() OR is_service_role()` |

---

## Grant Summary

```sql
-- Base access
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant select on all views in schema public to anon, authenticated;
grant select on all tables in schema public to authenticated;
grant select on all views in schema public to authenticated;

-- Authenticated write access
grant insert, update, delete on public.profiles to authenticated;
grant insert, update, delete on public.verifications to authenticated;
grant insert, update, delete on public.listings to authenticated;
grant insert, update, delete on public.listing_locations to authenticated;
grant insert, update, delete on public.listing_photos to authenticated;
grant insert, update, delete on public.listing_connectors to authenticated;
grant insert, update, delete on public.availability_rules to authenticated;
grant insert, update, delete on public.availability_exceptions to authenticated;
grant insert, update on public.bookings to authenticated;
grant insert on public.payments to authenticated;
grant insert, delete on public.favorites to authenticated;
grant insert, update on public.reviews to authenticated;

-- Function access
grant execute on all functions in schema public to anon, authenticated;
-- Then REVOKE sensitive functions from anon/authenticated:
revoke execute on function public.write_audit(...) from anon, authenticated;
revoke execute on function public.release_expired_holds() from anon, authenticated;
revoke execute on function public.refresh_listing_public_point(uuid) from anon, authenticated;
revoke execute on function public.push_notification(...) from anon, authenticated;

-- Default privileges (fail-closed)
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
```

---

## Security Checklist

- [x] All tables have RLS enabled
- [x] No `FORCE ROW LEVEL SECURITY` (allows SECURITY DEFINER helpers to read)
- [x] All write policies audited against triggers
- [x] No `.env` or secrets committed
- [x] Service role key stored in Edge Function secrets only
- [x] Raw Aadhaar never stored (constraint enforced)
- [x] All RPCs have `set search_path = ''`
- [x] All SECURITY DEFINER functions use `request.jwt.claims` for role checks
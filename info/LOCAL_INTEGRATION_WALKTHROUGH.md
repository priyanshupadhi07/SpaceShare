# SpaceShare Local Integration Walkthrough

## 1. Starting the Backend (Supabase)

```bash
cd /home/ayushmahapatra/Personal/Project/SpaceShare
supabase start  # or docker-compose start if using named containers
```

- **REST API**: `http://127.0.0.1:54321`
- **Postgres**: Port 54322 (Docker internal)
- **DB access**: `docker exec supabase_db_SpaceShare psql -U postgres -d postgres`

All migrations applied (12/11-12/11), 4 seed listings present.

## 2. Starting the Frontend

```bash
cd /home/ayushmahapatra/Personal/Project/SpaceShare/frontend
# No package.json - static site
# Dev server running at http://127.0.0.1:5173
```

Environment file required at `frontend/.ss_env.local.js`:
```javascript
window.SS_ENV = {
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_ANON_KEY: "eyJ..."
};
```

The frontend is just a static site — no npm needed. It's currently already running (PID 1684296), but here's how to start it fresh anytime:

cd ~/Personal/Project/SpaceShare/frontend
python3 -m http.server 5173

Then open http://127.0.0.1:5173/index.html in your browser.

That's it. Two things to remember:

1. The env file must exist — frontend/.ss_env.local.js (already created, gitignored). Without it the site loads but shows only the 9 demo listings with a "demo data" label instead of live backend data.
2. The backend must be up first — if Supabase isn't running, start it with:
cd ~/Personal/Project/SpaceShare
supabase start
   (It's currently up — REST on port 54321.)

Quick health check that both are alive:
curl -s -o /dev/null -w "frontend: %{http_code}\n" http://127.0.0.1:5173/index.html
curl -s -o /dev/null -w "backend:  %{http_code}\n" "http://127.0.0.1:54321/rest/v1/listing_public?limit=1"

If port 5173 is ever taken by a stale server, kill it with kill 1684296 (or whatever ss -tlnp | grep 5173 shows) and start again.

## 3. RPC Flow

| Step | Function | Description |
|------|----------|-------------|
| Search | `listing_search()` | 18 params → returns listings (no duration columns) |
| Detail | `listing_detail()` | Returns full listing + photos + host + availability |
| Slots | `listing_day_slots()` | Available time slots for a date |
| Quote | `quote_listing_price()` | Price calculation |
| Book | `create_booking_hold()` | Creates booking in `hold` state |
| Pay | `confirm_booking()` | **Manual simulated payment** (Razorpay deferred) |
| Cancel | `cancel_booking()` | Cancellation with refund |

Security: All RPCs are `SECURITY DEFINER` with `search_path = ''`. Public views are `security_invoker = true`.

## 4. The Integration Overlay (`ss-backend.js`)

Loaded after `app.js` in `index.html`, it:
- Patches 13 `window.SpaceShareAPI` methods to call Supabase RPCs
- Exposes `window.SSBackend` with `.patched` list, `.url`
- Exposes `window.Market.LISTINGS` (merged 4 server + 9 demo listings)
- Handles `listing_search` → `listing_detail` data flow, adapts duration fields from detail

## 5. Member Roles ✅

From `info/PROJECT_GAPS.md`:

| Member | Role | Status |
|--------|------|--------|
| Member 1 | Backend & Database Lead | ✅ Migrations applied, RPCs working, seed data |
| Member 2 | Marketplace | ⏳ Razorpay integration (deferred to webhook) |
| Member 3 | Maps | ✅ Map view renders 13 Leaflet pins |
| Member 4 | Frontend | ✅ Cards, modal, booking flow working |

## 6. What's Verified Working

```
✅ Backend: Supabase REST + RPC all responding 200
✅ Frontend: Grid view cards [data-listing] open detail via #ovRoot modal  
✅ Booking: Day slot chips render and enable (charger: 13:00, parking: 1-day window)
✅ Map: Leaflet shows 13 pins, no pageerrors after view toggle
✅ Overlay: 13 functions patched, 13 listings merged (4 server + 9 demo)
✅ Count label: "13 spaces available · live data, Delhi NCR"
```

## 7. What Remains

| Task | Owner | Notes |
|------|-------|-------|
| Razorpay webhook Edge Function | Member 1 + Member 2 | Currently `manual_simulated` payment |
| Real E2E booking test | Member 1 (coord) | Full signup → book → pay → confirm flow |
| CI/CD pipeline | Member 1 | GitHub Actions workflow missing |
| Notification delivery | Member 4 + Member 1 | In-app bell, booking emails |
| Legal pages | Member 4 | Privacy, terms, refund policies |

## 8. How to Access Locally

1. **Backend**: `http://127.0.0.1:54321/rest/v1/listing_public?limit=1` (returns 4 listings)
2. **Frontend**: `http://127.0.0.1:5173/index.html`
3. **Browser console**: `window.Market.LISTINGS.length === 13` | `window.SSBackend.url === "http://127.0.0.1:54321"`
4. **Close modal**: Click `.ov-close` button (X icon) in top-right of `#ovRoot`

## 9. Screenshot Artifacts

- `/tmp/sscheck/step1_marketplace.png` — Header shows 13 listings
- `/tmp/sscheck/step2_detail.png` — Charger detail modal with 20+ bookable days
- `/tmp/sscheck/step3_slots.png` — Single time slot chip (09:00–21:00) enabled
- `/tmp/sscheck/step4_map.png` — 13 Leaflet pins visible

Not just Priya — there are 5 demo accounts seeded in supabase/seed.sql, all with the password spaceshare123:

┌─────┬──────────────┬───────────────────┬────────┐
│  #  │     Name     │       Email       │  Role  │
├─────┼──────────────┼───────────────────┼────────┤
│ 1   │ Priya Sharma │ priya@example.com │ host   │
├─────┼──────────────┼───────────────────┼────────┤
│ 2   │ Rahul Mehta  │ rahul@example.com │ driver │
├─────┼──────────────┼───────────────────┼────────┤
│ 3   │ Admin User   │ admin@example.com │ admin  │
├─────┼──────────────┼───────────────────┼────────┤
│ 4   │ Sneha Verma  │ sneha@example.com │ host   │
├─────┼──────────────┼───────────────────┼────────┤
│ 5   │ Amit Patel   │ amit@example.com  │ driver │
└─────┴──────────────┴───────────────────┴────────┘

Details:

- Priya is the main showcase account — she hosts 3 of the 4 seed listings (CP covered parking, Karol Bagh parking, the CCS2 50kW DC charger at Nehru Place) and has the most seeded bookings. The frontend's sign-in hint only mentions her: "Try priya@example.com / spaceshare123" — which is why you may think she's the only one.
- Rahul is the main driver persona (books Priya's CP bay in seed booking #1, left a review: "Spot exactly as described, covered and safe. Priya left clear entry notes for the gate.")
- Admin User is the admin-role account (no avatar, minimal data — a stub).
- Sneha (host) and Amit (driver) are the two extras, also example.com, with phone numbers +91... seeded in public.profiles.

All 5 are real GoTrue users (in auth.users + auth.identities), so any of them can sign in at http://127.0.0.1:5173 and get a real Supabase session — the overlay's sign-in works for all of them, not just Priya. Their roles drive what RLS lets each one see (hosts see their own earnings, drivers see their bookings, admin sees the admin views).
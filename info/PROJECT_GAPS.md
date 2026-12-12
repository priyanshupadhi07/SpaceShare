# SpaceShare — Cross-Team Project Gaps & Unowned Work

> **Status document** — items that fall between the four member workstreams
> (Member 1: Backend/DB, Member 2: Marketplace, Member 3: Maps, Member 4: Frontend).
> None of these are in a member's assignment PDF. They must be explicitly owned
> and scheduled, or the project fails at integration time.
>
> Updated: 2026-12-11 · Owner: Member 1 (Backend & Database Lead), as team coordinator

---

## Priority Key

- **P0** — blocks the final demo or final presentation
- **P1** — needed for a credible, working submission
- **P2** — professional polish, good if time permits

---

## 1. End-to-End Integration Testing — **P0**

**Gap:** No member owns "a real user books a real slot, end to end." Each member
works against their own slice; nobody has exercised the full journey:

```
Signup → Profile → Create listing → Publish → Search → Booking hold →
Host approve → Razorpay pay → Confirm → Review → Payout
```

**Risk:** This is the single biggest schedule risk. Every handoff between members
(auth claims, listing status transitions, booking RPCs, payment webhook, views)
is where breakage happens, and currently no one tests those seams.

**Suggested owner:** Member 1 coordinates; everyone participates.

**Deliverables:**
- A written E2E test plan (happy path + 3 failure paths: payment failed, host rejects, double-booking attempt)
- Two real test accounts per role (driver, host, admin) created via the actual signup flow — not just seed rows
- A recorded demo (screen capture) proving the full journey works

---

## 2. CI/CD Pipeline — **P1**

**Gap:** No GitHub Actions workflow exists. No automated migration check, no lint,
no deploy pipeline.

**Deliverables:**
- `.github/workflows/ci.yml`:
  - On PR: SQL syntax check for `supabase/migrations/`, lint frontend, run `tests/sql/`
  - On merge to `main`: deploy migrations to a hosted Supabase project
- A hosted Supabase project (free/dev tier is fine) so the team tests against one shared database instead of only local
- Migration policy: migrations are forward-only, reviewed, applied via CI — never hand-edited on the hosted DB

**Suggested owner:** Member 1.

---

## 3. Razorpay Test Account & Keys — **P0**

**Gap:** The payment flow (Member 2's core deliverable) cannot be demoed without
Razorpay credentials. No one has a test account, and `.env.example` only covers
the OpenChargeMap key.

**Deliverables:**
- One Razorpay test account (individual signup is free; test keys don't need KYC for test mode)
- Test keys distributed to the team via `.env` (never committed):
  - `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (test mode)
  - `RAZORPAY_WEBHOOK_SECRET` (for the webhook Edge Function, Member 1)
- Webhook registered to the deployed Edge Function URL (local testing via `ngrok`/`supabase functions invoke`)
- A "Razorpay test card" cheat-sheet for the demo (4111 1111 1111 1111, etc.)

**Suggested owner:** Member 2, with Member 1 on the webhook side.

---

## 4. Team Secret / Environment Management — **P1**

**Gap:** `.env.example` contains only `OPENCHARGEMAP_API_KEY`. The team has no
documented distribution for Supabase keys, service role keys, or storage credentials.
One shared secret is currently in the repo-root `.env.example` with no guidance.

**Deliverables:**
- Extend `.env.example` with a full, commented inventory:
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (marked SERVER-ONLY)
  - `OPENCHARGEMAP_API_KEY`
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- Hard rule documented: **service role key never reaches the browser**; only Edge Functions use it
- Where each team member keeps their local `.env` (already gitignored — verify)

**Suggested owner:** Member 1.

---

## 5. Notification Delivery — **P1**

**Gap:** The `notifications` table and `push_notification()` RPC write rows, but
nothing actually delivers them. The local SMTP server is configured but unused.
The PDF requirements for booking lifecycle emails are unmet.

**Deliverables (pick one minimum, rest is P2):**
- P1: In-app notification bell (frontend polls or Realtime-subscribes to `notifications`) + one transactional email (booking confirmed) via a Supabase Edge Function calling an SMTP relay or Resend/SES
- P2: All lifecycle emails (hold expiring, host approved, payout made), delivery logs, email templates

**Suggested owner:** Member 4 (in-app) + Member 1 (email edge function).

---

## 6. Monitoring & Alerting — **P2**

**Gap:** No observability. A failed webhook or a stuck `held` booking would go
unnoticed until demo day.

**Deliverables:**
- Supabase dashboard log access shared with the team
- Log alerts on: Razorpay webhook failures, RPC exceptions, storage upload errors
- A "pre-demo health check" checklist (DB up, functions deployed, keys valid, one booking round-trip)

**Suggested owner:** Member 1.

---

## 7. Legal & Trust Pages — **P1**

**Gap:** No privacy policy, terms of service, or data-retention statement. The
schema deliberately blocks raw Aadhaar (constraint enforced), but a user-facing
statement is needed for credibility and for the presentation narrative.

**Deliverables:**
- `privacy-policy.html`, `terms.html`, `refund-policy.html` in the frontend (short, honest, product-appropriate)
- One-paragraph data handling statement (what we store, Aadhaar handling, photo storage)

**Suggested owner:** Member 4 (pages) + Member 1 (data statements accuracy).

---

## 8. Performance & Load Sanity — **P2**

**Gap:** Indexes exist, but nothing has been tested with realistic data volume.
The `listing_search` view over PostGIS will behave very differently at 1,000
listings than at 4 seed rows.

**Deliverables:**
- A seed data generator script: 500–1,000 synthetic listings/stations across Delhi NCR
- `EXPLAIN ANALYZE` on the main queries (search, availability, earnings)
- Fix any missing indexes before demo day

**Suggested owner:** Member 1.

---

## 9. Git & Collaboration Hygiene — **P0 (do this today)**

**Gap:** Four members, one repo. The backend work is sitting **uncommitted** on
`feature/backend-db`; the maps work lived on `feature/maps`; no PR convention
has been established. Every week of delay makes the next integration merge worse.

**Deliverables:**
- Commit + push + PR for all current work (backend first — it unblocks everyone)
- Branch convention: `feature/<member>-<topic>`, one PR per topic, 2-person review
- Weekly 30-minute sync with a live demo, not a status chat
- Agree on who can merge to `main`

**Suggested owner:** Team lead / whoever coordinates; Member 1 leads the first PR.

---

## 10. Demo Script & Rehearsal — **P1**

**Gap:** No one has prepared the presentation journey. A live demo with 6
unrehearsed handoffs is where P0 items above actually get paid off.

**Deliverables:**
- Written demo script: 3 personas (driver, host, admin), ~5-minute journey, named narrator per step
- Pre-recorded fallback video (if the live demo fails, play the recording)
- One rehearsal on the real deployed stack the day before

**Suggested owner:** Whole team, Member 1 coordinates the script.

---

## 11. Production / Final Deploy Plan — **P1**

**Gap:** No plan for the final hosted environment the judges/clients will actually
open.

**Deliverables:**
- Hosted Supabase project + custom domain (or a stable subdomain)
- Frontend deployed (Vercel/Netlify/Cloudflare Pages) with production env vars
- Storage CDN/public URLs verified
- Final "wipe demo data → reseed" procedure so the demo starts clean every time

**Suggested owner:** Member 1 (backend) + Member 4 (frontend hosting).

---

## Suggested Ownership Matrix

| # | Gap | Priority | Suggested Owner | Blocking? |
|---|-----|----------|-----------------|-----------|
| 1 | E2E integration testing | P0 | Member 1 (coord) + all | Yes — demo |
| 2 | CI/CD | P1 | Member 1 | No |
| 3 | Razorpay test account | P0 | Member 2 + Member 1 | Yes — demo |
| 4 | Secret/env management | P1 | Member 1 | No |
| 5 | Notification delivery | P1 | Member 4 + Member 1 | No |
| 6 | Monitoring/alerting | P2 | Member 1 | No |
| 7 | Legal pages | P1 | Member 4 | No (credibility) |
| 8 | Performance sanity | P2 | Member 1 | No |
| 9 | Git hygiene | P0 | Whole team | Yes — now |
| 10 | Demo script | P1 | Whole team | No |
| 11 | Final deploy plan | P1 | Member 1 + Member 4 | Yes — submission |

## Immediate Sequence (next 2 weeks)

1. **Day 1–2:** Git hygiene (#9) — commit/push/PR everything that exists
2. **Day 2–4:** Prove the stack: install Supabase CLI, `supabase start`, `db reset`, fix migration issues; stand up the hosted project (#2)
3. **Day 3–7:** Razorpay test account + webhook function (#3); members 2 & 4 start wiring against `docs/backend/API_CONTRACT.md`
4. **Week 2:** E2E test plan (#1) executed on the shared hosted DB; notifications (#5); legal pages (#7)
5. **Before submission:** Performance seed (#8), monitoring (#6), demo rehearsal (#10), final deploy (#11)

---

*This list is not in any member's PDF on purpose — it is the connective tissue.
Review it at the next sync and assign names in the matrix. A gap without an
owner is a gap that doesn't get done.*

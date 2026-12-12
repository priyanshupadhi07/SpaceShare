# SpaceShare

An EV mobility marketplace for P2P parking bay rentals and P2P EV charger rentals.

## Repository Structure

```
SpaceShare/
├── supabase/                    # Backend & Database
│   ├── migrations/              # SQL migrations (numbered)
│   ├── seed.sql                 # Delhi NCR seed data
│   └── config.toml              # Project configuration
├── docs/backend/                # Technical documentation
│   ├── SCHEMA.md               # Database schema reference
│   ├── RLS_SUMMARY.md            # Row-level security policies
│   ├── API_CONTRACT.md           # API endpoint contracts
│   └── DISASTER_RECOVERY.md      # Recovery procedures
├── apps/                        # Edge functions
└── web/                         # Frontend (see separate repo)
```

## Technology Stack

| Layer | Technology |
|-------|------------|
| Database | PostgreSQL 17 + PostGIS |
| Auth | Supabase Auth (OAuth) |
| API | PostgREST |
| Realtime | Supabase Realtime |
| Storage | Supabase Storage |
| Edge Functions | Deno Deploy |

## Quick Start (Backend)

### Prerequisites
- Node.js 18+
- Supabase CLI
- Deno 1.40+

### Setup

```bash
# Install dependencies
npm install -g supabase

# Initialize Supabase project
supabase init

# Start local development
supabase start

# Run seed data
supabase db reset
supabase db restore --seed-path ./supabase/seed.sql
```

### Local Development URLs

| Service | URL |
|---------|-----|
| REST API | http://localhost:54321/rest/v1 |
| GraphQL | http://localhost:54321/graphql/v1 |
| Auth | http://localhost:54321/auth/v1 |
| Studio | http://localhost:54321 |

## Database Conventions

- **Primary Keys:** UUID v4 (`gen_random_uuid()`)
- **Money:** `bigint` paise (never float)
- **Timestamps:** `timestamptz` with timezone
- **Geography:** PostGIS `geography(Point,4326)`
- **Soft Delete:** `deleted_at` column where needed

## Row-Level Security

All tables have RLS enabled. Policies:

- **Public read:** Live listings, EV stations
- **Owner access:** Update/delete own resources
- **Admin bypass:** Service role for cleanup jobs

See `docs/backend/RLS_SUMMARY.md` for full policy reference.

## API Usage

### Authentication Flow

1. User signs in via OAuth (Google, Apple, etc.)
2. JWT returned with role claim
3. Include `Authorization: Bearer <token>` in requests

### Example: Create Listing

```bash
curl -X POST http://localhost:54321/rest/v1/rpc/create_listing \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"My Parking Slot","price_paise_per_hour":20000}'
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Project API URL |
| `SUPABASE_KEY` | Service role key (server-only) |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook signature verification |
| `RAZORPAY_KEY_ID` | Public key |
| `RAZORPAY_KEY_SECRET` | Secret key |

---

## Documentation

- **[Schema Reference](docs/backend/SCHEMA.md)** - Full database schema
- **[API Contract](docs/backend/API_CONTRACT.md)** - Endpoint specifications
- **[Disaster Recovery](docs/backend/DISASTER_RECOVERY.md)** - Backup/restore procedures
- **[RLS Summary](docs/backend/RLS_SUMMARY.md)** - Security policies

---

## Architecture

```
┌─────────────────┐
│     Client      │
│  (Web/Mobile)   │
└────────┬────────┘
         │ JWT
┌────────▼────────┐
│  PostgREST      │
│  (REST API)     │
└────────┬────────┘
         │
┌────────▼────────┐      ┌─────────────┐
│  PostgreSQL     │──────│  Storage    │
│  + PostGIS      │      │  Buckets    │
└────────┬────────┘      └──────┬──────┘
         │                      │
┌────────▼────────┐      ┌──────▼──────┐
│  Realtime       │      │ Edge Funcs  │
│  (WebSocket)    │      │ (Deno)      │
└─────────────────┘      └─────────────┘
```

---

## Development

### Run Tests

```bash
# Unit tests for edge functions
deno test apps/functions/**/test.ts

# Database tests
supabase db test
```

### Deployment

```bash
# Deploy migrations
supabase db push

# Deploy edge function
supabase functions deploy process-payment

# Deploy storage buckets
supabase storage bucket create listing-photos --public
```

---

## License

MIT - See LICENSE file for details.
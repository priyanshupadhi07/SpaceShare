# Member 3 — Maps & Trip Planner Scope

## 1. Data Sources & Limits
- **Open Charge Map (OCM):** Primary development dataset (`https://api.openchargemap.io/v3/poi`). Requires API key (`X-API-Key` header). Attribution required per CC BY 4.0 / third-party provider terms. Used for initial Delhi NCR region seeding and cached in Supabase—never queried per map pan.
- **BEE / EV Yatra & Operator/OCPI Feeds:** Reference directory data only; static listings do not guarantee real-time charger availability.
- **Availability Rule:** Mark charger availability as `unknown` unless an operator or OCPI feed explicitly supplies live status. Always display `source_name` and `last_fetched_at`.

## 2. Database Schema Contract (Align with Member 1)
### `ev_stations`
- `id` (UUID, PK)
- `source_name` (TEXT, e.g., `'openchargemap'`)
- `source_station_id` (TEXT, unique together with `source_name`)
- `name` (TEXT)
- `operator_name` (TEXT)
- `address` (TEXT)
- `latitude` (DOUBLE PRECISION)
- `longitude` (DOUBLE PRECISION)
- `location` (GEOGRAPHY(Point, 4326) with GIST index)
- `source_updated_at` (TIMESTAMPTZ, nullable)
- `last_fetched_at` (TIMESTAMPTZ, NOT NULL)

### `station_connectors`
- `id` (UUID, PK)
- `station_id` (UUID, FK -> `ev_stations.id` ON DELETE CASCADE)
- `connector_type` (TEXT, e.g., `'CCS2'`, `'Type 2'`, `'CHAdeMO'`, `'GB/T'`)
- `current_type` (TEXT, `'AC'` or `'DC'`)
- `power_kw` (NUMERIC)
- `source_status` (TEXT, default `'unknown'`)
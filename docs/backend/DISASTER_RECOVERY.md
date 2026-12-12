# Disaster Recovery Plan

> **Member 1 (Backend & Database Lead)**

## Recovery Point Objective (RPO)

- **Primary Database:** 5 minutes
- **Storage Buckets:** 0 minutes (object storage with versioning)
- **Edge Functions:** 15 minutes ( redeployable from source control )

---

## Recovery Time Objective (RTO)

| Scenario | RTO |
|----------|-----|
| Primary DB unavailable | 5 minutes |
| Full region outage | 30 minutes |
| Storage bucket corruption | 1 hour |
| Code deployment rollback | 10 minutes |

---

## Backup Strategy

### Database Backups
- **Daily Base Backups:** Supabase managed continuous backups
- **Point-in-Time Recovery:** Enabled up to last 7 days
- **Logical Dumps:** `pg_dump` nightly to encrypted S3 bucket
- **Schema-only dump:** `supabase db schema dump` on every migration

### Storage Backups
- `listing-photos` bucket has versioning enabled
- `avatars` bucket has versioning enabled
- Retention: 30 days

### Edge Functions
- Deployed via `supabase functions deploy`
- All versions retained in Supabase cloud
- Local CI/CD pipeline archives to `functions/` directory

---

## Recovery Procedures

### 1. Database Failover

```bash
# Connect to Supabase project settings
# Enable read replica in different region
# Update DNS record to point to replica
```

**Steps:**
1. Alert #ops channel
2. Verify primary connection failure
3. Enable standby regional instance
4. Update `SUPABASE_URL` in `.env.local`
5. Restart all edge functions

### 2. Point-in-Time Recovery

From Supabase dashboard:
1. Go to Settings → Database → Backup
2. Select restore point within last 7 days
3. Confirm restore (creates new database instance)
4. Update DNS to point to new instance

### 3. Storage Bucket Recovery

```bash
# Enable bucket versioning (already done)
# Restore from S3 bucket if needed

# Re-enable public ACLs
supabase storage bucket update listing-photos \
  --public

# Verify bucket exists in config.toml
```

### 4. Application Rollback

```bash
# Roll back migration
supabase db reset  # DANGEROUS - wipes data

# Or roll back specific migration
supabase db migrate down

# Deploy previous function version
supabase functions deploy process-payment \
  --project-ref $PROJECT_REF \
  --branch v1.2.0
```

---

## Data Validation Checklist

After recovery, verify:

1. **Users active:** `select count(*) from profiles;`
2. **Listings present:** `select count(*) from listings where status='live';`
3. **RLS policies working:** Test `anon` role cannot access protected data
4. **Storage buckets accessible:** Test photo download URLs
5. **Functions responding:** Call health-check RPC

---

## Emergency Contacts

| Role | Contact |
|------|---------|
| Primary On-Call | @backend-lead |
| Supabase Support | support@supabase.com |
| Razorpay | support@razorpay.com |
| DNS Provider | @ops-team |

---

## Documentation Updates

Last reviewed: 2024-01-15
Review frequency: Quarterly

**Version History:**
- v1.0 - 2024-01-15 - Initial creation
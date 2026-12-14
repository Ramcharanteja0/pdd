# Production Migration & Launch Runbook (CrowdIQ)

> [!CAUTION]
> Do NOT execute this runbook until ALL Critical/High blockers in [HANDOFF.md](./HANDOFF.md) are resolved (secrets rotated, `backend/.env` purged from git history, and staging two-org isolation verified).

## 1. Pre-Flight & Quiet Hour

1. Schedule a **quiet-hour maintenance window** (lowest traffic) and notify active organizers.
2. Confirm staging passed:
   - `005_backend_only_data_access.sql` x2 + `007_org_audit_and_import.sql` x2
   - `backend/scripts/verify_staging_rls.sql` (0 rows on all 6 checks)
   - `backend/scripts/test_staging_two_org_isolation.py` (all checks `PASS`)
3. Set `PROD_URL` in your terminal using the **Supabase Session Pooler** URI (`postgresql://postgres.<prod_ref>:<password>@...pooler.supabase.com:5432/postgres`). Never log or commit `PROD_URL`.
4. Confirm Docker `postgres:17-alpine` (or local PostgreSQL 17 client tools) is available to match Supabase Postgres 17.x.

## 2. Mandatory Backup (Before Any Write)

Take a full custom-format backup **outside the git repository** and verify non-zero size:

```powershell
$backupDir = Join-Path $env:USERPROFILE "crowdiq-backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$repoDir = (Get-Location).Path
docker run --rm -e PROD_URL="$env:PROD_URL" -v "${backupDir}:/out" -v "${repoDir}:/repo" postgres:17-alpine sh -c 'pg_dump --format=custom "$PROD_URL" -f /out/crowdiq-prod-pre-migration.dump && pg_dump --schema-only --schema=public --no-owner --no-privileges "$PROD_URL" -f /repo/schema.sql'
```

Verify `crowdiq-prod-pre-migration.dump` is non-empty and readable:

```powershell
docker run --rm -v "${backupDir}:/out" postgres:17-alpine pg_restore --list /out/crowdiq-prod-pre-migration.dump | Select-Object -First 20
```

## 3. Apply Migrations (`005` -> `007` -> optional `008`)

Run each migration with `ON_ERROR_STOP=1` (`PROD_URL` last):

```powershell
psql -v ON_ERROR_STOP=1 -f backend/migrations/005_backend_only_data_access.sql $env:PROD_URL
psql -v ON_ERROR_STOP=1 -f backend/migrations/007_org_audit_and_import.sql $env:PROD_URL
```

Optional (required if account export/deletion audit RPC and 24h `attendee_locations` retention purge RPC are enabled in prod):

```powershell
psql -v ON_ERROR_STOP=1 -f backend/migrations/008_account_privacy_and_retention.sql $env:PROD_URL
```

## 4. Backfill Existing Rows (Manual Section-by-Section)

1. Open [005_backfill_ownership_review.sql](./backend/migrations/005_backfill_ownership_review.sql) (commented out by design).
2. Run **Step 1 & Step 2** only for tables that actually exist and have legacy `owner_id`/`created_by` columns in prod; verify `0` identity conflicts.
3. Run **Step 3** (`organizations` + `memberships` creation for existing `auth.users` without a membership).
4. Run **Step 4** (`org_id` backfill) for existing tables (`quotes`, `catalog_items`, `portfolio_events`, `gallery_media`, `social_posts`, `reports`, `checkins`, `event_sessions`, etc.) and inspect null/unowned row counts.

## 5. Validate Constraints

Run `ALTER TABLE ... VALIDATE CONSTRAINT ...` only for tables present in prod (see [005_backfill_ownership_review.sql](./backend/migrations/005_backfill_ownership_review.sql) Step 5 and [007_org_audit_and_import.sql](./backend/migrations/007_org_audit_and_import.sql) lines 339–347).

## 6. Verify RLS, Grants, and FKs

```powershell
psql -v ON_ERROR_STOP=1 -f backend/scripts/verify_staging_rls.sql $env:PROD_URL
```

**Expected:** `0` rows returned for all 6 checks (`table_missing_rls`, `table_missing_deny_all_policy`, client policies, legacy `*_owner_all` policies, `anon`/`authenticated` table grants, unvalidated constraints).

## 7. Deploy Backend & Frontend + Smoke Test

1. Set prod backend env vars per [ENV_CHECKLIST.md](./ENV_CHECKLIST.md), including `APP_ENV=production`, `ENABLE_SIMULATION=false`, explicit `CORS_ORIGINS`, and `VERIFIED_ORG_TABLES` matching only the tables verified in Step 6:
   `organizations,memberships,attendee_locations,automated_actions,catalog_items,checkin_sync,checkins,dispatch_log,event_sessions,events,gallery_media,incidents,portfolio_events,predictions,profiles,quotes,reports,social_posts,staff,vendors,zones,org_audit_events,local_import_batches,local_import_items`
2. Deploy backend (`backend/Dockerfile`) and web (`vercel.json`).
3. Run hosted smoke test:
   ```powershell
   python backend/scripts/smoke_test_hosted.py
   ```
   Expected: `PASS api_health_ok`, `PASS api_fail_closed_401`, `PASS api_cors_locked_to_web`, `PASS web_root_200`.

## 8. Rollback Criteria & Procedure

**Trigger rollback immediately if any occur:**
- `verify_staging_rls.sql` reports any non-zero rows in checks 1–5 (RLS disabled, client policy left open, or client grants present).
- `/api/health` returns `503` (`degraded`) or fails startup validation.
- `smoke_test_hosted.py` or two-org isolation check fails (`200` on unauthenticated `/api/postgrest/*`, cross-org read/write succeeds, or CORS allows unexpected origin).
- Elevated `5xx` rate or failed login/org-membership resolution after deploy.

**Rollback procedure:**
1. Roll back backend and Vercel deployments to the previous known-good release.
2. For DB schema/policy rollback, restore from the pre-migration backup (staging-tested first) or run the emergency lock-down/restore script below in a transaction:

```sql
-- Emergency DB rollback: restore from crowdiq-prod-pre-migration.dump via pg_restore
-- OR temporarily block all API traffic by clearing VERIFIED_ORG_TABLES on backend.
-- Do NOT drop org_audit_events or organizations unless restoring full dump:
begin;
-- 1. If reverting 007 functions/tables (only when no prod audit data needs keeping):
drop function if exists public.remove_org_membership(uuid, uuid, uuid);
drop function if exists public.change_org_membership(uuid, uuid, uuid, text);
drop function if exists public.import_local_records(uuid, uuid, text, jsonb);
-- 2. Full schema/data rollback must use:
--    pg_restore --clean --if-exists --no-owner -d "$PROD_URL" crowdiq-prod-pre-migration.dump
commit;
```

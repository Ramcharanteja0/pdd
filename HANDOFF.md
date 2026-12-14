# HANDOFF: CrowdIQ production-readiness work

Read this and [AGENTS.md](./AGENTS.md) first. Updated 14-12-2026. **App is NOT production-ready until launch blockers below are cleared.**

Stack: React/Vite web (`src/`), Expo mobile (`mobile/`), FastAPI backend (`backend/`), Supabase Postgres + Auth, Socket.IO.

## Hard rules (do not break)

1. Never apply SQL to prod without a verified `pg_dump` backup and a passing staging run first.
2. Never `git push` until secrets are rotated AND `backend/.env` is purged from git history.
3. Never print, log, commit, or paste secrets, keys, tokens, passwords, or connection strings. Report file paths only.
4. Service-role key lives only in backend env. Never in `VITE_*` or `EXPO_PUBLIC_*`.
5. Fail closed. Server decides authorization. Client input (`org_id`, `user_id`, `role`) is a hint only, never trusted.
6. Do not drop DB tables without a separate reviewed migration, backup, and staging run.
7. Do not force-upgrade deps that break Expo compatibility without asking.
8. Do not claim anything works unless it was run and output shown.

## Decisions made

- Auth: Supabase Auth only. Custom auth (`001_users.sql`, `security.py` auth routes, `users` table) is dead.
- Data access: backend-only via `/api/postgrest/{table}`. Clients send Supabase access token + `X-Organization-Id` to FastAPI. Direct client DB access (`supabase.from()`) throws and is disabled; legacy `/api/user-data/{table}` per-user proxy was removed.
- **Isolation model: `org` model ONLY** (`organizations`, `memberships`, `org_id`).
- `/api/postgrest/{table}` query hardening: per-table `select`, filter-column, and empty embed allowlists; rejects `org_id`/`user_id`/`owner_id`/`created_by`, `or`/`and`/`not.*`, embeds, duplicate `select`, and unlisted columns (`400`). `on_conflict` allowlisted per table and scoped with `org_id`.
- Local data: opt-in UI in Web & Mobile Settings calling `/api/import/local`, skipping seeded defaults, idempotent via `stable_id`, keeping local copy until server confirms.
- Features removed by owner: Alerts, Incidents, Staff, Heatmap, Analytics, Predictions, Tracking, EventSetup, Onboarding. Dead client code removed; DB tables kept with deny-all RLS.
- `attendee_locations` retention: 24h TTL (`008_account_privacy_and_retention.sql` + `POST /api/retention/attendee-locations/purge` admin/owner route).

## Done (Phases A–D)

- **Phase A (commit `cb2fb8e`):**
  - Org-only isolation, `/api/postgrest` allowlists, `SecureStore` org ID on mobile, dead incidents/alerts/staff/predictions removal.
  - Local data import UI + tests (`src/lib/localImportCore.js`, `src/lib/localImportService.js`, `mobile/src/services/localImportService.js`, `tests/unit/localImportService.test.mjs`).
  - Account export (`GET /api/account/export`), deletion (`DELETE /api/account` with 409 sole-owner guard & audit RPC), and `attendee_locations` 24h retention purge (`backend/migrations/008_account_privacy_and_retention.sql`).
  - `PRIVACY_POLICY.md`, updated `README.md` / `backend/README.md`, `pip-audit` clean after backend requirement upgrades.
- **Phase B (commit `f2f31d9` — Steps 2–8 verified on `crowdiq-staging`, Step 9 pending):**
  - Read-only PG17 `pg_dump` backup created outside repo (`crowdiq-prod-20261214.dump`, 483,798 bytes) + `schema.sql` (24,823 bytes, gitignored).
  - Fixed `backend/migrations/005_backend_only_data_access.sql` against real `schema.sql` (nested `to_regclass` guards for `organizations`/`memberships`, `NOTICE` when legacy `owner_id` absent on prod tables, added `keep_alive` and `org_audit_events`).
  - Reset `crowdiq-staging` `public` (13 empty tables), loaded `schema.sql`, applied `005` x2 + `007` x2 (`EXIT=0` all 4 runs), tested seed backfill + 36 `VALIDATE CONSTRAINT`s, verified `backend/scripts/verify_staging_rls.sql` returns `0 rows` across all 6 checks.
  - Backend tests pass with staging-confirmed `VERIFIED_ORG_TABLES` (`organizations,memberships,attendee_locations,automated_actions,catalog_items,checkin_sync,checkins,dispatch_log,event_sessions,events,gallery_media,incidents,portfolio_events,predictions,profiles,quotes,reports,social_posts,staff,vendors,zones,org_audit_events,local_import_batches,local_import_items`).
- **Phase C (commit `d230fe1` — deploy prep files only):**
  - [ENV_CHECKLIST.md](./ENV_CHECKLIST.md), [Dockerfile](./backend/Dockerfile), [.dockerignore](./backend/.dockerignore), [vercel.json](./vercel.json), [eas.json](./mobile/eas.json), updated [app.json](./mobile/app.json) (foreground-only location/camera permissions + iOS `infoPlist` + `privacyManifests`), expanded rate limits + Socket.IO CORS lock + `/api/health` 503 degraded check, [smoke_test_hosted.py](./backend/scripts/smoke_test_hosted.py), and [test_deploy_configs.py](./backend/tests/test_deploy_configs.py).
  - Verified: `python -m unittest discover -s backend/tests -t . -v` (`Ran 65 tests in 2.681s — OK`), `npm run lint` (`0`), `npm run build` (`0`).
- **Phase D (docs only):**
  - Created [PROD_RUNBOOK.md](./PROD_RUNBOOK.md) and updated `HANDOFF.md`.

## Remaining launch blockers (by severity)

### CRITICAL
1. **Secrets in git history & unrotated keys:** `backend/.env` was previously tracked in git history, and an Apify key was pasted in chat. Rotate ALL secrets (Apify token, Supabase `service_role` key, JWT secret, prod/staging DB passwords) and purge `backend/.env` from git history (`git filter-repo --path backend/.env --invert-paths`) before any `git push`.
2. **Production DB not migrated:** `005`, `007`, `008`, manual backfill, `VALIDATE CONSTRAINT`s, and `verify_staging_rls.sql` have NOT been run on production (staging only so far).
3. **Repository not pushed / services not deployed:** Local commits (`cb2fb8e`, `f2f31d9`, `d230fe1`, Phase D) are local-only; backend, web, and mobile are not deployed to hosted URLs yet.

### HIGH
4. **Staging Step 9 (`test_staging_two_org_isolation.py`) unverified:** Requires a running staging backend (`STAGING_API_URL`) pointed at `crowdiq-staging` plus two staging users/orgs (`ORG_A_ID`, `ORG_A_BEARER_TOKEN`, `ORG_B_ID`, `ORG_B_BEARER_TOKEN`).
5. **Migration `008_account_privacy_and_retention.sql` not yet applied to staging:** `005` and `007` are verified x2 on staging; `008` (`record_org_audit_event` and `purge_expired_attendee_locations`) is unit-tested in Python but needs staging SQL apply before enabling account-delete/retention in prod.
6. **Upsert `unique (id, org_id)` / `(device_id, org_id)` DB constraints & `attendee_locations` cleanup schedule:** Verify DB unique constraints match `_ALLOWED_UPSERT_CONFLICT_COLUMNS` (`attendee_locations`, `quotes`, `checkins`, etc.) on staging/prod and enable `pg_cron` or scheduled `POST /api/retention/attendee-locations/purge`.

### MEDIUM
7. **Hosted smoke test not yet run:** `backend/scripts/smoke_test_hosted.py` passes with mocked transport; must run against real hosted `SMOKE_API_URL` and `SMOKE_WEB_URL` after deploy.
8. **Dev/tooling `npm audit` advisories:** 3 high in web dev-only deps (`mocha`/`exceljs`) and 3 high in mobile Expo CLI/bundler (`postcss`/`image-size`/`tar`) — not reachable in runtime bundles, left un-forced to preserve Expo 54 compatibility.
9. **Tracked `.opencode/` & old `artifacts/`:** Owner kept them locally; remove or exclude before making repository public.

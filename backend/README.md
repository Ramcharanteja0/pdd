-# CrowdIQ Python Backend

A complete, standalone backend for CrowdIQ built with **FastAPI + python-socketio**.
It replaces the demo-only Express server (`server/index.js`) and provides persistent
API routes, Supabase Auth token verification, input validation, and centralized errors.

Data persists to the **same Supabase Postgres** project the frontend already uses, so
there is no separate database to manage.

## Features

- REST API on port `4000` (FastAPI + Pydantic validation)
- Real-time Socket.IO stream (protocol-compatible with the frontend's `socket.io-client` v4)
- **Authentication** — verifies Supabase Auth access tokens on protected requests
- **Persistence** via Supabase PostgREST (incidents, alerts, staff, zones, predictions,
  automated actions, attendee GPS, gate scans, events, dispatch log, users)
- All previously-missing routes: attendee GPS, gate scans, staff, zone density updates,
  live predictions, automated actions, events, crowd timeline, H3 grid, rolling prediction
- Global error handling + CORS
- Live crowd simulation (emits `crowd_update` / `new_alert` every 4s)
- Production startup validation and no simulated telemetry in production
- Health response identifies demo vs Supabase data mode

## Project layout

```
backend/
  app/
    main.py        # FastAPI app + Socket.IO mount + error middleware
    config.py      # environment settings
    db.py          # Supabase REST (PostgREST) client
    security.py    # JWT + password hashing
    schemas.py     # Pydantic request models (validation)
    deps.py        # current-user dependency
    realtime.py    # Socket.IO events + simulation
    routers.py     # all REST endpoints
  migrations/001_users.sql   # legacy users table; custom-auth endpoints are retired
  migrations/002_event_tasks.sql
  migrations/003_event_operations.sql
  migrations/006_shared_operations.sql
  migrations/005_backend_only_data_access.sql
  run.py           # dev entry point
  requirements.txt
  .env.example
```

## Setup

1. **Create the Python environment and install deps**

   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\activate          # Windows
   pip install -r requirements.txt
   ```

2. **Configure environment**

   ```bash
   copy .env.example .env
   # edit .env:
   #   - SUPABASE_URL
   #   - SUPABASE_ANON_KEY for Supabase project configuration
   #   - optionally SUPABASE_JWT_SECRET for legacy HS256 access tokens
   #   - SUPABASE_SERVICE_ROLE_KEY for backend-only database access
   #   - leave VERIFIED_ORG_TABLES empty until staging schema review is complete
   #   - optionally set APIFY_TOKEN in backend/.env to enable Instagram scraping
   #   - keep APP_ENV=development and ENABLE_SIMULATION=true only for local demos
   ```

   The web client reads the root `.env` file; copy the root `.env.example` to
   `.env` and provide the project's Supabase URL and publishable key. The Expo
   client reads `mobile/.env`; copy `mobile/.env.example` there and provide the
   same public Supabase settings plus a backend URL reachable by the device.
   Publishable Supabase keys may be present in clients; service-role/secret
   keys and `APIFY_TOKEN` must only be configured on the backend.

   Social Buzz works without `APIFY_TOKEN` using Bluesky, Mastodon, and Google
   News RSS. Instagram is reported as unavailable until a valid token is
   configured; failed live requests are not replaced with sample posts.

   For mobile, set `EXPO_PUBLIC_BACKEND_URL` to the backend address reachable
   from the device. Use the host machine's LAN address for a physical phone;
   `localhost` only works when the backend runs on the same device or browser.

   For production, set `APP_ENV=production`, configure `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, set
   `CORS_ORIGINS` to the exact trusted web origins, and leave
   `ENABLE_SIMULATION=false`. The server refuses to start production with
   wildcard CORS, missing Supabase configuration, or simulated crowd telemetry.
   Asymmetric access tokens are verified locally with cached Supabase JWKS.
   Set `SUPABASE_JWT_ISSUER` or `SUPABASE_JWT_AUDIENCE` only when the project
   uses non-default claims; `SUPABASE_JWT_SECRET` is for legacy HS256 signing.

   Production release checklist:
   - Configure every web/mobile/backend environment variable in the deployment
     platform; do not rely on localhost defaults or commit `.env` files.
   - Deploy the backend behind HTTPS and route the web `/api` and Socket.IO
     traffic to it, or set `VITE_BACKEND_URL` to its HTTPS URL. Set
     `EXPO_PUBLIC_BACKEND_URL` to the same publicly reachable HTTPS backend
     before producing a mobile release build.
   - Run and verify all required Supabase migrations and row-level security
     policies in the target project before inviting users.
   - Rotate any API key that has been pasted into chat, logs, or source control.
   - Verify email confirmation, password reset redirect URLs, real-user access,
     and each read/write workflow on deployed web and physical mobile devices.
   - Verify live sources and AI integrations independently; a successful client
     build is not proof that external providers or production credentials work.

3. **Review database migration 005 (not applied)**

   `migrations/005_backend_only_data_access.sql` is review-only SQL. It has not
   been run against Supabase. It is wrapped in a transaction, and its statements
   do the following:

   1. Check that Supabase Auth and its expected database roles exist.
   2. Check any pre-existing `organizations` and `memberships` columns, keys,
      and required fields; reject incompatible shapes.
   3. Check source ownership fields and UUID types before changing anything.
   4. Report missing referenced tables. It aborts if it finds an unreviewed
      public base table, instead of silently leaving that table outside the
      migration's inventory.
   5. Create `organizations` and `memberships` if absent, add membership
      references/checks if missing, and create `checkin_sync` if absent.
   6. Add the new-signup trigger that creates a personal organization and owner
      membership. It does not create memberships for existing users.
   7. Add nullable `user_id` and `org_id` columns to known business tables and
      add `NOT VALID` references. Old ownership columns remain untouched.
   8. Add organization indexes.
   9. Drop these named legacy policies when present:
      `users_all` (legacy policy; current `001_users.sql` already drops it),
      `event_tasks_select_visible`, `event_tasks_insert_creator`,
      `event_tasks_update_visible`, `event_tasks_delete_creator`,
      `quotes_owner_all`, `catalog_items_owner_all`,
      `portfolio_events_owner_all`, `gallery_media_owner_all`,
      `social_posts_owner_all`, `reports_owner_all`, `checkins_owner_all`,
      and `event_sessions_owner_all`.
   10. Drop any other public-table policies applicable to `anon`,
       `authenticated`, or `PUBLIC`, logging each policy name; enable RLS and
       install a restrictive false policy on every public base table; revoke
       client grants; and grant backend access to `service_role`. It also
       removes direct client grants on public views/materialized views.
   11. Revoke client execution of the signup trigger function, revoke default
       client table privileges for the migration role, then commit.

   Ownership mapping: `owner_id -> user_id` for `incidents`, `alerts`, `staff`,
   `dispatch_log`, `zones`, `predictions`, `automated_actions`,
   `attendee_locations`, `events`, `sponsor_booths`, and `event_pulse`;
   `created_by -> user_id` for `event_tasks`; existing `user_id` is retained
   for `quotes`, `catalog_items`, `portfolio_events`, `gallery_media`,
   `social_posts`, `reports`, `checkins`, `event_sessions`, and `checkin_sync`.
   `profiles`, `vendors`, and `gate_scans` have no confirmed legacy owner field,
   so their new owner/org fields remain null. The retired custom-auth `users`
   table is excluded from business-data ownership migration and denied client
   access.

   The separate
   [`005_backfill_ownership_review.sql`](./migrations/005_backfill_ownership_review.sql)
   is entirely inside a SQL block comment and does nothing if executed as-is.
   After independent review, it copies only missing canonical user IDs,
   reports conflicting owner identities, assigns `org_id` only where there is
   exactly one membership, reports null counts, and lists deferred FK
   validation statements. It never drops legacy columns or assigns ownerless
   rows.

   [`005_backend_only_data_access_rollback.sql`](./migrations/005_backend_only_data_access_rollback.sql)
   is a conservative rollback draft. It removes the deny policies and restores
   the documented `002`/`003` policies, but intentionally leaves grants revoked,
   RLS enabled, columns/indexes/FKs, organization data, and the signup migration
   data intact. It cannot reconstruct unknown live grants or policies; restore
   those from a verified pre-migration backup instead.

   No live database schema was inspected. The following code-referenced tables
   are not defined by migrations `001`–`004` and remain unconfirmed in Supabase:
   `incidents`, `alerts`, `staff`, `dispatch_log`, `zones`, `vendors`,
   `predictions`, `automated_actions`, `attendee_locations`, `gate_scans`,
   `events`, `sponsor_booths`, `event_pulse`, and `profiles`. Even tables
   defined in repository migrations are not proof of their current live shape.
   Do not apply this draft until the staging preflight and a live schema review
   agree.

4. **Run**

   ```bash
   python run.py
   # Backend on http://localhost:4000  (REST + Socket.IO)
   ```

## Endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET  | `/api/health` | – | health check |
| POST | `/api/auth/register`, `/api/auth/login` | – | deprecated; use Supabase Auth |
| GET | `/api/auth/me` | Supabase Auth | current user |
| Business-data routes | Supabase Auth + organization | temporarily unavailable | fail closed until each table is verified and its route group is migrated |
| GET | `/api/social-buzz/status` | – | source availability |
| GET | `/api/social-buzz/instagram` | Supabase Auth | Instagram posts (requires `APIFY_TOKEN`) |
| POST | `/api/social-buzz/scrape` | Supabase Auth | fetch public posts for selected sources |
| POST | `/api/social-buzz/analyze` | Supabase Auth | analyze supplied posts |

## Socket.IO events

Same names as the frontend expects (`src/hooks/useSocket.js`):

- Server → client: `crowd_update`, `new_alert`, `alert_resolved`, `new_incident`,
  `incident_resolved`, `staff_dispatch`, `staff_report_broadcast`
- Client → server: `staff_report`, `staff_dispatch`

## Data access and notes

- Web and mobile retain Supabase Auth for sign-in. Their database REST requests
  are routed through the backend proxy; only the backend receives the
  service-role key. Direct client Realtime database subscriptions are disabled.
- Protected routes verify JWT signatures, expiration, audience, issuer, and
  subject locally. Asymmetric keys are fetched from the Supabase JWKS endpoint
  and cached; HS256 requires the optional backend-only `SUPABASE_JWT_SECRET`.
  The proxy uses a table allowlist and prevents client-supplied ownership
  filters or values.
- Organization-scoped operations tables use `/api/postgrest/{table}` through the
  authenticated FastAPI proxy. Direct client database access and legacy
  per-user `/api/user-data/{table}` proxy routes are removed in favor of the
  organization isolation model (`organizations`, `memberships`, `org_id`).
- `VERIFIED_ORG_TABLES` defaults to empty. Add a table only after its staging
  schema and `org_id`/ownership columns have been verified. Database operations
  fail closed unless the table is listed and the request has a membership
  resolved from `memberships`; the role is read from that row, not token claims.
- Socket.IO connections are currently rejected until org-room membership and
  per-event role authorization are implemented. This intentionally disables
  the legacy unauthenticated development handlers as well as production sockets.
- Production and staging requests fail closed if Supabase is unavailable.
  The in-memory demo store is disabled in those environments.
- Existing rows without a verified owner or organization remain unassigned;
  migration 005 does not auto-assign them. Legacy ownership columns remain
  until a separately reviewed backfill has been verified.
- Device-local business data remains local unless a feature explicitly syncs
  it. The optional one-time import flow for user-created local records has not
  yet been implemented; seeded/demo records must not be imported.
- Social Buzz integrations and other external services still require their
  own valid backend credentials. A successful app build does not verify those
  live integrations.
# CrowdIQ / Evenbuzz — Event Operations Platform

Full-stack event operations platform spanning a React 19 + Vite web app, an Expo React Native mobile app, a Python FastAPI + Socket.IO API server, and Supabase (Postgres + Auth).

> **Status:** Pre-production hardening in progress. See [`HANDOFF.md`](./HANDOFF.md) for deployment blockers and staging steps.

## Architecture

- **Web (`src/`):** React 19 + Vite SPA (Dashboard, Quotations, Check-in Desk, Attendee Check-in, Social Buzz, Media Gallery, Report Builder, Comparison Portfolio, Task Board, Settings, AI Copilot).
- **Mobile (`mobile/`):** Expo (`expo ~54`, React Native `0.81`) app sharing the same Supabase Auth identity and FastAPI backend APIs (`expo-secure-store` for auth tokens and `X-Organization-Id`).
- **Backend (`backend/app/`):** FastAPI + Socket.IO (`uvicorn app.main:socketio_app`):
  - **Authentication:** Supabase Auth only. FastAPI verifies JWTs locally via JWKS (or HS256 secret) without per-request auth round-trips.
  - **Organization Isolation (`org` model):** Every business table uses `org_id` and `memberships` (`owner`, `admin`, `staff`). Direct client Supabase DB queries (`supabase.from()`) and legacy `/api/user-data/*` routes are disabled/removed. Clients call `/api/postgrest/{table}` with Bearer JWT + `X-Organization-Id`, protected by table allowlists (`VERIFIED_ORG_TABLES`), per-table `select`/filter allowlists, and rejected embeds/logical filters.
  - **Realtime (`backend/app/realtime.py`):** Socket.IO handshake validates JWT and `memberships` (`org_id`); events re-check membership role on each emit and broadcast strictly inside `org:{org_id}` rooms.
  - **Privacy & Retention:** Account data export (`GET /api/account/export`), org-safe account deletion (`DELETE /api/account`), opt-in non-seeded local record import (`POST /api/import/local`), and 24-hour `attendee_locations` GPS telemetry purge (`POST /api/retention/attendee-locations/purge`) logged to append-only `org_audit_events`.
  - **External Integrations:** Social Buzz aggregates Mastodon, Bluesky, Google News RSS, and Apify Instagram endpoints; local AI copilot integrates with Ollama (`OLLAMA_URL`).
- **Database (`backend/migrations/`):** PostgreSQL on Supabase with RLS deny-all (`deny_anon_authenticated_all`) for client roles (`anon`, `authenticated`); backend accesses Postgres strictly via `service_role` in server env only.

## Local Development

### 1. Backend (FastAPI)

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:socketio_app --host 0.0.0.0 --port 4000
```

Configure `backend/.env` from `backend/.env.example` (never commit `.env`). Keep `VERIFIED_ORG_TABLES` empty until target DB migrations are applied and verified.

### 2. Web (`src/`)

```powershell
npm install
npm run dev
```

### 3. Mobile (`mobile/`)

```powershell
npm --prefix mobile install
npm --prefix mobile start
```

## Verification Commands

- **Backend unit tests:** `python -m unittest discover -s backend/tests -t . -v`
- **Web lint & build:** `npm run lint` and `npm run build`
- **Mobile lint:** `npm --prefix mobile run lint`
- **Local import unit tests:** `node --test tests/unit/localImportService.test.mjs`

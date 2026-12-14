# Environment Variable Checklist (Names Only)

Never commit `.env`, `backend/.env`, or secret values. Configure each service in its hosting provider dashboard.

## 1. Backend (`backend/` — FastAPI + Socket.IO)

| Variable | Required in Staging/Prod | Secret | Purpose |
| --- | --- | --- | --- |
| `APP_ENV` | Yes (`staging` or `production`) | No | Enables strict startup guards and disables demo fallbacks |
| `PORT` | Platform-set (default `4000`) | No | HTTP / Socket.IO listen port |
| `SUPABASE_URL` | Yes | No | Supabase project base URL |
| `SUPABASE_ANON_KEY` | Yes | No | Supabase public anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | **Yes** | Server-only Supabase key (never expose to web/mobile) |
| `SUPABASE_JWT_SECRET` | Optional if JWKS reachable | **Yes** | Legacy HS256 JWT verification secret (if used) |
| `SUPABASE_JWT_ISSUER` | Optional | No | Overrides default `<SUPABASE_URL>/auth/v1` |
| `SUPABASE_JWT_AUDIENCE` | Optional (default `authenticated`) | No | Expected JWT `aud` claim |
| `VERIFIED_ORG_TABLES` | Yes | No | Comma-separated tables verified in DB (`organizations,memberships,...`) |
| `CORS_ORIGINS` | Yes (no `*`) | No | Explicit comma-separated frontend origins |
| `ENABLE_SIMULATION` | Must be `false` | No | Disables synthetic crowd simulation loop |
| `OLLAMA_URL` | Optional | No | Hosted/local Ollama endpoint for AI assistant |
| `OLLAMA_MODEL` | Optional | No | Model name for AI assistant |
| `SCRAPFLY_API_KEY` | Optional | **Yes** | Social Buzz scraping key (optional feature) |

## 2. Web (`src/` — Vite / Vercel)

| Variable | Required in Staging/Prod | Secret | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | No | Supabase project base URL |
| `VITE_SUPABASE_KEY` | Yes | No | Supabase public anon/publishable key (never `service_role`) |
| `VITE_BACKEND_URL` | Yes | No | Hosted FastAPI + Socket.IO base URL |
| `VITE_PASSWORD_RESET_REDIRECT_URL` | Recommended | No | Explicit password-reset redirect URL on hosted web domain |

## 3. Mobile (`mobile/` — Expo / EAS)

| Variable | Required in Staging/Prod | Secret | Purpose |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | No | Supabase project base URL |
| `EXPO_PUBLIC_SUPABASE_KEY` | Yes | No | Supabase public anon/publishable key (never `service_role`) |
| `EXPO_PUBLIC_BACKEND_URL` | Yes | No | Hosted FastAPI + Socket.IO base URL |

## 4. Verification / Smoke Scripts (CI or Local Terminal)

| Variable | Required | Secret | Purpose |
| --- | --- | --- | --- |
| `SMOKE_API_URL` | Yes for smoke script | No | Hosted backend URL |
| `SMOKE_WEB_URL` | Yes for smoke script | No | Hosted web URL |
| `SMOKE_BEARER_TOKEN` | Optional | **Yes** | Staging/test user JWT for authenticated `/api/auth/me` probe |
| `SMOKE_ORG_ID` | Optional | No | Org UUID paired with `SMOKE_BEARER_TOKEN` |

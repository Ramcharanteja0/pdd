# CrowdIQ / Evenbuzz Privacy Policy (Draft)

**Effective Date:** Draft — Pre-Production Review (14-12-2026)

This Privacy Policy describes how CrowdIQ / Evenbuzz ("we", "our") collects, uses, stores, and deletes information across our React web application, Expo mobile application, and FastAPI backend.

## 1. Data We Collect

- **Account & Authentication Data:** Email address, user ID, and optional organizer profile metadata (name, role, phone, organization name) managed via Supabase Auth.
- **Organization & Operational Data:** Quotations, catalog items, attendee check-in records, event schedules, event tasks, media gallery items, portfolio case studies, saved reports, and audit logs (`org_audit_events`) scoped to an organization (`org_id`).
- **Location Telemetry (`attendee_locations`):** During opt-in mobile or QR check-in GPS sessions, the app records latitude, longitude, accuracy, zone assignment, timestamp, and a **SHA-256 hashed anonymous device token** (`device_id`). Raw hardware identifiers are not sent to the database.
- **Public Social Feed Metadata:** Hashtag searches fetched from configured public sources (Bluesky, Mastodon, Google News RSS, Apify Instagram public endpoints). Only organizer-selected queries and public post text/engagement fields are processed.
- **Local AI Inference:** Copilot drafting and summarization requests are routed to a configured local Ollama instance when enabled.

## 2. How Data Is Stored & Protected

- **Backend-Only Database Access:** Clients authenticate with Supabase Auth JWTs and communicate exclusively with the FastAPI backend (`/api/postgrest/{table}`), never directly with Postgres.
- **Row-Level Isolation:** Direct Postgres access from `anon` and `authenticated` roles is denied by Row Level Security (`deny_anon_authenticated_all`). The FastAPI API enforces membership and organization (`org_id`) scoping, column allowlists, and strict query filter validation on every request.
- **Mobile Credential & Org Storage:** Authentication tokens and the active organization identifier (`X-Organization-Id`) are stored in encrypted native storage (`expo-secure-store`) on iOS and Android.

## 3. Data Retention (`attendee_locations` Policy)

- **Active Window:** Live crowd density reads only pings from the last 10 minutes (`ACTIVE_WINDOW_MS`); daily timelines aggregate same-day records.
- **24-Hour TTL:** `attendee_locations` rows older than **24 hours** (`coalesce(updated_at, created_at) < now() - interval '24 hours'`) are purged via `public.purge_expired_attendee_locations(interval '24 hours')` and the admin/owner cleanup endpoint (`POST /api/retention/attendee-locations/purge`).
- **Immediate Opt-Out:** Attendees stopping check-in tracking trigger an immediate `DELETE` for their anonymous `device_id` token.

## 4. User Rights: Export & Deletion

- **Data Export (`GET /api/account/export`):** Authenticated users can export their memberships and verified organization-scoped records in JSON format. Each export is recorded in `org_audit_events`.
- **Account Deletion (`DELETE /api/account`):** Authenticated users can permanently delete their Supabase Auth account. To protect shared workspace integrity, sole organization `owner`s of multi-member organizations must transfer ownership or remove other members first. Account deletions are recorded in `org_audit_events` (`actor_user_id` set to `NULL` upon user removal).

## 5. Contact & Updates

Replace this placeholder with the legal entity name, support email address, data protection contact, and jurisdiction disclosures before public launch or App Store / Play Store submission.

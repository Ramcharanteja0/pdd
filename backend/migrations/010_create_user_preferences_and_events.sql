-- Create public.user_preferences and public.user_events for Settings & Event Defaults
-- with org-scoped, backend-only access (RLS enabled + deny-all policy).

begin;

create table if not exists public.user_preferences (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  preference_key text not null,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_preferences_id_user_org_key unique (id, user_id, org_id)
);

create index if not exists user_preferences_org_user_key_idx
  on public.user_preferences (org_id, user_id, preference_key);

create table if not exists public.user_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  venue text,
  city text,
  event_date text,
  total_capacity integer not null default 0,
  latitude double precision,
  longitude double precision,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_events_id_org_key unique (id, org_id)
);

create index if not exists user_events_org_idx
  on public.user_events (org_id, updated_at desc);

alter table public.user_preferences enable row level security;
revoke all on table public.user_preferences from anon, authenticated;
grant all on table public.user_preferences to service_role;
drop policy if exists deny_anon_authenticated_all on public.user_preferences;
create policy deny_anon_authenticated_all
  on public.user_preferences
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

alter table public.user_events enable row level security;
revoke all on table public.user_events from anon, authenticated;
grant all on table public.user_events to service_role;
drop policy if exists deny_anon_authenticated_all on public.user_events;
create policy deny_anon_authenticated_all
  on public.user_events
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

commit;

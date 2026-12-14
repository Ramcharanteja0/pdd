-- Legacy CrowdIQ custom-auth users table, retained for existing installations.
# Run this once in Supabase Dashboard -> SQL Editor -> New Query.
#
# NOTE: The frontend authenticates through Supabase Auth (auth.users).
# This table is separate and used only by the standalone Python API.

create table if not exists public.users (
  id            uuid primary key default gen_random_uuid(),
  name          text,
  email         text unique not null,
  password_hash text not null,
  org           text,
  role          text default 'Event Organizer',
  created_at    timestamptz default now()
);

alter table public.users enable row level security;

-- Custom backend password authentication is retired in favor of Supabase Auth.
-- Keep this legacy table inaccessible to client roles; service_role bypasses RLS.
drop policy if exists "users_all" on public.users;
alter table public.users enable row level security;
revoke all on public.users from anon, authenticated;
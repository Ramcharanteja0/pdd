-- Create public.event_tasks for the shared Task Board with org-scoped,
-- backend-only access (RLS enabled + deny-all policy for anon/authenticated).

begin;

create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  event_id text not null default 'current',
  title text not null,
  details text,
  assignee_email text,
  due_at timestamptz,
  priority text not null default 'medium',
  status text not null default 'todo',
  handoff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists event_tasks_org_event_created_idx
  on public.event_tasks (org_id, event_id, created_at desc);

create index if not exists event_tasks_user_idx
  on public.event_tasks (user_id);

alter table public.event_tasks enable row level security;
revoke all on table public.event_tasks from anon, authenticated;
grant all on table public.event_tasks to service_role;

drop policy if exists deny_anon_authenticated_all on public.event_tasks;
create policy deny_anon_authenticated_all
  on public.event_tasks
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

commit;

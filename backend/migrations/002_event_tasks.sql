-- Shared organizer task board. Assignees can access tasks addressed to their
-- authenticated account email; creators retain access to tasks they create.

create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  event_id text not null default 'current',
  title text not null check (char_length(trim(title)) between 1 and 160),
  details text not null default '',
  assignee_email text,
  due_at timestamptz,
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high')),
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'blocked', 'done')),
  handoff_note text not null default '',
  created_by uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists event_tasks_creator_event_idx
  on public.event_tasks (created_by, event_id, created_at desc);
create index if not exists event_tasks_assignee_email_idx
  on public.event_tasks (lower(assignee_email), event_id)
  where assignee_email is not null;

revoke all on public.event_tasks from anon, authenticated;
grant select, insert, update, delete on public.event_tasks to authenticated;

alter table public.event_tasks enable row level security;

drop policy if exists "event_tasks_select_visible" on public.event_tasks;
create policy "event_tasks_select_visible"
  on public.event_tasks for select to authenticated
  using (
    created_by = (select auth.uid())
    or (
      assignee_email is not null
      and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "event_tasks_insert_creator" on public.event_tasks;
create policy "event_tasks_insert_creator"
  on public.event_tasks for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "event_tasks_update_visible" on public.event_tasks;
create policy "event_tasks_update_visible"
  on public.event_tasks for update to authenticated
  using (
    created_by = (select auth.uid())
    or (
      assignee_email is not null
      and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
    )
  )
  with check (
    created_by = (select auth.uid())
    or (
      assignee_email is not null
      and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
    )
  );

drop policy if exists "event_tasks_delete_creator" on public.event_tasks;
create policy "event_tasks_delete_creator"
  on public.event_tasks for delete to authenticated
  using (created_by = (select auth.uid()));

create or replace function public.enforce_event_task_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.created_by is distinct from old.created_by
    or new.event_id is distinct from old.event_id then
    raise exception 'Task creator and event cannot be changed';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists event_tasks_enforce_identity on public.event_tasks;
create trigger event_tasks_enforce_identity
  before update on public.event_tasks
  for each row execute function public.enforce_event_task_identity();

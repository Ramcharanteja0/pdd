-- REVIEW ONLY. This is a conservative access rollback, not a destructive schema
-- rollback. It leaves organization/member data, ownership columns, indexes, and
-- NOT VALID FKs in place so rollback cannot erase data written after migration.
-- Unknown pre-migration grants/policies must be restored from a database backup.

begin;

-- Remove the restrictive deny policies installed by migration 005.
do $$
declare
  table_record record;
begin
  for table_record in
    select c.relname
    from pg_class as c
    join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'drop policy if exists deny_anon_authenticated_all on public.%I',
      table_record.relname
    );
  end loop;
end
$$;

-- Stop creating new personal organizations if the migration is rolled back.
drop trigger if exists create_personal_organization_after_signup on auth.users;
drop function if exists public.create_personal_organization_for_auth_user();

-- Restore the four documented event-task policies from migration 002.
do $$
begin
  if to_regclass('public.event_tasks') is not null then
    drop policy if exists event_tasks_select_visible on public.event_tasks;
    create policy event_tasks_select_visible
      on public.event_tasks for select to authenticated
      using (
        created_by = (select auth.uid())
        or (
          assignee_email is not null
          and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
        )
      );

    drop policy if exists event_tasks_insert_creator on public.event_tasks;
    create policy event_tasks_insert_creator
      on public.event_tasks for insert to authenticated
      with check (created_by = (select auth.uid()));

    drop policy if exists event_tasks_update_visible on public.event_tasks;
    create policy event_tasks_update_visible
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

    drop policy if exists event_tasks_delete_creator on public.event_tasks;
    create policy event_tasks_delete_creator
      on public.event_tasks for delete to authenticated
      using (created_by = (select auth.uid()));
  end if;
end
$$;

-- Restore the eight documented owner policies from migration 003.
do $$
declare
  table_name text;
  event_operation_tables text[] := array[
    'quotes', 'catalog_items', 'portfolio_events', 'gallery_media',
    'social_posts', 'reports', 'checkins', 'event_sessions'
  ];
begin
  foreach table_name in array event_operation_tables loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('drop policy if exists %I on public.%I',
        table_name || '_owner_all', table_name);
      execute format(
        'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
        table_name || '_owner_all', table_name
      );
    end if;
  end loop;
end
$$;

-- Keep RLS enabled and grants revoked: migrations 001-003 did so for their
-- tables, and unknown grants cannot be safely reconstructed here.
commit;

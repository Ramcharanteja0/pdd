-- REVIEW ONLY. This file has not been applied to Supabase.
-- It is additive: legacy owner_id, created_by, and user_id columns are retained.
-- Legacy data backfill is in 005_backfill_ownership_review.sql and is commented out.

-- A transaction makes the schema and policy changes atomic on PostgreSQL.
begin;

-- Preflight: require Supabase Auth and reject existing org columns with shapes
-- this migration cannot safely use. Missing optional business tables are listed
-- as NOTICEs and are skipped by the guarded operations below.
do $$
declare
  column_check record;
  actual_type text;
  missing_tables text[];
  missing_table text;
begin
  if to_regclass('auth.users') is null then
    raise exception 'Required Supabase Auth table auth.users was not found';
  end if;
  if to_regrole('anon') is null or to_regrole('authenticated') is null
    or to_regrole('service_role') is null then
    raise exception 'Required Supabase roles anon, authenticated, and service_role were not found';
  end if;

  if to_regclass('public.organizations') is not null and (
    not exists (
      select 1 from information_schema.columns as c
      where c.table_schema = 'public' and c.table_name = 'organizations'
        and c.column_name = 'id' and c.data_type = 'uuid'
        and c.column_default is not null and c.is_nullable = 'NO'
    )
    or not exists (
      select 1 from information_schema.columns as c
      where c.table_schema = 'public' and c.table_name = 'organizations'
        and c.column_name = 'name' and c.data_type = 'text'
        and c.is_nullable = 'NO'
    )
  ) then
    raise exception 'Existing public.organizations has an incompatible id or name column';
  end if;

  if to_regclass('public.organizations') is not null then
    if not exists (
      select 1
      from pg_constraint as c
      where c.conrelid = to_regclass('public.organizations')
        and c.contype in ('p', 'u')
        and c.conkey = array[(
          select a.attnum
          from pg_attribute as a
          where a.attrelid = to_regclass('public.organizations')
            and a.attname = 'id'
            and not a.attisdropped
        )]::smallint[]
    ) then
      raise exception 'Existing public.organizations.id must have a primary or unique constraint';
    end if;
  end if;

  if to_regclass('public.organizations') is not null and exists (
    select 1
    from information_schema.columns as c
    where c.table_schema = 'public'
      and c.table_name = 'organizations'
      and c.is_nullable = 'NO'
      and c.column_name not in ('id', 'name')
      and c.column_default is null
  ) then
    raise exception 'Existing public.organizations has an extra required column the signup trigger cannot populate';
  end if;

  if to_regclass('public.memberships') is not null and (
    not exists (
      select 1 from information_schema.columns as c
      where c.table_schema = 'public' and c.table_name = 'memberships'
        and c.column_name = 'user_id' and c.data_type = 'uuid'
        and c.is_nullable = 'NO'
    )
    or not exists (
      select 1 from information_schema.columns as c
      where c.table_schema = 'public' and c.table_name = 'memberships'
        and c.column_name = 'org_id' and c.data_type = 'uuid'
        and c.is_nullable = 'NO'
    )
    or not exists (
      select 1 from information_schema.columns as c
      where c.table_schema = 'public' and c.table_name = 'memberships'
        and c.column_name = 'role' and c.data_type = 'text'
        and c.is_nullable = 'NO'
    )
  ) then
    raise exception 'Existing public.memberships has incompatible user_id, org_id, or role columns';
  end if;

  if to_regclass('public.memberships') is not null then
    if not exists (
      select 1
      from pg_constraint as c
      where c.conrelid = to_regclass('public.memberships')
        and c.contype in ('p', 'u')
        and c.conkey = array[
          (select a.attnum from pg_attribute as a
           where a.attrelid = to_regclass('public.memberships')
             and a.attname = 'user_id' and not a.attisdropped),
          (select a.attnum from pg_attribute as a
           where a.attrelid = to_regclass('public.memberships')
             and a.attname = 'org_id' and not a.attisdropped)
        ]::smallint[]
    ) then
      raise exception 'Existing public.memberships must have a unique (user_id, org_id) key';
    end if;
  end if;

  if to_regclass('public.memberships') is not null and exists (
    select 1
    from information_schema.columns as c
    where c.table_schema = 'public'
      and c.table_name = 'memberships'
      and c.is_nullable = 'NO'
      and c.column_name not in ('user_id', 'org_id', 'role')
      and c.column_default is null
  ) then
    raise exception 'Existing public.memberships has an extra required column the signup trigger cannot populate';
  end if;

  -- Existing ownership columns must be UUIDs before the later FK operations.
  for column_check in
    select legacy.table_name, legacy.column_name from (values
      ('incidents', 'owner_id'), ('alerts', 'owner_id'),
      ('staff', 'owner_id'), ('dispatch_log', 'owner_id'),
      ('zones', 'owner_id'), ('predictions', 'owner_id'),
      ('automated_actions', 'owner_id'), ('attendee_locations', 'owner_id'),
      ('events', 'owner_id'), ('sponsor_booths', 'owner_id'),
      ('event_pulse', 'owner_id'), ('event_tasks', 'created_by')
    ) as legacy(table_name, column_name)
    union all
    select target.table_name, canonical.column_name
    from unnest(array[
      'incidents', 'alerts', 'staff', 'dispatch_log', 'zones', 'predictions',
      'automated_actions', 'attendee_locations', 'events', 'sponsor_booths',
      'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
      'portfolio_events', 'gallery_media', 'social_posts', 'reports',
      'checkins', 'event_sessions', 'checkin_sync',
      'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
      'profiles', 'vendors', 'gate_scans'
    ]::text[]) as target(table_name)
    cross join unnest(array['user_id', 'org_id']::text[]) as canonical(column_name)
  loop
    if to_regclass(format('public.%I', column_check.table_name)) is not null then
      select c.data_type into actual_type
      from information_schema.columns as c
      where c.table_schema = 'public'
        and c.table_name = column_check.table_name
        and c.column_name = column_check.column_name;

      if actual_type is not null and actual_type <> 'uuid' then
        raise exception 'Incompatible public.%.% type: expected uuid, found %',
          column_check.table_name, column_check.column_name, actual_type;
      end if;
      actual_type := null;
    end if;
  end loop;

  -- Log when a documented legacy source column is absent on a live table
  -- (e.g. prod tables created without owner_id before org scoping).
  for column_check in
    select source.table_name, source.column_name
    from (values
      ('incidents', 'owner_id'), ('alerts', 'owner_id'),
      ('staff', 'owner_id'), ('dispatch_log', 'owner_id'),
      ('zones', 'owner_id'), ('predictions', 'owner_id'),
      ('automated_actions', 'owner_id'), ('attendee_locations', 'owner_id'),
      ('events', 'owner_id'), ('sponsor_booths', 'owner_id'),
      ('event_pulse', 'owner_id'), ('event_tasks', 'created_by')
    ) as source(table_name, column_name)
  loop
    if to_regclass(format('public.%I', column_check.table_name)) is not null
      and not exists (
        select 1 from information_schema.columns as c
        where c.table_schema = 'public'
          and c.table_name = column_check.table_name
          and c.column_name = column_check.column_name
      ) then
      raise notice 'Preflight: legacy column public.%.% not present; backfill for this column will be skipped.',
        column_check.table_name, column_check.column_name;
    end if;
  end loop;

  -- Every name below is a repository reference, not proof it exists in the
  -- live project. This reports missing relations without creating them.
  select array_agg(candidates.table_name order by candidates.table_name)
  into missing_tables
  from unnest(array[
    'users', 'profiles', 'incidents', 'alerts', 'staff', 'dispatch_log',
    'zones', 'vendors', 'predictions', 'automated_actions',
    'attendee_locations', 'gate_scans', 'events', 'sponsor_booths',
    'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
    'portfolio_events', 'gallery_media', 'social_posts', 'reports',
    'checkins', 'event_sessions', 'checkin_sync',
    'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
    'keep_alive', 'organizations', 'memberships', 'org_audit_events'
  ]::text[]) as candidates(table_name)
  where to_regclass(format('public.%I', candidates.table_name)) is null;

  if missing_tables is not null then
    foreach missing_table in array missing_tables loop
      raise notice 'Preflight: public.% is absent; the migration will create it only if explicitly defined below, otherwise skip it.',
        missing_table;
    end loop;
  else
    raise notice 'Preflight: every referenced public table is present.';
  end if;

  select array_agg(c.relname order by c.relname)
  into missing_tables
  from pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and c.relname <> all (array[
      'users', 'profiles', 'incidents', 'alerts', 'staff', 'dispatch_log',
      'zones', 'vendors', 'predictions', 'automated_actions',
      'attendee_locations', 'gate_scans', 'events', 'sponsor_booths',
      'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
      'portfolio_events', 'gallery_media', 'social_posts', 'reports',
      'checkins', 'event_sessions', 'checkin_sync',
      'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
      'keep_alive', 'organizations', 'memberships', 'org_audit_events'
    ]::text[]);

  if missing_tables is not null then
    raise exception 'Unreviewed public tables block migration 005: %',
      array_to_string(missing_tables, ', ');
  end if;
end
$$;

-- Create the organization directory used by new personal organizations.
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Personal organization',
  created_at timestamptz not null default now()
);

-- Create the verified user-to-organization membership and role mapping.
create table if not exists public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

-- Add membership foreign keys when a compatible existing table lacks them.
do $$
begin
  if not exists (
    select 1 from pg_constraint as c
    where c.conrelid = 'public.memberships'::regclass
      and c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and c.conkey = array[(
        select a.attnum from pg_attribute as a
        where a.attrelid = 'public.memberships'::regclass
          and a.attname = 'user_id' and not a.attisdropped
      )]::smallint[]
      and c.confkey = array[(
        select a.attnum from pg_attribute as a
        where a.attrelid = 'auth.users'::regclass
          and a.attname = 'id' and not a.attisdropped
      )]::smallint[]
  ) then
    alter table public.memberships
      add constraint memberships_user_id_auth_users_fkey
      foreign key (user_id) references auth.users(id) on delete cascade not valid;
  end if;

  if not exists (
    select 1 from pg_constraint as c
    where c.conrelid = 'public.memberships'::regclass
      and c.contype = 'f'
      and c.confrelid = 'public.organizations'::regclass
      and c.conkey = array[(
        select a.attnum from pg_attribute as a
        where a.attrelid = 'public.memberships'::regclass
          and a.attname = 'org_id' and not a.attisdropped
      )]::smallint[]
      and c.confkey = array[(
        select a.attnum from pg_attribute as a
        where a.attrelid = 'public.organizations'::regclass
          and a.attname = 'id' and not a.attisdropped
      )]::smallint[]
  ) then
    alter table public.memberships
      add constraint memberships_org_id_organizations_fkey
      foreign key (org_id) references public.organizations(id) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint as c
    where c.conrelid = 'public.memberships'::regclass
      and c.conname = 'memberships_role_check'
  ) then
    alter table public.memberships
      add constraint memberships_role_check
      check (role in ('owner', 'admin', 'staff')) not valid;
  end if;
end
$$;

-- Preserve the existing cross-device check-in table contract when it is absent.
create table if not exists public.checkin_sync (
  user_id uuid not null references auth.users(id) on delete cascade,
  attendee_id text not null,
  checked_in boolean not null default true,
  check_in_time timestamptz not null default now(),
  gate text not null default 'Main Gate 1',
  updated_at timestamptz not null default now(),
  primary key (user_id, attendee_id)
);

-- Create one personal organization for each new Supabase Auth user.
create or replace function public.create_personal_organization_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  personal_org_id uuid;
begin
  insert into public.organizations (name)
  values ('Personal organization')
  returning id into personal_org_id;

  insert into public.memberships (user_id, org_id, role)
  values (new.id, personal_org_id, 'owner');

  return new;
end;
$$;

-- Replace this trigger idempotently; it applies only to future Auth signups.
drop trigger if exists create_personal_organization_after_signup on auth.users;
create trigger create_personal_organization_after_signup
  after insert on auth.users
  for each row execute function public.create_personal_organization_for_auth_user();

-- Ownership mapping from the inspected migrations/code:
--   incidents.owner_id, alerts.owner_id, staff.owner_id, dispatch_log.owner_id,
--   zones.owner_id, predictions.owner_id, automated_actions.owner_id,
--   attendee_locations.owner_id, events.owner_id, sponsor_booths.owner_id,
--   event_pulse.owner_id -> corresponding user_id
--   event_tasks.created_by -> user_id
--   quotes, catalog_items, portfolio_events, gallery_media, social_posts,
--   reports, checkins, event_sessions, checkin_sync, event_invoices,
--   event_expenses, user_preferences, user_events already use user_id
--   profiles, vendors, gate_scans are conditional legacy references with no
--   ownership mapping in migrations 001-004 or application code.
--   users is the retired custom-auth table; it is denied client access and is
--   deliberately excluded from business-data ownership migration.
-- Add nullable canonical fields only; no row values are copied in this migration.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'incidents', 'alerts', 'staff', 'dispatch_log', 'zones', 'predictions',
    'automated_actions', 'attendee_locations', 'events', 'sponsor_booths',
    'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
    'portfolio_events', 'gallery_media', 'social_posts', 'reports',
    'checkins', 'event_sessions', 'checkin_sync',
    'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
    'profiles', 'vendors', 'gate_scans'
  ] loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('alter table public.%I add column if not exists user_id uuid', table_name);
      execute format('alter table public.%I add column if not exists org_id uuid', table_name);
    end if;
  end loop;
end
$$;

-- Add NOT VALID owner references. PostgreSQL enforces them for new writes now;
-- existing rows are checked later, after the manual backfill is reviewed.
do $$
declare
  table_name text;
  constraint_name text;
  column_attnum smallint;
  referenced_id_attnum smallint;
begin
  select a.attnum into referenced_id_attnum
  from pg_attribute as a
  where a.attrelid = 'auth.users'::regclass
    and a.attname = 'id'
    and not a.attisdropped;

  foreach table_name in array array[
    'incidents', 'alerts', 'staff', 'dispatch_log', 'zones', 'predictions',
    'automated_actions', 'attendee_locations', 'events', 'sponsor_booths',
    'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
    'portfolio_events', 'gallery_media', 'social_posts', 'reports',
    'checkins', 'event_sessions', 'checkin_sync',
    'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
    'profiles', 'vendors', 'gate_scans'
  ] loop
    if to_regclass(format('public.%I', table_name)) is not null then
      select a.attnum into column_attnum
      from pg_attribute as a
      where a.attrelid = to_regclass(format('public.%I', table_name))
        and a.attname = 'user_id'
        and not a.attisdropped;
      if not exists (
        select 1 from pg_constraint as c
        where c.conrelid = to_regclass(format('public.%I', table_name))
          and c.contype = 'f'
          and c.confrelid = 'auth.users'::regclass
          and c.conkey = array[column_attnum]::smallint[]
          and c.confkey = array[referenced_id_attnum]::smallint[]
      ) then
        constraint_name := table_name || '_user_id_fkey';
        execute format(
          'alter table public.%I add constraint %I foreign key (user_id) references auth.users(id) on delete cascade not valid',
          table_name, constraint_name
        );
      end if;

      select a.attnum into column_attnum
      from pg_attribute as a
      where a.attrelid = to_regclass(format('public.%I', table_name))
        and a.attname = 'org_id'
        and not a.attisdropped;
      if not exists (
        select 1 from pg_constraint as c
        where c.conrelid = to_regclass(format('public.%I', table_name))
          and c.contype = 'f'
          and c.confrelid = 'public.organizations'::regclass
          and c.conkey = array[column_attnum]::smallint[]
          and c.confkey = array[(
            select a.attnum from pg_attribute as a
            where a.attrelid = 'public.organizations'::regclass
              and a.attname = 'id' and not a.attisdropped
          )]::smallint[]
      ) then
        constraint_name := table_name || '_org_id_fkey';
        execute format(
          'alter table public.%I add constraint %I foreign key (org_id) references public.organizations(id) not valid',
          table_name, constraint_name
        );
      end if;
    end if;
  end loop;
end
$$;

-- Add organization indexes for scoped reads and an inverse membership index for
-- organization member enumeration. IF NOT EXISTS makes reruns safe.
create index if not exists memberships_org_id_user_id_idx
  on public.memberships (org_id, user_id);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'incidents', 'alerts', 'staff', 'dispatch_log', 'zones', 'predictions',
    'automated_actions', 'attendee_locations', 'events', 'sponsor_booths',
    'event_pulse', 'event_tasks', 'quotes', 'catalog_items',
    'portfolio_events', 'gallery_media', 'social_posts', 'reports',
    'checkins', 'event_sessions', 'checkin_sync',
    'event_invoices', 'event_expenses', 'user_preferences', 'user_events',
    'profiles', 'vendors', 'gate_scans'
  ] loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format(
        'create index if not exists %I on public.%I (org_id)',
        table_name || '_org_id_idx', table_name
      );
    end if;
  end loop;
end
$$;

-- Named legacy policies removed here when present (users_all may remain from
-- older installations; current 001_users.sql already drops it):
--   event_tasks_select_visible, event_tasks_insert_creator,
--   event_tasks_update_visible, event_tasks_delete_creator
--   quotes_owner_all, catalog_items_owner_all, portfolio_events_owner_all,
--   gallery_media_owner_all, social_posts_owner_all, reports_owner_all,
--   checkins_owner_all, event_sessions_owner_all
-- Drop these exact policies only when their table exists.
do $$
declare
  policy_to_drop record;
begin
  for policy_to_drop in
    select * from (values
      ('users', 'users_all'),
      ('event_tasks', 'event_tasks_select_visible'),
      ('event_tasks', 'event_tasks_insert_creator'),
      ('event_tasks', 'event_tasks_update_visible'),
      ('event_tasks', 'event_tasks_delete_creator'),
      ('quotes', 'quotes_owner_all'),
      ('catalog_items', 'catalog_items_owner_all'),
      ('portfolio_events', 'portfolio_events_owner_all'),
      ('gallery_media', 'gallery_media_owner_all'),
      ('social_posts', 'social_posts_owner_all'),
      ('reports', 'reports_owner_all'),
      ('checkins', 'checkins_owner_all'),
      ('event_sessions', 'event_sessions_owner_all'),
      ('event_invoices', 'event_invoices_owner_all'),
      ('event_expenses', 'event_expenses_owner_all'),
      ('user_preferences', 'user_preferences_owner_all'),
      ('user_events', 'user_events_owner_all')
    ) as known_policy(table_name, policy_name)
  loop
    if to_regclass(format('public.%I', policy_to_drop.table_name)) is not null then
      execute format(
        'drop policy if exists %I on public.%I',
        policy_to_drop.policy_name, policy_to_drop.table_name
      );
    end if;
  end loop;
end
$$;

-- Apply backend-only access to every public table, including future repository
-- tables. Unknown public base tables were rejected by preflight above.
do $$
declare
  table_record record;
  policy_record record;
  anon_role_oid oid;
  authenticated_role_oid oid;
begin
  select oid into anon_role_oid from pg_roles where rolname = 'anon';
  select oid into authenticated_role_oid from pg_roles where rolname = 'authenticated';

  for table_record in
    select c.oid, c.relname
    from pg_class as c
    join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('alter table public.%I enable row level security', table_record.relname);
    execute format('revoke all on table public.%I from anon, authenticated', table_record.relname);
    execute format('grant all on table public.%I to service_role', table_record.relname);

    -- Remove every policy applicable to client roles, including policies not
    -- present in migrations 001-004. Log names so staging output is auditable.
    for policy_record in
      select p.polname
      from pg_policy as p
      where p.polrelid = table_record.oid
        and exists (
          select 1
          from unnest(p.polroles) as policy_role(role_oid)
          where policy_role.role_oid = 0
             or policy_role.role_oid = anon_role_oid
             or policy_role.role_oid = authenticated_role_oid
        )
    loop
      raise notice 'Dropping client-accessible policy public.%.%',
        table_record.relname, policy_record.polname;
      execute format(
        'drop policy %I on public.%I',
        policy_record.polname, table_record.relname
      );
    end loop;

    execute format(
      'drop policy if exists deny_anon_authenticated_all on public.%I',
      table_record.relname
    );
    execute format(
      'create policy deny_anon_authenticated_all on public.%I as restrictive for all to anon, authenticated using (false) with check (false)',
      table_record.relname
    );
  end loop;

  -- Public views cannot have RLS; remove direct client access and retain
  -- backend access so the service role remains the only application path.
  for table_record in
    select c.relname
    from pg_class as c
    join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    execute format('revoke all on table public.%I from anon, authenticated', table_record.relname);
    execute format('grant all on table public.%I to service_role', table_record.relname);
  end loop;
end
$$;

-- Prevent client roles from invoking the security-definer signup function directly.
revoke all on function public.create_personal_organization_for_auth_user()
  from public, anon, authenticated;

-- Ensure future tables created by the migration role do not grant client access by default.
alter default privileges in schema public
  revoke all on tables from anon, authenticated;

-- Commit only after every preflight, table, FK, index, and policy operation succeeds.
commit;

-- REVIEW ONLY. Not applied. Run only after live schema and backup-first staging review.
begin;

create table if not exists public.org_audit_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  actor_user_id uuid,
  action text not null,
  target_type text not null,
  target_id text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.local_import_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  user_id uuid not null,
  source text not null,
  status text not null default 'pending'
    check (status in ('pending', 'committed', 'failed')),
  record_count integer not null default 0 check (record_count >= 0),
  created_at timestamptz not null default now(),
  committed_at timestamptz
);

create table if not exists public.local_import_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  org_id uuid not null,
  user_id uuid not null,
  record_type text not null,
  stable_id text not null,
  payload jsonb not null,
  seeded boolean not null default false,
  import_status text not null default 'pending'
    check (import_status in ('pending', 'committed', 'duplicate', 'failed')),
  created_at timestamptz not null default now(),
  unique (org_id, record_type, stable_id)
);

create index if not exists org_audit_events_org_created_idx
  on public.org_audit_events (org_id, created_at desc);
create index if not exists local_import_batches_org_user_idx
  on public.local_import_batches (org_id, user_id, created_at desc);
create index if not exists local_import_items_batch_idx
  on public.local_import_items (batch_id);
create index if not exists local_import_items_org_type_stable_idx
  on public.local_import_items (org_id, record_type, stable_id);

do $$
begin
  if to_regclass('public.organizations') is not null then
    if not exists (select 1 from pg_constraint where conrelid='public.org_audit_events'::regclass and conname='org_audit_events_org_id_fkey') then
      alter table public.org_audit_events add constraint org_audit_events_org_id_fkey foreign key (org_id) references public.organizations(id) on delete cascade not valid;
    end if;
    if not exists (select 1 from pg_constraint where conrelid='public.local_import_batches'::regclass and conname='local_import_batches_org_id_fkey') then
      alter table public.local_import_batches add constraint local_import_batches_org_id_fkey foreign key (org_id) references public.organizations(id) on delete cascade not valid;
    end if;
    if not exists (select 1 from pg_constraint where conrelid='public.local_import_items'::regclass and conname='local_import_items_org_id_fkey') then
      alter table public.local_import_items add constraint local_import_items_org_id_fkey foreign key (org_id) references public.organizations(id) on delete cascade not valid;
    end if;
  end if;

  if to_regclass('auth.users') is not null then
    if not exists (select 1 from pg_constraint where conrelid='public.org_audit_events'::regclass and conname='org_audit_events_actor_fkey') then
      alter table public.org_audit_events add constraint org_audit_events_actor_fkey foreign key (actor_user_id) references auth.users(id) on delete set null not valid;
    end if;
    if not exists (select 1 from pg_constraint where conrelid='public.local_import_batches'::regclass and conname='local_import_batches_user_id_fkey') then
      alter table public.local_import_batches add constraint local_import_batches_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade not valid;
    end if;
    if not exists (select 1 from pg_constraint where conrelid='public.local_import_items'::regclass and conname='local_import_items_user_id_fkey') then
      alter table public.local_import_items add constraint local_import_items_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade not valid;
    end if;
  end if;

  if not exists (select 1 from pg_constraint where conrelid='public.local_import_items'::regclass and conname='local_import_items_batch_id_fkey') then
    alter table public.local_import_items add constraint local_import_items_batch_id_fkey foreign key (batch_id) references public.local_import_batches(id) on delete cascade not valid;
  end if;
end
$$;

create or replace function public.prevent_org_audit_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'org_audit_events is append-only; % is not allowed', tg_op;
end;
$$;

drop trigger if exists org_audit_events_no_update on public.org_audit_events;
create trigger org_audit_events_no_update
  before update on public.org_audit_events
  for each row execute function public.prevent_org_audit_mutation();

drop trigger if exists org_audit_events_no_delete on public.org_audit_events;
create trigger org_audit_events_no_delete
  before delete on public.org_audit_events
  for each row execute function public.prevent_org_audit_mutation();

revoke all on function public.prevent_org_audit_mutation()
  from public, anon, authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'org_audit_events', 'local_import_batches', 'local_import_items'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from anon, authenticated', table_name);
    execute format('drop policy if exists deny_anon_authenticated_all on public.%I', table_name);
    execute format(
      'create policy deny_anon_authenticated_all on public.%I as restrictive for all to anon, authenticated using (false) with check (false)',
      table_name
    );
  end loop;
end
$$;

grant all on table public.org_audit_events to service_role;
grant all on table public.local_import_batches to service_role;
grant all on table public.local_import_items to service_role;

create or replace function public.import_local_records(
  p_org_id uuid,
  p_user_id uuid,
  p_source text,
  p_records jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  batch_id uuid;
  record jsonb;
  clean_payload jsonb;
  stable_id text;
  record_type text;
  imported_count integer := 0;
  duplicate_count integer := 0;
  record_count integer := 0;
begin
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'p_records must be a JSON array';
  end if;
  record_count := jsonb_array_length(p_records);

  insert into public.local_import_batches (org_id, user_id, source, status, record_count)
  values (p_org_id, p_user_id, p_source, 'committed', record_count)
  returning id into batch_id;

  for record in select value from jsonb_array_elements(p_records) loop
    record_type := coalesce(record->>'record_type', record->>'type', 'unknown');
    stable_id := coalesce(record->>'stable_id', md5(record::text));
    if coalesce((record->>'seeded')::boolean, false) then
      continue;
    end if;
    stable_id := md5(record_type || ':' || stable_id);
    if exists (
      select 1
      from public.local_import_items as existing
      where existing.org_id = p_org_id
        and existing.record_type = import_local_records.record_type
        and existing.stable_id = import_local_records.stable_id
    ) then
      duplicate_count := duplicate_count + 1;
      continue;
    end if;
    clean_payload := case
      when jsonb_typeof(record->'payload') = 'object'
        then (record->'payload') - 'owner_id' - 'user_id' - 'org_id' - 'created_by'
      else '{}'::jsonb
    end;
    insert into public.local_import_items (
      batch_id, org_id, user_id, record_type, stable_id, payload, seeded, import_status
    )
    values (
      batch_id, p_org_id, p_user_id, record_type, stable_id,
      clean_payload,
      false, 'committed'
    );
    imported_count := imported_count + 1;
  end loop;

  update public.local_import_batches
  set committed_at = now()
  where id = batch_id;

  return jsonb_build_object(
    'batch_id', batch_id,
    'imported', imported_count,
    'duplicates', duplicate_count,
    'received', record_count
  );
end
$$;

revoke all on function public.import_local_records(uuid, uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.import_local_records(uuid, uuid, text, jsonb)
  to service_role;

create or replace function public.change_org_membership(
  p_org_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_new_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_role text;
  target_role text;
  owner_count integer;
begin
  if p_new_role not in ('owner', 'admin', 'staff') then
    raise exception 'Invalid membership role';
  end if;

  select role into actor_role
  from public.memberships
  where org_id = p_org_id and user_id = p_actor_user_id;
  if actor_role not in ('owner', 'admin') then
    raise exception 'Insufficient membership role';
  end if;

  select role into target_role
  from public.memberships
  where org_id = p_org_id and user_id = p_target_user_id;
  if target_role is null then
    raise exception 'Target membership not found';
  end if;
  if actor_role = 'admin' and (target_role = 'owner' or p_new_role = 'owner') then
    raise exception 'Administrators cannot modify owners or promote owners';
  end if;

  if target_role = 'owner' and p_new_role <> 'owner' then
    select count(*) into owner_count
    from public.memberships
    where org_id = p_org_id and role = 'owner';
    if owner_count <= 1 then
      raise exception 'An organization must keep at least one owner';
    end if;
  end if;

  update public.memberships
  set role = p_new_role
  where org_id = p_org_id and user_id = p_target_user_id;

  insert into public.org_audit_events (
    org_id, actor_user_id, action, target_type, target_id, before_state, after_state
  ) values (
    p_org_id, p_actor_user_id, 'membership.role_changed', 'membership',
    p_target_user_id::text,
    jsonb_build_object('role', target_role),
    jsonb_build_object('role', p_new_role)
  );

  return jsonb_build_object('org_id', p_org_id, 'user_id', p_target_user_id, 'role', p_new_role);
end
$$;

create or replace function public.remove_org_membership(
  p_org_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_role text;
  target_role text;
  owner_count integer;
begin
  select role into actor_role
  from public.memberships
  where org_id = p_org_id and user_id = p_actor_user_id;
  if actor_role not in ('owner', 'admin') then
    raise exception 'Insufficient membership role';
  end if;

  select role into target_role
  from public.memberships
  where org_id = p_org_id and user_id = p_target_user_id;
  if target_role is null then
    raise exception 'Target membership not found';
  end if;
  if actor_role = 'admin' and target_role = 'owner' then
    raise exception 'Administrators cannot remove owners';
  end if;
  if target_role = 'owner' then
    select count(*) into owner_count
    from public.memberships
    where org_id = p_org_id and role = 'owner';
    if owner_count <= 1 then
      raise exception 'An organization must keep at least one owner';
    end if;
  end if;

  delete from public.memberships
  where org_id = p_org_id and user_id = p_target_user_id;

  insert into public.org_audit_events (
    org_id, actor_user_id, action, target_type, target_id, before_state, after_state
  ) values (
    p_org_id, p_actor_user_id, 'membership.removed', 'membership',
    p_target_user_id::text,
    jsonb_build_object('role', target_role),
    jsonb_build_object('role', null)
  );

  return jsonb_build_object('org_id', p_org_id, 'user_id', p_target_user_id, 'removed', true);
end
$$;

revoke all on function public.change_org_membership(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.remove_org_membership(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.change_org_membership(uuid, uuid, uuid, text) to service_role;
grant execute on function public.remove_org_membership(uuid, uuid, uuid) to service_role;

commit;

-- ============================================================================
-- FOLLOW-UP SCRIPT (MANUAL REVIEW ONLY - DO NOT AUTO-RUN)
-- Run in a separate step after verifying live table rows pass all FK checks:
--
-- begin;
-- alter table public.org_audit_events validate constraint org_audit_events_org_id_fkey;
-- alter table public.org_audit_events validate constraint org_audit_events_actor_fkey;
-- alter table public.local_import_batches validate constraint local_import_batches_org_id_fkey;
-- alter table public.local_import_batches validate constraint local_import_batches_user_id_fkey;
-- alter table public.local_import_items validate constraint local_import_items_org_id_fkey;
-- alter table public.local_import_items validate constraint local_import_items_user_id_fkey;
-- alter table public.local_import_items validate constraint local_import_items_batch_id_fkey;
-- commit;
-- ============================================================================

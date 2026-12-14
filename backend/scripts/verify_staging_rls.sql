-- Read-only staging verification queries for CrowdIQ org isolation.
-- Every query should return ZERO rows when staging matches the backend-only org model.

-- 1. Public base/partitioned tables without Row Level Security enabled.
select
  c.relname as table_missing_rls
from pg_class as c
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by c.relname;

-- 2. Public tables missing the restrictive deny_anon_authenticated_all policy.
select
  c.relname as table_missing_deny_all_policy
from pg_class as c
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and not exists (
    select 1
    from pg_policy as p
    where p.polrelid = c.oid
      and p.polname = 'deny_anon_authenticated_all'
      and p.polpermissive = false
  )
order by c.relname;

-- 3. Any policy on public tables granting or exposing access to anon, authenticated, or PUBLIC.
select
  c.relname as table_name,
  p.polname as policy_name,
  p.polpermissive as is_permissive,
  array_agg(coalesce(r.rolname, 'PUBLIC') order by coalesce(r.rolname, 'PUBLIC')) as roles
from pg_policy as p
join pg_class as c on c.oid = p.polrelid
join pg_namespace as n on n.oid = c.relnamespace
left join unnest(p.polroles) as role_oid(oid) on true
left join pg_roles as r on r.oid = role_oid.oid
where n.nspname = 'public'
  and (
    role_oid.oid = 0
    or r.rolname in ('anon', 'authenticated')
  )
  and not (p.polname = 'deny_anon_authenticated_all' and p.polpermissive = false)
group by c.relname, p.polname, p.polpermissive
order by c.relname, p.polname;

-- 4. Residual legacy *_owner_all or legacy user/task policies in public.
select
  c.relname as table_name,
  p.polname as legacy_policy_name
from pg_policy as p
join pg_class as c on c.oid = p.polrelid
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and (
    p.polname like '%\_owner\_all' escape '\'
    or p.polname in (
      'users_all',
      'event_tasks_select_visible',
      'event_tasks_insert_creator',
      'event_tasks_update_visible',
      'event_tasks_delete_creator'
    )
  )
order by c.relname, p.polname;

-- 5. Residual table privileges granted to anon or authenticated in public.
select
  grantee,
  table_name,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated', 'PUBLIC')
order by table_name, grantee, privilege_type;

-- 6. Unvalidated foreign key or check constraints in public (expected empty after VALIDATE CONSTRAINT).
select
  c.relname as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  con.convalidated as is_validated
from pg_constraint as con
join pg_class as c on c.oid = con.conrelid
join pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and con.contype in ('f', 'c')
  and not con.convalidated
order by c.relname, con.conname;

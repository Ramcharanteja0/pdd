-- REVIEW ONLY. Not applied. Apply only after 005_backend_only_data_access.sql and 007_org_audit_and_import.sql.
begin;

create or replace function public.record_org_audit_event(
  p_org_id uuid,
  p_actor_user_id uuid,
  p_action text,
  p_target_type text,
  p_target_id text default null,
  p_before_state jsonb default null,
  p_after_state jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  event_id uuid;
begin
  if p_org_id is null or p_action is null or p_target_type is null then
    raise exception 'org_id, action, and target_type are required';
  end if;

  insert into public.org_audit_events (
    org_id, actor_user_id, action, target_type, target_id, before_state, after_state
  ) values (
    p_org_id, p_actor_user_id, p_action, p_target_type, p_target_id, p_before_state, p_after_state
  )
  returning id into event_id;

  return event_id;
end
$$;

create or replace function public.purge_expired_attendee_locations(
  p_retention interval default interval '24 hours'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  deleted_count integer := 0;
begin
  if to_regclass('public.attendee_locations') is null then
    return 0;
  end if;

  delete from public.attendee_locations
  where coalesce(updated_at, created_at) < now() - p_retention;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end
$$;

revoke all on function public.record_org_audit_event(uuid, uuid, text, text, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_org_audit_event(uuid, uuid, text, text, text, jsonb, jsonb)
  to service_role;

revoke all on function public.purge_expired_attendee_locations(interval)
  from public, anon, authenticated;
grant execute on function public.purge_expired_attendee_locations(interval)
  to service_role;

commit;

-- Optional pg_cron schedule (enable pg_cron in Supabase extensions before running manually):
-- select cron.schedule(
--   'purge-expired-attendee-locations',
--   '15 * * * *',
--   $$select public.purge_expired_attendee_locations(interval '24 hours');$$
-- );

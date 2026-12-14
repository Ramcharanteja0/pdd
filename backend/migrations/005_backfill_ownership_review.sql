/*
NOT AUTO-RUN. This file is deliberately a block comment, so executing the file
does nothing. After taking a backup and reviewing staging rows, copy only the
approved statements into a separate SQL Editor session and run them manually.

The legacy source mapping from migrations 001-004 and application code is:
  incidents.owner_id -> incidents.user_id
  alerts.owner_id -> alerts.user_id
  staff.owner_id -> staff.user_id
  dispatch_log.owner_id -> dispatch_log.user_id
  zones.owner_id -> zones.user_id
  predictions.owner_id -> predictions.user_id
  automated_actions.owner_id -> automated_actions.user_id
  attendee_locations.owner_id -> attendee_locations.user_id
  events.owner_id -> events.user_id
  sponsor_booths.owner_id -> sponsor_booths.user_id
  event_pulse.owner_id -> event_pulse.user_id
  event_tasks.created_by -> event_tasks.user_id
  quotes, catalog_items, portfolio_events, gallery_media, social_posts,
  reports, checkins, event_sessions, checkin_sync, event_invoices,
  event_expenses, user_preferences, and user_events already have user_id.
  profiles, vendors, and gate_scans have no legacy ownership source in the
  inspected repository migrations/code and are intentionally not backfilled.
  users is the retired custom-auth table and is not business data.

Step 1: Copy a legacy identity only where the source owner is non-null.
Ownerless rows remain null. The legacy column is never dropped by this script.

update public.incidents
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.alerts
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.staff
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.dispatch_log
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.zones
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.predictions
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.automated_actions
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.attendee_locations
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.events
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.sponsor_booths
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.event_pulse
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.event_tasks
set user_id = created_by
where user_id is null and created_by is not null;

Step 2: Identify pre-existing identity conflicts. A nonzero count means both
columns contained different users; stop and resolve manually before continuing.

select 'incidents' as table_name, count(*) as conflicting_rows
from public.incidents where owner_id is not null and user_id is distinct from owner_id
union all
select 'alerts', count(*) from public.alerts
where owner_id is not null and user_id is distinct from owner_id
union all
select 'staff', count(*) from public.staff
where owner_id is not null and user_id is distinct from owner_id
union all
select 'dispatch_log', count(*) from public.dispatch_log
where owner_id is not null and user_id is distinct from owner_id
union all
select 'zones', count(*) from public.zones
where owner_id is not null and user_id is distinct from owner_id
union all
select 'predictions', count(*) from public.predictions
where owner_id is not null and user_id is distinct from owner_id
union all
select 'automated_actions', count(*) from public.automated_actions
where owner_id is not null and user_id is distinct from owner_id
union all
select 'attendee_locations', count(*) from public.attendee_locations
where owner_id is not null and user_id is distinct from owner_id
union all
select 'events', count(*) from public.events
where owner_id is not null and user_id is distinct from owner_id
union all
select 'sponsor_booths', count(*) from public.sponsor_booths
where owner_id is not null and user_id is distinct from owner_id
union all
select 'event_pulse', count(*) from public.event_pulse
where owner_id is not null and user_id is distinct from owner_id
union all
select 'event_tasks', count(*) from public.event_tasks
where created_by is not null and user_id is distinct from created_by;

Step 2b (manual precheck): Identify existing auth.users who lack a public.memberships
row (005's signup trigger only covers future signups). Review and create any
needed organizations + memberships before running Step 3.

select u.id as user_id, u.email
from auth.users as u
where not exists (
  select 1 from public.memberships as m where m.user_id = u.id
);

Step 3: Assign org_id only when that user has exactly one explicit membership.
Rows with no user_id and users with zero or multiple memberships remain null.
Review whether a single membership is sufficient evidence for each table before
running these statements. Run only the statements for tables confirmed present.

update public.incidents as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.alerts as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.staff as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.dispatch_log as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.zones as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.predictions as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.automated_actions as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.attendee_locations as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.events as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.sponsor_booths as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.event_pulse as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.event_tasks as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.quotes as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.catalog_items as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.portfolio_events as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.gallery_media as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.social_posts as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.reports as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.checkins as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.event_sessions as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.checkin_sync as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.event_invoices as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.event_expenses as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.user_preferences as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

update public.user_events as row_data
set org_id = membership.org_id
from public.memberships as membership
where row_data.user_id = membership.user_id
  and row_data.org_id is null
  and (select count(*) from public.memberships m where m.user_id = row_data.user_id) = 1;

Step 4: Review null-owner and null-org counts before validating constraints.
These checks do not change data. Nonzero null-org counts are intentionally
permitted and must remain excluded by API queries.

select 'incidents' as table_name,
       count(*) filter (where user_id is null) as null_user_id,
       count(*) filter (where org_id is null) as null_org_id
from public.incidents
union all
select 'alerts', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.alerts
union all
select 'staff', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.staff
union all
select 'dispatch_log', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.dispatch_log
union all
select 'zones', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.zones
union all
select 'predictions', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.predictions
union all
select 'automated_actions', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.automated_actions
union all
select 'attendee_locations', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.attendee_locations
union all
select 'events', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.events
union all
select 'sponsor_booths', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.sponsor_booths
union all
select 'event_pulse', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.event_pulse
union all
select 'event_tasks', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.event_tasks
union all
select 'quotes', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.quotes
union all
select 'catalog_items', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.catalog_items
union all
select 'portfolio_events', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.portfolio_events
union all
select 'gallery_media', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.gallery_media
union all
select 'social_posts', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.social_posts
union all
select 'reports', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.reports
union all
select 'checkins', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.checkins
union all
select 'event_sessions', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.event_sessions
union all
select 'checkin_sync', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.checkin_sync
union all
select 'event_invoices', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.event_invoices
union all
select 'event_expenses', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.event_expenses
union all
select 'user_preferences', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.user_preferences
union all
select 'user_events', count(*) filter (where user_id is null), count(*) filter (where org_id is null)
from public.user_events;

Step 5: Validate the NOT VALID constraints only after reviewing all mismatch
and null counts. Run each ALTER only for tables confirmed to exist.

alter table public.incidents validate constraint incidents_user_id_fkey;
alter table public.incidents validate constraint incidents_org_id_fkey;
alter table public.alerts validate constraint alerts_user_id_fkey;
alter table public.alerts validate constraint alerts_org_id_fkey;
alter table public.staff validate constraint staff_user_id_fkey;
alter table public.staff validate constraint staff_org_id_fkey;
alter table public.dispatch_log validate constraint dispatch_log_user_id_fkey;
alter table public.dispatch_log validate constraint dispatch_log_org_id_fkey;
alter table public.zones validate constraint zones_user_id_fkey;
alter table public.zones validate constraint zones_org_id_fkey;
alter table public.predictions validate constraint predictions_user_id_fkey;
alter table public.predictions validate constraint predictions_org_id_fkey;
alter table public.automated_actions validate constraint automated_actions_user_id_fkey;
alter table public.automated_actions validate constraint automated_actions_org_id_fkey;
alter table public.attendee_locations validate constraint attendee_locations_user_id_fkey;
alter table public.attendee_locations validate constraint attendee_locations_org_id_fkey;
alter table public.events validate constraint events_user_id_fkey;
alter table public.events validate constraint events_org_id_fkey;
alter table public.sponsor_booths validate constraint sponsor_booths_user_id_fkey;
alter table public.sponsor_booths validate constraint sponsor_booths_org_id_fkey;
alter table public.event_pulse validate constraint event_pulse_user_id_fkey;
alter table public.event_pulse validate constraint event_pulse_org_id_fkey;
alter table public.event_tasks validate constraint event_tasks_user_id_fkey;
alter table public.event_tasks validate constraint event_tasks_org_id_fkey;
alter table public.quotes validate constraint quotes_user_id_fkey;
alter table public.quotes validate constraint quotes_org_id_fkey;
alter table public.catalog_items validate constraint catalog_items_user_id_fkey;
alter table public.catalog_items validate constraint catalog_items_org_id_fkey;
alter table public.portfolio_events validate constraint portfolio_events_user_id_fkey;
alter table public.portfolio_events validate constraint portfolio_events_org_id_fkey;
alter table public.gallery_media validate constraint gallery_media_user_id_fkey;
alter table public.gallery_media validate constraint gallery_media_org_id_fkey;
alter table public.social_posts validate constraint social_posts_user_id_fkey;
alter table public.social_posts validate constraint social_posts_org_id_fkey;
alter table public.reports validate constraint reports_user_id_fkey;
alter table public.reports validate constraint reports_org_id_fkey;
alter table public.checkins validate constraint checkins_user_id_fkey;
alter table public.checkins validate constraint checkins_org_id_fkey;
alter table public.event_sessions validate constraint event_sessions_user_id_fkey;
alter table public.event_sessions validate constraint event_sessions_org_id_fkey;
alter table public.checkin_sync validate constraint checkin_sync_user_id_fkey;
alter table public.checkin_sync validate constraint checkin_sync_org_id_fkey;
alter table public.event_invoices validate constraint event_invoices_user_id_fkey;
alter table public.event_invoices validate constraint event_invoices_org_id_fkey;
alter table public.event_expenses validate constraint event_expenses_user_id_fkey;
alter table public.event_expenses validate constraint event_expenses_org_id_fkey;
alter table public.user_preferences validate constraint user_preferences_user_id_fkey;
alter table public.user_preferences validate constraint user_preferences_org_id_fkey;
alter table public.user_events validate constraint user_events_user_id_fkey;
alter table public.user_events validate constraint user_events_org_id_fkey;
alter table public.memberships validate constraint memberships_user_id_auth_users_fkey;
alter table public.memberships validate constraint memberships_org_id_organizations_fkey;
alter table public.memberships validate constraint memberships_role_check;

-- Also run the commented VALIDATE CONSTRAINT follow-up block at the bottom of
-- 007_org_audit_and_import.sql after applying 007.
*/

-- Optional seed for the Ram account. Runs only for the matching auth user.

do $$
declare ram_id uuid;
begin
  select id into ram_id
  from auth.users
  where lower(email) = 'kramcharanteja99@gmail.com';

  if ram_id is null then
    raise notice 'Ram auth user not found; seed skipped';
    return;
  end;

  insert into public.quotes (
    id, user_id, client_name, client_company, client_email, event_name,
    event_date, status, items, discount_percent, tax_percent,
    validity_date, scope_of_work, payment_terms, notes
  )
  select
    'QT-RAM-001', ram_id, 'Aarav Sharma', 'Neon Events India',
    'aarav@neonevents.in', 'Neon Festival 2027', '2027-02-20', 'Accepted',
    '[{"name":"Main Stage Production","quantity":1,"unitRate":180000},{"name":"LED Wall","quantity":2,"unitRate":95000},{"name":"Crowd Operations Staff","quantity":20,"unitRate":4500}]'::jsonb,
    5, 18, '2027-01-15',
    'Complete stage, lighting, LED, crowd operations, medical, and entry-management services.',
    '50% advance, 50% within 48 hours after the event.',
    'Client accepted the proposal after the technical walkthrough.'
  where not exists (select 1 from public.quotes where id = 'QT-RAM-001');

  insert into public.quotes (
    id, user_id, client_name, client_company, client_email, event_name,
    event_date, status, items, discount_percent, tax_percent,
    validity_date, scope_of_work, payment_terms, notes
  )
  select
    'QT-RAM-002', ram_id, 'Priya Nambiar', 'Tech Summit 2027',
    'priya@techsummit.in', 'Tech Summit Chennai', '2027-03-12', 'Sent',
    '[{"name":"Conference Stage","quantity":1,"unitRate":120000},{"name":"Exhibition Stalls","quantity":8,"unitRate":22000},{"name":"Event Coordination","quantity":1,"unitRate":60000}]'::jsonb,
    8, 18, '2027-02-20',
    'Event production, exhibition layout, stage operations, registration support, and teardown.',
    '40% advance, 40% before setup, 20% after completion.',
    'Awaiting final exhibitor layout approval.'
  where not exists (select 1 from public.quotes where id = 'QT-RAM-002');

  insert into public.portfolio_events (
    user_id, name, date, revenue, expenses, checkin_rate, attendees
  )
  select ram_id, 'Neon Fest 2026', '2026-11-28', 1750000, 1120000, 92, 5200
  where not exists (
    select 1 from public.portfolio_events
    where user_id = ram_id and name = 'Neon Fest 2026'
  );

  insert into public.portfolio_events (
    user_id, name, date, revenue, expenses, checkin_rate, attendees
  )
  select ram_id, 'Tech Summit 2026', '2026-09-12', 980000, 640000, 88, 3100
  where not exists (
    select 1 from public.portfolio_events
    where user_id = ram_id and name = 'Tech Summit 2026'
  );

  insert into public.checkins (
    id, user_id, name, email, phone, ticket_type, gate, checked_in, check_in_time, is_walk_in
  )
  select 'RAM-CHECKIN-001', ram_id, 'Aarav Sharma', 'aarav@neonevents.in',
         '+91 98201 11234', 'VIP Pass', 'Main Gate 1', true, now() - interval '2 hours', false
  where not exists (select 1 from public.checkins where id = 'RAM-CHECKIN-001');

  insert into public.checkins (
    id, user_id, name, email, phone, ticket_type, gate, checked_in, check_in_time, is_walk_in
  )
  select 'RAM-CHECKIN-002', ram_id, 'Priya Nambiar', 'priya@techsummit.in',
         '+91 98450 99881', 'General Access', 'East Gate', true, now() - interval '90 minutes', false
  where not exists (select 1 from public.checkins where id = 'RAM-CHECKIN-002');

  insert into public.event_sessions (
    user_id, title, date, start_time, end_time, venue, owner, status
  )
  select ram_id, 'Venue access and production load-in', '2027-02-19',
         '06:00', '11:00', 'Neon Arena', 'Ram', 'Scheduled'
  where not exists (
    select 1 from public.event_sessions
    where user_id = ram_id and title = 'Venue access and production load-in'
  );

  insert into public.event_tasks (
    event_id, title, details, assignee_email, due_at, priority, status,
    handoff_note, created_by
  )
  select 'current', 'Confirm final stage production plan',
         'Validate stage dimensions, power, rigging, and final crew call.',
         'kramcharanteja99@gmail.com', now() + interval '2 days', 'high',
         'in_progress', 'Technical plan is under review.', ram_id
  where not exists (
    select 1 from public.event_tasks
    where created_by = ram_id and title = 'Confirm final stage production plan'
  );

  insert into public.event_tasks (
    event_id, title, details, assignee_email, due_at, priority, status,
    handoff_note, created_by
  )
  select 'current', 'Publish the final gate staff roster',
         'Confirm names, shifts, gate assignments, and radio groups.',
         'kramcharanteja99@gmail.com', now() + interval '4 days', 'normal',
         'todo', '', ram_id
  where not exists (
    select 1 from public.event_tasks
    where created_by = ram_id and title = 'Publish the final gate staff roster'
  );
end $$;

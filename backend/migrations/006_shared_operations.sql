-- Expand shared operations storage for fields used by web and mobile clients.
-- Apply after migrations 002 and 003.

alter table public.quotes
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.catalog_items
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.portfolio_events
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.gallery_media
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.social_posts
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.reports
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.checkins
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.event_sessions
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create table if not exists public.event_invoices (
  id text primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  quote_id text,
  event_name text,
  client_name text not null,
  client_company text,
  client_email text,
  invoice_type text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  paid_amount numeric(14, 2) not null default 0
    check (paid_amount >= 0 and paid_amount <= amount),
  status text not null default 'Pending'
    check (status in ('Pending', 'Partial', 'Paid', 'Overdue', 'Void')),
  issue_date date not null default current_date,
  due_date date,
  paid_date date,
  payment_method text,
  transaction_ref text,
  notes text,
  currency text not null default 'INR',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_expenses (
  id text primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  event_name text,
  category text not null,
  vendor text,
  amount numeric(14, 2) not null check (amount >= 0),
  expense_date date not null default current_date,
  payment_status text not null default 'Pending'
    check (payment_status in ('Pending', 'Paid', 'Partial', 'Void')),
  receipt_ref text,
  notes text,
  currency text not null default 'INR',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_preferences (
  id text primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  preference_key text not null,
  value jsonb not null default 'null'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, preference_key)
);

create table if not exists public.user_events (
  id text primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  name text not null,
  venue text,
  city text,
  event_date date,
  total_capacity integer not null default 0 check (total_capacity >= 0),
  latitude double precision,
  longitude double precision,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'quotes','catalog_items','portfolio_events','gallery_media','social_posts',
    'reports','checkins','event_sessions','event_invoices','event_expenses',
    'user_preferences','user_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('drop policy if exists %I on public.%I',
      table_name || '_owner_all', table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      table_name || '_owner_all', table_name);
  end loop;
end $$;

create index if not exists event_invoices_user_created_idx
  on public.event_invoices (user_id, created_at desc);
create index if not exists event_invoices_user_due_idx
  on public.event_invoices (user_id, due_date)
  where status in ('Pending', 'Partial', 'Overdue');
create index if not exists event_expenses_user_date_idx
  on public.event_expenses (user_id, expense_date desc);
create index if not exists user_events_owner_updated_idx
  on public.user_events (user_id, updated_at desc);

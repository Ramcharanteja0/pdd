-- Shared event operations tables for authenticated Supabase users.

create table if not exists public.quotes (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_name text not null,
  client_company text,
  client_email text,
  event_name text not null,
  event_date date,
  status text not null default 'Draft',
  items jsonb not null default '[]'::jsonb,
  discount_percent numeric not null default 0,
  tax_percent numeric not null default 0,
  validity_date date,
  scope_of_work text,
  payment_terms text,
  notes text,
  accepted_at timestamptz,
  accepted_by text,
  created_at timestamptz not null default now()
);

create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text,
  unit text,
  rate numeric not null default 0,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.portfolio_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  date date,
  revenue numeric not null default 0,
  expenses numeric not null default 0,
  checkin_rate numeric,
  attendees integer,
  created_at timestamptz not null default now()
);

create table if not exists public.gallery_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text,
  url text not null,
  media_type text not null default 'image',
  event_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author text,
  handle text,
  platform text,
  content text not null,
  likes integer not null default 0,
  reposts integer not null default 0,
  comments integer not null default 0,
  sentiment text,
  source text,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  event_name text,
  summary jsonb not null default '{}'::jsonb,
  narrative text,
  created_at timestamptz not null default now()
);

create table if not exists public.checkins (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  ticket_type text,
  gate text,
  checked_in boolean not null default false,
  check_in_time timestamptz,
  is_walk_in boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.event_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  date date,
  start_time time,
  end_time time,
  venue text,
  owner text,
  status text,
  created_at timestamptz not null default now()
);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'quotes','catalog_items','portfolio_events','gallery_media','social_posts',
    'reports','checkins','event_sessions'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('drop policy if exists %I on public.%I',
      table_name || '_owner_all', table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      table_name || '_owner_all', table_name);
  end loop;
end $$;

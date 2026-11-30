create table if not exists public.court_pos_items (
  id text primary key,
  name text not null,
  price numeric(12, 2) not null default 0 check (price >= 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.court_pos_sales (
  id text primary key,
  date date not null,
  item_id text not null,
  item_name text not null,
  qty integer not null check (qty > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  type text not null check (type in ('Cash', 'Utang')),
  client text not null default '',
  total numeric(12, 2) not null check (total >= 0),
  deposit_deducted numeric(12, 2) not null default 0 check (deposit_deducted >= 0),
  payments jsonb not null default '[]'::jsonb check (jsonb_typeof(payments) = 'array'),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.court_pos_sales
  add column if not exists deposit_deducted numeric(12, 2) not null default 0 check (deposit_deducted >= 0);

alter table public.court_pos_items enable row level security;
alter table public.court_pos_sales enable row level security;

grant select, insert, update on public.court_pos_items to authenticated;
grant select, insert, update on public.court_pos_sales to authenticated;

drop policy if exists "Authenticated users can read court POS items" on public.court_pos_items;
create policy "Authenticated users can read court POS items"
  on public.court_pos_items for select to authenticated using (true);

drop policy if exists "Authenticated users can insert court POS items" on public.court_pos_items;
create policy "Authenticated users can insert court POS items"
  on public.court_pos_items for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update court POS items" on public.court_pos_items;
create policy "Authenticated users can update court POS items"
  on public.court_pos_items for update to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can read court POS sales" on public.court_pos_sales;
create policy "Authenticated users can read court POS sales"
  on public.court_pos_sales for select to authenticated using (true);

drop policy if exists "Authenticated users can insert court POS sales" on public.court_pos_sales;
create policy "Authenticated users can insert court POS sales"
  on public.court_pos_sales for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update court POS sales" on public.court_pos_sales;
create policy "Authenticated users can update court POS sales"
  on public.court_pos_sales for update to authenticated using (true) with check (true);

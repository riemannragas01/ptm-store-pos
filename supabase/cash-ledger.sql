-- Run in the Supabase SQL Editor to enable Cash & Ledger cloud sync.

create table if not exists public.cash_ledger_payables (
  id text primary key,
  date date not null,
  description text not null,
  source text not null check (source in ('Store', 'Court')),
  amount numeric(12, 2) not null check (amount > 0),
  paid boolean not null default false,
  paid_date date,
  payment_method text check (payment_method is null or payment_method in ('Cash', 'Online')),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((paid and paid_date is not null) or (not paid and paid_date is null))
);

alter table public.cash_ledger_payables
  add column if not exists payment_method text
  check (payment_method is null or payment_method in ('Cash', 'Online'));

create table if not exists public.cash_ledger_entries (
  id text primary key,
  date date not null,
  description text not null,
  category text not null check (category in ('restock', 'expense')),
  source text not null check (source in ('Store', 'Court')),
  amount numeric(12, 2) not null check (amount > 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.cash_ledger_adjustments (
  id text primary key,
  date date not null,
  source text not null check (source in ('Store', 'Court')),
  description text not null,
  amount numeric(12, 2) not null check (amount <> 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.cash_ledger_payables enable row level security;
alter table public.cash_ledger_entries enable row level security;
alter table public.cash_ledger_adjustments enable row level security;

grant select, insert, update on public.cash_ledger_payables to authenticated;
grant select, insert, update on public.cash_ledger_entries to authenticated;
grant select, insert, update on public.cash_ledger_adjustments to authenticated;

drop policy if exists "Authenticated users can read cash ledger payables" on public.cash_ledger_payables;
create policy "Authenticated users can read cash ledger payables"
  on public.cash_ledger_payables for select to authenticated using (true);

drop policy if exists "Authenticated users can insert cash ledger payables" on public.cash_ledger_payables;
create policy "Authenticated users can insert cash ledger payables"
  on public.cash_ledger_payables for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update cash ledger payables" on public.cash_ledger_payables;
create policy "Authenticated users can update cash ledger payables"
  on public.cash_ledger_payables for update to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can read cash ledger entries" on public.cash_ledger_entries;
create policy "Authenticated users can read cash ledger entries"
  on public.cash_ledger_entries for select to authenticated using (true);

drop policy if exists "Authenticated users can insert cash ledger entries" on public.cash_ledger_entries;
create policy "Authenticated users can insert cash ledger entries"
  on public.cash_ledger_entries for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update cash ledger entries" on public.cash_ledger_entries;
create policy "Authenticated users can update cash ledger entries"
  on public.cash_ledger_entries for update to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can read cash ledger adjustments" on public.cash_ledger_adjustments;
create policy "Authenticated users can read cash ledger adjustments"
  on public.cash_ledger_adjustments for select to authenticated using (true);

drop policy if exists "Authenticated users can insert cash ledger adjustments" on public.cash_ledger_adjustments;
create policy "Authenticated users can insert cash ledger adjustments"
  on public.cash_ledger_adjustments for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update cash ledger adjustments" on public.cash_ledger_adjustments;
create policy "Authenticated users can update cash ledger adjustments"
  on public.cash_ledger_adjustments for update to authenticated using (true) with check (true);

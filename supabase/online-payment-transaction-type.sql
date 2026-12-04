-- Allow Online Payment as a store transaction type.
alter table public.transactions
  drop constraint if exists transaction_type_check;

alter table public.transactions
  drop constraint if exists transactions_type_check;

alter table public.transactions
  add constraint transactions_type_check
  check (type in ('Cash', 'Online', 'Utang'));

select n.nspname as schema_name,
       c.relname as table_name,
       con.conname,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'transactions'
  and con.contype = 'c'
  and pg_get_constraintdef(con.oid) ilike '%type%';

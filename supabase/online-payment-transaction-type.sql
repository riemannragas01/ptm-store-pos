-- Allow Online Payment as a store transaction type.
alter table public.transactions
  drop constraint if exists transaction_type_check;

alter table public.transactions
  add constraint transaction_type_check
  check (type in ('Cash', 'Online', 'Utang'));

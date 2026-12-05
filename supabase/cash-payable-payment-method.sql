-- Add payment-method tracking for paid cash-ledger payables.
begin;

alter table public.cash_ledger_payables
  add column if not exists payment_method text
  check (payment_method is null or payment_method in ('Cash', 'Online'));

commit;

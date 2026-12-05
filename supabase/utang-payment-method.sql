-- Add payment-method tracking for Store Utang payments.
begin;

alter table public.utang_payments
  add column if not exists payment_method text
  check (payment_method is null or payment_method in ('Cash', 'Online'));

commit;

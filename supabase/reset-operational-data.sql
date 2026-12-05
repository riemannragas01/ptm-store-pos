-- Reset POS, ledger, payment, weekly, court, and any legacy deposit data.
-- Preserve public.catalog_items only.

do $$
declare
  table_name text;
  operational_tables text[] := array[
    'court_pos_items',
    'court_pos_sales',
    'deposits',
    'deposit_returns',
    'transactions',
    'utang_payments',
    'cash_ledger_payables',
    'cash_ledger_entries',
    'cash_ledger_adjustments',
    'weekly_sheets'
  ];
begin
  foreach table_name in array operational_tables
  loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('delete from public.%I', table_name);
    end if;
  end loop;
end
$$;

-- Remove legacy deposit records and deposit-only columns from Supabase.
begin;

do $$
begin
  if to_regclass('public.court_pos_sales') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'court_pos_sales'
         and column_name = 'deposit_deducted'
     ) then
    execute '
      update public.court_pos_sales
      set total = greatest(0, total - deposit_deducted)
      where deposit_deducted > 0
    ';
  end if;
end
$$;

alter table if exists public.transactions
  drop column if exists deposit_deducted;

alter table if exists public.court_pos_sales
  drop column if exists deposit_deducted;

drop table if exists public.deposit_returns;
drop table if exists public.deposits;

commit;

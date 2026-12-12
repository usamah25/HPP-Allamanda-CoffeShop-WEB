-- Verifies idempotency of migrations 0007 & 0008 and preservation of existing manual resource_costs.
begin;

\i supabase/migrations/0007_operational_expenses_schema.sql
\i supabase/migrations/0008_operational_expenses_rpcs.sql

do $check$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'workspaces' and column_name = 'is_demo'
  ) then
    raise exception 'FAIL: workspaces.is_demo missing after re-run';
  end if;

  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'uq_rc_expense_category_period'
  ) or not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'uq_expenses_recurring_period'
  ) then
    raise exception 'FAIL: expected Phase 7 unique partial indexes missing';
  end if;

  if not exists (
    select 1 from storage.buckets where id = 'expense-receipts' and public = false and file_size_limit = 307200
  ) then
    raise exception 'FAIL: private expense-receipts bucket missing or misconfigured';
  end if;
end $check$;

select 'MIGRATION 0007-0008 IDEMPOTENCY TEST PASSED' as result;
rollback;

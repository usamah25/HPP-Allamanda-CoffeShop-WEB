-- Allamanda HPP - migration 0013: SECURITY DEFINER privilege hardening & locked search_path
-- Guardrails:
--   - Strictly additive; leaves frozen migrations 0001..0006 and historical 0007..0012 untouched.
--   - Does NOT modify ANY ABC calculation formula, table schema, or golden data.
--   - Fixes Supabase Cloud default-privilege exposure where `ALTER DEFAULT PRIVILEGES ... GRANT EXECUTE
--     ON FUNCTIONS TO anon, authenticated, service_role` left direct EXECUTE grants intact after
--     `REVOKE ALL ... FROM PUBLIC` (Supabase Database Linter 0028, 0029, 0011).

-- ---------------------------------------------------------------- 1. Internal & trigger helpers (no client EXECUTE)
revoke all on function public._assert_workspace_access(uuid, boolean) from public, anon, authenticated;
revoke all on function public._copy_category_default_allocations(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public._sync_category_expense_pool(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public._sync_individual_expense_pool(uuid) from public, anon, authenticated;
revoke all on function public.log_ingredient_price() from public, anon, authenticated;

grant execute on function public._assert_workspace_access(uuid, boolean) to service_role;
grant execute on function public._copy_category_default_allocations(uuid, uuid, uuid) to service_role;
grant execute on function public._sync_category_expense_pool(uuid, uuid, date) to service_role;
grant execute on function public._sync_individual_expense_pool(uuid) to service_role;

-- ---------------------------------------------------------------- 2. User-facing SECURITY DEFINER RPCs (authenticated only, revoke anon)
revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.create_workspace(text) from public, anon;
revoke all on function public.create_workspace_with_initial_data(text) from public, anon;
revoke all on function public.ensure_initial_oct_nov_2026_seed(uuid) from public, anon;
revoke all on function public.ensure_period_capacities(uuid, date) from public, anon;
revoke all on function public.ensure_default_category_allocation(uuid, uuid) from public, anon;
revoke all on function public.ensure_default_product_activity_usage(uuid, uuid) from public, anon;
revoke all on function public.save_calculation(uuid, date, public.pricing_method, numeric) from public, anon;
revoke all on function public.seed_default_expense_categories(uuid) from public, anon;
revoke all on function public.save_expense(jsonb) from public, anon;
revoke all on function public.delete_expense(uuid) from public, anon;
revoke all on function public.apply_recurring_expenses(uuid, date, uuid[]) from public, anon;
revoke all on function public.delete_demo_workspace(uuid) from public, anon;
revoke all on function public.seed_demo_oct_nov_2026(uuid) from public, anon;
revoke all on function public.create_and_seed_demo_oct_nov_2026(text) from public, anon;
revoke all on function public.record_ingredient_purchase(jsonb) from public, anon;
revoke all on function public.delete_ingredient_purchase(uuid) from public, anon;

grant execute on function public.is_member(uuid) to authenticated, service_role;
grant execute on function public.create_workspace(text) to authenticated, service_role;
grant execute on function public.create_workspace_with_initial_data(text) to authenticated, service_role;
grant execute on function public.ensure_initial_oct_nov_2026_seed(uuid) to authenticated, service_role;
grant execute on function public.ensure_period_capacities(uuid, date) to authenticated, service_role;
grant execute on function public.ensure_default_category_allocation(uuid, uuid) to authenticated, service_role;
grant execute on function public.ensure_default_product_activity_usage(uuid, uuid) to authenticated, service_role;
grant execute on function public.save_calculation(uuid, date, public.pricing_method, numeric) to authenticated, service_role;
grant execute on function public.seed_default_expense_categories(uuid) to authenticated, service_role;
grant execute on function public.save_expense(jsonb) to authenticated, service_role;
grant execute on function public.delete_expense(uuid) to authenticated, service_role;
grant execute on function public.apply_recurring_expenses(uuid, date, uuid[]) to authenticated, service_role;
grant execute on function public.delete_demo_workspace(uuid) to authenticated, service_role;
grant execute on function public.seed_demo_oct_nov_2026(uuid) to authenticated, service_role;
grant execute on function public.create_and_seed_demo_oct_nov_2026(text) to authenticated, service_role;
grant execute on function public.record_ingredient_purchase(jsonb) to authenticated, service_role;
grant execute on function public.delete_ingredient_purchase(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- 3. Lock search_path on 0001/0003 functions (zero formula body edits)
alter function public.activity_rates(uuid, date) set search_path = public, pg_temp;
alter function public.hpp_calculate(uuid, date) set search_path = public, pg_temp;
alter function public.price_suggest(numeric, public.pricing_method, numeric, integer) set search_path = public, pg_temp;
alter function public.period_reconciliation(uuid, date) set search_path = public, pg_temp;
alter function public.check_allocation_total() set search_path = public, pg_temp;
alter function public.forbid_update() set search_path = public, pg_temp;
alter function public.forbid_used_ingredient_unit_change() set search_path = public, pg_temp;
alter function public.forbid_price_history_update() set search_path = public, pg_temp;
alter function public.forbid_price_history_delete() set search_path = public, pg_temp;
alter function public.is_member(uuid) set search_path = public, pg_temp;
alter function public.create_workspace(text) set search_path = public, pg_temp;
alter function public.save_calculation(uuid, date, public.pricing_method, numeric) set search_path = public, pg_temp;

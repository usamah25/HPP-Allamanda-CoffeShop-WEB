-- Verifies migration 0006_phase6_history_hardening.sql both on an existing 0001..0005
-- database containing pre-existing calculations rows AND for re-run idempotency.
-- Run: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/migration_0006_upgrade_test.sql (rolls back at the end)
begin;

-- 1. Simulate a pre-0006 database (0001..0005 applied, without 0006 objects yet)
drop trigger if exists trg_calc_no_delete on public.calculations;
drop function if exists public.forbid_calculation_delete();
drop index if exists public.idx_calculations_ws_period_calc_at;
drop index if exists public.idx_calculations_ws_product_period;

-- 2. Seed pre-existing data + calculation snapshot as authenticated member on a 0001..0005 DB
do $seed$
declare
  v_user uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_ws uuid;
  v_ing uuid;
  v_prod uuid;
  v_calc uuid;
begin
  insert into auth.users (id, aud, role, email)
    values (v_user, 'authenticated', 'authenticated', 'upgrade-test@allamanda.test');

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_ws := public.create_workspace('Upgrade 0005->0006 Test WS');
  insert into public.ingredients (workspace_id, name, base_unit, purchase_price, purchase_qty_base)
    values (v_ws, 'Kopi Upgrade', 'g', 300000, 1000) returning id into v_ing;
  insert into public.products (workspace_id, name, yield_qty)
    values (v_ws, 'Espresso Upgrade', 1) returning id into v_prod;
  insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base)
    values (v_ws, v_prod, v_ing, 18);
  v_calc := public.save_calculation(v_prod, '2026-11-01', 'markup', 25);

  reset role;
  perform set_config('app.upgrade_test_calc_id', v_calc::text, true);
end $seed$;

-- 3. Apply 0006 on top of the existing 0001..0005 state with live calculation data
\i supabase/migrations/0006_phase6_history_hardening.sql

-- 4. Re-apply 0006 a second time to verify idempotency
\i supabase/migrations/0006_phase6_history_hardening.sql

-- 5. Verify both indexes exist and pre-existing snapshot is protected against DELETE
do $verify$
declare
  v_cnt integer;
  v_calc uuid := current_setting('app.upgrade_test_calc_id')::uuid;
begin
  select count(*) into v_cnt
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'calculations'
    and indexname in (
      'idx_calculations_ws_period_calc_at',
      'idx_calculations_ws_product_period'
    );
  if v_cnt <> 2 then
    raise exception 'FAIL [upgrade-0006]: expected 2 indexes after upgrade, got %', v_cnt;
  end if;

  begin
    delete from public.calculations where id = v_calc;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: delete pre-existing calculation after 0006 upgrade';
  exception when others then
    if sqlerrm not like '%Riwayat perhitungan tidak boleh dihapus%' then
      raise exception 'FAIL [upgrade-0006]: unexpected error on delete: %', sqlerrm;
    end if;
  end;
end $verify$;

select 'MIGRATION 0006 UPGRADE AND IDEMPOTENCY TEST PASSED' as result;
rollback;

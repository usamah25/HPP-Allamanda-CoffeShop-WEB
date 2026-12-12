-- Complete October & November 2026 Demo Seed verification (FASE 7 — 0009)
-- Verifies counts, exact expense totals, zero sync_gap, ABC reconciliation, chronological
-- price history (Oct vs Nov), immutable official snapshots via save_calculation(),
-- idempotency rejection on non-empty workspace, and safe delete_demo_workspace cleanup.
begin;

do $test$
declare
  u_owner uuid := gen_random_uuid();
  ws_demo uuid;
  res_oct jsonb;
  res_nov jsonb;
  rec_oct jsonb;
  rec_nov jsonb;
  hpp_aren_oct numeric;
  hpp_aren_nov numeric;
  price_aren_oct numeric;
  price_aren_nov numeric;
  v_cnt integer;
  v_err boolean;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (u_owner, 'authenticated', 'authenticated', 'demo-owner@test.local', '{}'::jsonb, '{}'::jsonb, now(), now());

  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Create & seed dedicated Oct-Nov 2026 demo workspace atomically
  ws_demo := public.create_and_seed_demo_oct_nov_2026('Allamanda Kopi — Demo Okt–Nov 2026');

  if not (select is_demo from public.workspaces where id = ws_demo) then
    raise exception 'FAIL [1]: demo workspace is_demo flag not set';
  end if;

  -- 2. Verify master data counts
  if (select count(*) from public.ingredients where workspace_id = ws_demo) <> 13 then
    raise exception 'FAIL [2a]: expected 13 ingredients';
  end if;
  if (select count(*) from public.ingredient_price_history where workspace_id = ws_demo) <> 21 then
    raise exception 'FAIL [2b]: expected 21 append-only price history rows (13 Oct + 8 Nov updates), got %',
      (select count(*) from public.ingredient_price_history where workspace_id = ws_demo);
  end if;
  if (select count(*) from public.products where workspace_id = ws_demo) <> 8 then
    raise exception 'FAIL [2c]: expected 8 menus';
  end if;
  if (select count(*) from public.activities where workspace_id = ws_demo) <> 6 then
    raise exception 'FAIL [2d]: expected 6 ABC activities';
  end if;
  if (select count(*) from public.recurring_expense_templates where workspace_id = ws_demo) <> 8 then
    raise exception 'FAIL [2e]: expected 8 recurring templates';
  end if;
  if (select count(*) from public.calculations where workspace_id = ws_demo) <> 17 then
    raise exception 'FAIL [2f]: expected 17 official snapshots (8 Oct + 8 Nov + 1 Nov revision), got %',
      (select count(*) from public.calculations where workspace_id = ws_demo);
  end if;

  -- 3. Verify all demo expenses are labeled is_estimate=true and '[SIMULASI DEMO]'
  if exists (
    select 1 from public.expenses
     where workspace_id = ws_demo
       and (not is_estimate or coalesce(source_note, '') not like '[SIMULASI DEMO]%')
  ) then
    raise exception 'FAIL [3]: found demo expense without simulation marker';
  end if;

  -- 4. Verify exact OCTOBER 2026 totals & reconciliation
  res_oct := public.expense_period_summary(ws_demo, '2026-10-01');
  if (res_oct->>'transaction_count')::int <> 39
     or (res_oct->>'total_all')::numeric <> 80651000
     or (res_oct->>'total_cash')::numeric <> 79151000
     or (res_oct->>'total_non_cash')::numeric <> 1500000
     or (res_oct->>'abc_eligible_total')::numeric <> 19200000
     or (res_oct->>'period_expense_total')::numeric <> 7695000
     or (res_oct->>'unexpected_expense_total')::numeric <> 550000
     or (res_oct->>'direct_material_total')::numeric <> 53206000 then
    raise exception 'FAIL [4a]: October summary mismatch: %', res_oct;
  end if;

  rec_oct := public.full_cost_reconciliation(ws_demo, '2026-10-01');
  if (rec_oct->>'sync_gap')::numeric <> 0
     or (rec_oct->>'resource_total')::numeric <> 19200000
     or (rec_oct->>'allocated_total')::numeric <> 19200000
     or (rec_oct->>'unallocated_total')::numeric <> 0
     or abs(((rec_oct->>'absorbed_total')::numeric + (rec_oct->>'unused_total')::numeric) - 19200000) > 0.000001 then
    raise exception 'FAIL [4b]: October reconciliation mismatch: %', rec_oct;
  end if;

  -- 5. Verify exact NOVEMBER 2026 totals & reconciliation
  res_nov := public.expense_period_summary(ws_demo, '2026-11-01');
  if (res_nov->>'transaction_count')::int <> 40
     or (res_nov->>'total_all')::numeric <> 90300500
     or (res_nov->>'total_cash')::numeric <> 88800500
     or (res_nov->>'total_non_cash')::numeric <> 1500000
     or (res_nov->>'abc_eligible_total')::numeric <> 20270000
     or (res_nov->>'period_expense_total')::numeric <> 7745000
     or (res_nov->>'unexpected_expense_total')::numeric <> 1095000
     or (res_nov->>'direct_material_total')::numeric <> 61190500 then
    raise exception 'FAIL [5a]: November summary mismatch: %', res_nov;
  end if;

  rec_nov := public.full_cost_reconciliation(ws_demo, '2026-11-01');
  if (rec_nov->>'sync_gap')::numeric <> 0
     or (rec_nov->>'resource_total')::numeric <> 20270000
     or (rec_nov->>'allocated_total')::numeric <> 20270000
     or (rec_nov->>'unallocated_total')::numeric <> 0
     or abs(((rec_nov->>'absorbed_total')::numeric + (rec_nov->>'unused_total')::numeric) - 20270000) > 0.000001 then
    raise exception 'FAIL [5b]: November reconciliation mismatch: %', rec_nov;
  end if;

  -- 6. Verify chronological snapshots froze Oct HPP (~13657.19 -> 27500) < Nov HPP (~14440.01 -> 29000)
  select unit_cost, suggested_price into hpp_aren_oct, price_aren_oct
    from public.calculations
   where workspace_id = ws_demo and product_name = 'Es Kopi Gula Aren' and period = '2026-10-01'
   limit 1;

  select unit_cost, suggested_price into hpp_aren_nov, price_aren_nov
    from public.calculations
   where workspace_id = ws_demo and product_name = 'Es Kopi Gula Aren' and period = '2026-11-01' and pricing_method = 'margin'
   limit 1;

  if abs(hpp_aren_oct - 13657.19) > 0.02 or price_aren_oct <> 27500 then
    raise exception 'FAIL [6a]: Oct Es Kopi snapshot mismatch (hpp=%, price=%)', hpp_aren_oct, price_aren_oct;
  end if;
  if abs(hpp_aren_nov - 14440.01) > 0.02 or price_aren_nov <> 29000 then
    raise exception 'FAIL [6b]: Nov Es Kopi snapshot mismatch (hpp=%, price=%)', hpp_aren_nov, price_aren_nov;
  end if;

  -- 7. Idempotency / non-overwrite guard: calling seed_demo_oct_nov_2026 again MUST fail
  v_err := false;
  begin
    perform public.seed_demo_oct_nov_2026(ws_demo);
  exception when others then
    v_err := sqlerrm like '%Workspace tidak kosong%';
  end;
  if not v_err then
    raise exception 'FAIL [7]: re-seeding non-empty workspace should fail loudly';
  end if;

  -- 8. Safe reset: delete_demo_workspace cascades everything cleanly with 0 orphans
  perform public.delete_demo_workspace(ws_demo);
  reset role;
  select count(*) into v_cnt from public.calculations where workspace_id = ws_demo;
  if v_cnt <> 0 then
    raise exception 'FAIL [8a]: orphan calculations after demo reset: %', v_cnt;
  end if;
  select count(*) into v_cnt from public.expenses where workspace_id = ws_demo;
  if v_cnt <> 0 then
    raise exception 'FAIL [8b]: orphan expenses after demo reset: %', v_cnt;
  end if;
  select count(*) into v_cnt from public.ingredient_price_history where workspace_id = ws_demo;
  if v_cnt <> 0 then
    raise exception 'FAIL [8c]: orphan price history after demo reset: %', v_cnt;
  end if;
end $test$;

select 'ALL OCT-NOV 2026 DEMO SEED & RESET TESTS PASSED' as result;
rollback;

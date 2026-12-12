-- RLS, immutability, and composite-FK test suite for Allamanda HPP.
-- Run: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql   (rolls back at the end)
begin;

do $test$
declare
  u_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  u_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  ws_a uuid; ws_b uuid;
  cat_a uuid; cat_b uuid;
  ing_a uuid; ing_b uuid;
  ing_a_unused uuid;
  prod_a uuid; prod_b uuid;
  act_a uuid; act_b uuid;
  rc_a uuid; rc_b uuid;
  rc_a2 uuid;
  calc_a uuid;
  v_calc jsonb;
  v_recon jsonb;
  v_snap_before jsonb;
  v_snap_after jsonb;
  v_cnt integer;
  v_cnt_before integer;
  v_unit_before numeric;
  v_unit_after numeric;
  v_created_by uuid;
  v_tbl text;
  v_tables text[] := array[
    'ingredient_categories','ingredients','ingredient_price_history','products',
    'recipe_items','activities','resource_costs','resource_allocations',
    'activity_capacity','product_activity_usage','production_volumes','calculations'
  ];
begin
  -- Create two auth users (compatible with real Supabase auth.users)
  insert into auth.users (id, aud, role, email)
  values (u_a, 'authenticated', 'authenticated', 'owner-a@allamanda.test'),
         (u_b, 'authenticated', 'authenticated', 'owner-b@allamanda.test');

  -- ================================================================
  -- 1. WORKSPACE MEMBER CAN READ AND WRITE THEIR OWN DATA
  -- ================================================================
  perform set_config('request.jwt.claim.sub', u_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Reject blank workspace name in create_workspace
  begin
    perform public.create_workspace('   ');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: blank workspace name';
  exception when others then
    if sqlerrm not like '%Nama usaha wajib diisi%' then
      raise exception 'FAIL [1]: unexpected error for blank workspace name: %', sqlerrm;
    end if;
  end;

  ws_a := public.create_workspace('Allamanda Test A');
  select count(*) into v_cnt from public.workspaces where id = ws_a;
  if v_cnt <> 1 then raise exception 'FAIL [1]: member cannot read own workspace'; end if;

  select count(*) into v_cnt from public.workspace_members where workspace_id = ws_a and user_id = u_a and role = 'owner';
  if v_cnt <> 1 then raise exception 'FAIL [1]: creator is not owner in workspace_members'; end if;

  insert into public.ingredient_categories (workspace_id, name) values (ws_a, 'Kopi') returning id into cat_a;
  insert into public.ingredients (workspace_id, category_id, name, base_unit, purchase_price, purchase_qty_base, waste_pct)
    values (ws_a, cat_a, 'Kopi Arabika', 'g', 300000, 1000, 0) returning id into ing_a;

  -- Trigger must have logged initial price history
  select count(*) into v_cnt from public.ingredient_price_history where workspace_id = ws_a and ingredient_id = ing_a;
  if v_cnt <> 1 then raise exception 'FAIL [1]: price history trigger did not log insert (count=%)', v_cnt; end if;

  -- Update price and verify second history record, then restore
  update public.ingredients set purchase_price = 320000 where id = ing_a;
  select count(*) into v_cnt from public.ingredient_price_history where workspace_id = ws_a and ingredient_id = ing_a;
  if v_cnt <> 2 then raise exception 'FAIL [1]: price history trigger did not log price change (count=%)', v_cnt; end if;
  update public.ingredients set purchase_price = 300000 where id = ing_a;

  insert into public.products (workspace_id, name, yield_qty) values (ws_a, 'Espresso A', 1) returning id into prod_a;
  insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values (ws_a, prod_a, ing_a, 18);
  insert into public.activities (workspace_id, name, cost_class, driver_name)
    values (ws_a, 'Mesin kopi', 'overhead', 'shot') returning id into act_a;
  insert into public.resource_costs (workspace_id, period, name, amount)
    values (ws_a, '2026-11-01', 'Listrik', 350000) returning id into rc_a;
  insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
    values (ws_a, rc_a, act_a, 100);
  set constraints all immediate;

  insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty)
    values (ws_a, act_a, '2026-11-01', 8750);
  insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch)
    values (ws_a, prod_a, act_a, 1);
  insert into public.production_volumes (workspace_id, product_id, period, units_produced)
    values (ws_a, prod_a, '2026-11-01', 7500);

  -- Member can run calculation RPCs & save server-side history
  v_calc := public.hpp_calculate(prod_a, '2026-11-01');
  if abs((v_calc->>'unit_cost')::numeric - 5440) > 0.000001 then
    raise exception 'FAIL [1]: unexpected hpp_calculate unit_cost=%', v_calc->>'unit_cost';
  end if;

  v_recon := public.period_reconciliation(ws_a, '2026-11-01');
  if abs((v_recon->>'resource_total')::numeric - 350000) > 0.000001 then
    raise exception 'FAIL [1]: unexpected reconciliation resource_total=%', v_recon->>'resource_total';
  end if;

  -- Check absorb_all mode has no false capacity warning when consumed (7500) <= capacity (8750)
  update public.workspaces set capacity_mode = 'absorb_all' where id = ws_a;
  v_calc := public.hpp_calculate(prod_a, '2026-11-01');
  if jsonb_array_length(v_calc->'warnings') <> 0 then
    raise exception 'FAIL [1]: false warning emitted in absorb_all mode: %', v_calc->'warnings';
  end if;
  update public.workspaces set capacity_mode = 'capacity' where id = ws_a;

  calc_a := public.save_calculation(prod_a, '2026-11-01', 'markup', 25);
  select unit_cost, created_by into v_unit_before, v_created_by from public.calculations where id = calc_a;
  if v_unit_before is null or abs(v_unit_before - 5440) > 0.000001 then
    raise exception 'FAIL [1]: member cannot read saved calculation';
  end if;
  if v_created_by is distinct from u_a then
    raise exception 'FAIL [1]: saved calculation created_by mismatch (actual=% expected=%)', v_created_by, u_a;
  end if;

  -- Member can access own workspace folder in storage.objects
  insert into storage.objects (bucket_id, name) values ('product-photos', ws_a::text || '/' || prod_a::text || '.jpg');
  select count(*) into v_cnt from storage.objects where bucket_id = 'product-photos' and name like ws_a::text || '/%';
  if v_cnt <> 1 then raise exception 'FAIL [1]: member cannot read own product photo'; end if;

  -- Non-UUID storage path must fail cleanly as RLS violation, not 22P02 invalid uuid syntax
  begin
    insert into storage.objects (bucket_id, name) values ('product-photos', 'not-a-uuid/photo.jpg');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-uuid storage path';
  exception
    when insufficient_privilege then null;
    when others then
      raise exception 'FAIL [1]: non-uuid storage path raised unexpected error [%]: %', sqlstate, sqlerrm;
  end;

  -- Create workspace B for user B (to act as authenticated non-member of A)
  reset role;
  perform set_config('request.jwt.claim.sub', u_b::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  ws_b := public.create_workspace('Kedai B');
  insert into public.ingredient_categories (workspace_id, name) values (ws_b, 'Susu') returning id into cat_b;
  insert into public.ingredients (workspace_id, category_id, name, base_unit, purchase_price, purchase_qty_base)
    values (ws_b, cat_b, 'Susu B', 'ml', 20000, 1000) returning id into ing_b;
  insert into public.products (workspace_id, name, yield_qty) values (ws_b, 'Latte B', 1) returning id into prod_b;
  insert into public.activities (workspace_id, name, cost_class, driver_name)
    values (ws_b, 'Aktivitas B', 'labor', 'menit') returning id into act_b;
  insert into public.resource_costs (workspace_id, period, name, amount)
    values (ws_b, '2026-11-01', 'Gaji B', 1000000) returning id into rc_b;
  insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
    values (ws_b, rc_b, act_b, 100);
  set constraints all immediate;

  -- ================================================================
  -- 2. NON-MEMBER SEES ZERO ROWS AND CANNOT MUTATE / CALCULATE WS A
  -- ================================================================
  select count(*) into v_cnt from public.workspaces where id = ws_a;
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member can see workspace A'; end if;

  select count(*) into v_cnt from public.workspace_members where workspace_id = ws_a;
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member can see workspace A members'; end if;

  foreach v_tbl in array v_tables loop
    execute format('select count(*) from public.%I where workspace_id = $1', v_tbl) into v_cnt using ws_a;
    if v_cnt <> 0 then
      raise exception 'FAIL [2]: non-member saw % rows in table % for workspace A', v_cnt, v_tbl;
    end if;
  end loop;

  select count(*) into v_cnt from storage.objects where bucket_id = 'product-photos' and name like ws_a::text || '/%';
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member can see workspace A storage objects'; end if;

  -- Non-member cannot INSERT into workspace A
  begin
    insert into public.ingredients (workspace_id, name, base_unit, purchase_price, purchase_qty_base)
      values (ws_a, 'Injected', 'g', 1000, 100);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member insert into ingredients';
  exception
    when insufficient_privilege then null;
    when others then raise exception 'FAIL [2]: unexpected error on non-member insert: %', sqlerrm;
  end;

  -- Non-member cannot INSERT into workspace A storage bucket path
  begin
    insert into storage.objects (bucket_id, name) values ('product-photos', ws_a::text || '/evil.jpg');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member storage insert';
  exception
    when insufficient_privilege then null;
    when others then raise exception 'FAIL [2]: unexpected error on non-member storage insert: %', sqlerrm;
  end;

  -- Non-member UPDATE/DELETE against workspace A affects 0 rows
  update public.ingredients set purchase_price = 1 where id = ing_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member updated workspace A ingredient'; end if;

  delete from public.products where id = prod_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member deleted workspace A product'; end if;

  update public.workspaces set name = 'Hacked' where id = ws_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL [2]: non-member updated workspace A'; end if;

  -- Non-member RPC calls against workspace A must fail
  begin
    perform public.hpp_calculate(prod_a, '2026-11-01');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member hpp_calculate';
  exception when others then
    if sqlerrm not like '%tidak ditemukan atau tidak ada akses%' then
      raise exception 'FAIL [2]: wrong error on non-member hpp_calculate: %', sqlerrm;
    end if;
  end;

  begin
    perform public.save_calculation(prod_a, '2026-11-01', 'markup', 25);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member save_calculation';
  exception when others then
    if sqlerrm not like '%tidak ditemukan atau tidak ada akses%' then
      raise exception 'FAIL [2]: wrong error on non-member save_calculation: %', sqlerrm;
    end if;
  end;

  -- Anonymous (unauthenticated) role sees 0 rows everywhere and cannot create workspace
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;

  select count(*) into v_cnt from public.workspaces;
  if v_cnt <> 0 then raise exception 'FAIL [2]: anon can see workspaces'; end if;
  foreach v_tbl in array v_tables loop
    execute format('select count(*) from public.%I', v_tbl) into v_cnt;
    if v_cnt <> 0 then raise exception 'FAIL [2]: anon saw % rows in %', v_cnt, v_tbl; end if;
  end loop;
  begin
    perform public.create_workspace('Anon WS');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: anon create_workspace';
  exception when others then
    if sqlerrm not like '%not authenticated%' and sqlerrm not like '%permission denied%' then
      raise exception 'FAIL [2]: wrong error on anon create_workspace: %', sqlerrm;
    end if;
  end;

  begin
    perform public.save_calculation(prod_a, '2026-11-01', 'markup', 25);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: anon save_calculation';
  exception when others then
    if sqlerrm not like '%not authenticated%' and sqlerrm not like '%permission denied%' then
      raise exception 'FAIL [2]: wrong error on anon save_calculation: %', sqlerrm;
    end if;
  end;

  -- ================================================================
  -- 3. NO UPDATE ON CALCULATIONS & NO DIRECT CLIENT INSERT
  -- ================================================================
  reset role;
  perform set_config('request.jwt.claim.sub', u_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Member UPDATE on calculations must affect 0 rows (no UPDATE policy) and leave value intact
  update public.calculations set unit_cost = 1 where id = calc_a;
  get diagnostics v_cnt = row_count;
  select unit_cost into v_unit_after from public.calculations where id = calc_a;
  if v_cnt <> 0 or v_unit_after <> v_unit_before then
    raise exception 'FAIL [3]: member managed to UPDATE calculations (rows=%, after=%)', v_cnt, v_unit_after;
  end if;

  -- Member DELETE on calculations must be rejected (0 rows deleted, history remains intact)
  delete from public.calculations where id = calc_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL [3]: member managed to DELETE calculations (rows=%)', v_cnt;
  end if;
  select count(*) into v_cnt from public.calculations where id = calc_a;
  if v_cnt <> 1 then
    raise exception 'FAIL [3]: calculation row disappeared after member DELETE attempt';
  end if;

  -- ================================================================
  -- 3b. ESTIMATE / ACTUAL METADATA CONSTRAINTS (0002_estimate_metadata)
  -- ================================================================
  -- is_estimate = false with NULL or blank source_note MUST be rejected on all 5 tables
  begin
    update public.ingredients set is_estimate = false, source_note = null where id = ing_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: ingredients actual without source_note';
  exception when check_violation then null; end;

  begin
    update public.ingredients set is_estimate = false, source_note = '   ' where id = ing_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: ingredients actual with blank source_note';
  exception when check_violation then null; end;

  update public.ingredients set is_estimate = false, source_note = 'Nota Kopi Jaya 03/11/2026' where id = ing_a;

  begin
    update public.resource_costs set is_estimate = false, source_note = '' where id = rc_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: resource_costs actual without source_note';
  exception when check_violation then null; end;
  update public.resource_costs set is_estimate = false, source_note = 'Tagihan PLN Nov 2026' where id = rc_a;

  begin
    update public.activity_capacity set is_estimate = false, source_note = null where activity_id = act_a and period = '2026-11-01';
    raise exception 'EXPECTED_ERROR_NOT_RAISED: activity_capacity actual without source_note';
  exception when check_violation then null; end;
  update public.activity_capacity set is_estimate = false, source_note = 'Log mesin espresso Nov 2026' where activity_id = act_a and period = '2026-11-01';

  begin
    update public.product_activity_usage set is_estimate = false, source_note = '  ' where product_id = prod_a and activity_id = act_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: product_activity_usage actual without source_note';
  exception when check_violation then null; end;
  update public.product_activity_usage set is_estimate = false, source_note = 'Stopwatch 10 gelas' where product_id = prod_a and activity_id = act_a;

  begin
    update public.production_volumes set is_estimate = false, source_note = null where product_id = prod_a and period = '2026-11-01';
    raise exception 'EXPECTED_ERROR_NOT_RAISED: production_volumes actual without source_note';
  exception when check_violation then null; end;
  update public.production_volumes set is_estimate = false, source_note = 'Rekap harian Nov 2026' where product_id = prod_a and period = '2026-11-01';

  -- Member direct INSERT into calculations must be rejected (must go through save_calculation RPC)
  begin
    insert into public.calculations (
      workspace_id, product_id, product_name, period, yield_qty, material_cost, labor_cost,
      overhead_cost, total_cost, unit_cost, capacity_mode, pricing_method, pricing_percent,
      suggested_price, formula_version, snapshot)
    values (
      ws_a, prod_a, 'Fake', '2026-11-01', 1, 1, 0, 0, 1, 1, 'capacity', 'markup', 10, 2, 1, '{}'::jsonb);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: direct client insert into calculations';
  exception
    when insufficient_privilege then null;
    when others then
      raise exception 'FAIL [3]: direct client insert into calculations raised unexpected error [%]: %', sqlstate, sqlerrm;
  end;

  -- Even bypassing RLS (table owner), trigger forbids UPDATE on calculations
  reset role;
  begin
    update public.calculations set unit_cost = 1 where id = calc_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: superuser update calculations';
  exception when others then
    if sqlerrm not like '%tidak boleh diubah%' then
      raise exception 'FAIL [3]: trigger did not forbid UPDATE on calculations: %', sqlerrm;
    end if;
  end;

  -- ================================================================
  -- 4. COMPOSITE FOREIGN KEYS REJECT CROSS-WORKSPACE REFERENCES
  -- ================================================================
  -- 4a. recipe_items (ws_a product -> ws_b ingredient, and ws_b product -> ws_a ingredient)
  begin
    insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values (ws_a, prod_a, ing_b, 10);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: recipe_items cross-ws ingredient';
  exception when foreign_key_violation then null; end;

  begin
    insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values (ws_a, prod_b, ing_a, 10);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: recipe_items cross-ws product';
  exception when foreign_key_violation then null; end;

  -- 4b. resource_allocations (ws_a resource -> ws_b activity, and ws_b resource -> ws_a activity)
  insert into public.resource_costs (workspace_id, period, name, amount)
    values (ws_a, '2026-12-01', 'Listrik Des', 100000) returning id into rc_a2;
  begin
    insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
      values (ws_a, rc_a2, act_b, 100);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: resource_allocations cross-ws activity';
  exception when foreign_key_violation then null; end;

  begin
    insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
      values (ws_a, rc_b, act_a, 100);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: resource_allocations cross-ws resource_cost';
  exception when foreign_key_violation then null; end;

  -- 4c. activity_capacity (ws_a -> ws_b activity)
  begin
    insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty)
      values (ws_a, act_b, '2026-12-01', 1000);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: activity_capacity cross-ws activity';
  exception when foreign_key_violation then null; end;

  -- 4d. product_activity_usage (ws_a product -> ws_b activity, and ws_b product -> ws_a activity)
  begin
    insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch)
      values (ws_a, prod_a, act_b, 1);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: product_activity_usage cross-ws activity';
  exception when foreign_key_violation then null; end;

  begin
    insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch)
      values (ws_a, prod_b, act_a, 1);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: product_activity_usage cross-ws product';
  exception when foreign_key_violation then null; end;

  -- 4e. production_volumes (ws_a -> ws_b product)
  begin
    insert into public.production_volumes (workspace_id, product_id, period, units_produced)
      values (ws_a, prod_b, '2026-12-01', 500);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: production_volumes cross-ws product';
  exception when foreign_key_violation then null; end;

  -- 4f. ingredients.category_id (ws_a -> ws_b category)
  begin
    insert into public.ingredients (workspace_id, category_id, name, base_unit, purchase_price, purchase_qty_base)
      values (ws_a, cat_b, 'Cross Cat Ing', 'g', 1000, 100);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: ingredients cross-ws category_id';
  exception when foreign_key_violation then null; end;

  -- 4g. ingredient_price_history.ingredient_id (ws_a -> ws_b ingredient)
  begin
    insert into public.ingredient_price_history (workspace_id, ingredient_id, purchase_price, purchase_qty_base)
      values (ws_a, ing_b, 1000, 100);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: ingredient_price_history cross-ws ingredient_id';
  exception when foreign_key_violation then null; end;

  -- 4h. calculations.product_id (ws_a -> ws_b product)
  begin
    insert into public.calculations (
      workspace_id, product_id, product_name, period, yield_qty, material_cost, labor_cost,
      overhead_cost, total_cost, unit_cost, capacity_mode, pricing_method, pricing_percent,
      suggested_price, formula_version, snapshot)
    values (
      ws_a, prod_b, 'Cross Prod', '2026-11-01', 1, 1, 0, 0, 1, 1, 'capacity', 'markup', 10, 2, 1, '{}'::jsonb);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: calculations cross-ws product_id';
  exception when foreign_key_violation then null; end;

  -- 4i. Verify ON DELETE SET NULL on single column preserves workspace_id when deleting category
  delete from public.ingredient_categories where id = cat_a;
  select count(*) into v_cnt from public.ingredients where id = ing_a and category_id is null and workspace_id = ws_a;
  if v_cnt <> 1 then
    raise exception 'FAIL [4]: deleting category did not cleanly null ingredients.category_id';
  end if;

  -- 4j. Verify deferred trigger catches UPDATE changing resource_cost_id (leaving old parent != 100%)
  begin
    update public.resource_allocations set resource_cost_id = rc_a2 where resource_cost_id = rc_a and activity_id = act_a;
    set constraints all immediate;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: reparenting resource_allocation left old parent at 0 percent';
  exception when others then
    if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%tepat 100 persen%' then
      raise exception 'FAIL [4j]: unexpected error on reparenting resource_allocation: %', sqlerrm;
    end if;
  end;

  -- ================================================================
  -- 5. CATALOG HARDENING, APPEND-ONLY PRICE HISTORY & SNAPSHOT SAFETY (0003)
  -- ================================================================
  -- Switch back to authenticated member u_a
  perform set_config('request.jwt.claim.sub', u_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 5a. Complete price history trigger on all 5 tracked columns (using IS DISTINCT FROM)
  select count(*) into v_cnt_before from public.ingredient_price_history where ingredient_id = ing_a;
  -- purchased_at change
  update public.ingredients set purchased_at = '2026-11-15' where id = ing_a;
  -- source_note change
  update public.ingredients set source_note = 'Nota Kopi Jaya 15/11/2026' where id = ing_a;
  -- is_estimate + source_note -> NULL change
  update public.ingredients set is_estimate = true, source_note = null where id = ing_a;
  -- purchase_qty_base change
  update public.ingredients set purchase_qty_base = 500 where id = ing_a;
  select count(*) into v_cnt from public.ingredient_price_history where ingredient_id = ing_a;
  if v_cnt <> v_cnt_before + 4 then
    raise exception 'FAIL [5a]: expected % price history rows after 4 tracked updates, got %', v_cnt_before + 4, v_cnt;
  end if;

  -- Unrelated column update (name / is_archived) must NOT append duplicate history row
  update public.ingredients set name = 'Kopi Arabika Premium', is_archived = true where id = ing_a;
  select count(*) into v_cnt from public.ingredient_price_history where ingredient_id = ing_a;
  if v_cnt <> v_cnt_before + 4 then
    raise exception 'FAIL [5a]: unrelated update unexpectedly logged price history (count=%)', v_cnt;
  end if;
  update public.ingredients set is_archived = false where id = ing_a;

  -- Member cannot forge INSERT, UPDATE, or DELETE on ingredient_price_history
  begin
    insert into public.ingredient_price_history (workspace_id, ingredient_id, purchase_price, purchase_qty_base)
      values (ws_a, ing_a, 1, 1);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: client direct insert ingredient_price_history';
  exception
    when insufficient_privilege then null;
    when others then raise exception 'FAIL [5a]: unexpected error on client price history insert: %', sqlerrm;
  end;

  update public.ingredient_price_history set purchase_price = 1 where ingredient_id = ing_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL [5a]: member updated ingredient_price_history'; end if;

  delete from public.ingredient_price_history where ingredient_id = ing_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL [5a]: member deleted ingredient_price_history'; end if;

  -- 5b. Ingredient with price history (even when unused in recipes) cannot be permanently deleted
  insert into public.ingredients (workspace_id, name, base_unit, purchase_price, purchase_qty_base)
    values (ws_a, 'Bahan Baru Uji', 'g', 10000, 500) returning id into ing_a_unused;
  begin
    delete from public.ingredients where id = ing_a_unused;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: delete ingredient with price history';
  exception when foreign_key_violation then null; end;

  -- Archiving works cleanly and preserves price history
  update public.ingredients set is_archived = true where id = ing_a_unused;
  select count(*) into v_cnt from public.ingredient_price_history where ingredient_id = ing_a_unused;
  if v_cnt <> 1 then raise exception 'FAIL [5b]: price history missing after archive'; end if;

  -- 5c. base_unit cannot change if ingredient is used in recipe_items; allowed if unused
  begin
    update public.ingredients set base_unit = 'ml' where id = ing_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: change base_unit of used ingredient';
  exception when others then
    if sqlerrm not like '%Satuan dasar bahan tidak dapat diubah%' then
      raise exception 'FAIL [5c]: wrong error on base_unit change: %', sqlerrm;
    end if;
  end;
  update public.ingredients set base_unit = 'ml' where id = ing_a_unused;

  -- 5d. Non-blank CHECK constraints
  begin
    insert into public.ingredient_categories (workspace_id, name) values (ws_a, '   ');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: blank category name';
  exception when check_violation then null; end;

  begin
    insert into public.products (workspace_id, name, yield_qty, yield_label) values (ws_a, '   ', 1, 'gelas');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: blank product name';
  exception when check_violation then null; end;

  begin
    insert into public.products (workspace_id, name, yield_qty, yield_label) values (ws_a, 'Menu Uji', 1, '  ');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: blank yield_label';
  exception when check_violation then null; end;

  -- 5e. Snapshot immutability under ingredient, product, and recipe mutations + no DELETE on calculated product
  select unit_cost, snapshot into v_unit_before, v_snap_before from public.calculations where id = calc_a;

  update public.ingredients set purchase_price = 999999, waste_pct = 0.2 where id = ing_a;
  update public.products set name = 'Espresso A Baru', yield_qty = 5 where id = prod_a;
  update public.recipe_items set qty_base = 99 where product_id = prod_a and ingredient_id = ing_a;

  select unit_cost, snapshot into v_unit_after, v_snap_after from public.calculations where id = calc_a;
  if v_unit_after <> v_unit_before or v_snap_after <> v_snap_before then
    raise exception 'FAIL [5e]: historical calculation snapshot changed after operational edits';
  end if;

  -- Deleting a product with calculation history is blocked; deactivation succeeds
  begin
    delete from public.products where id = prod_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: delete product with calculation history';
  exception when others then
    if sqlerrm not like '%tidak boleh diubah%' then
      raise exception 'FAIL [5e]: unexpected error deleting calculated product: %', sqlerrm;
    end if;
  end;
  update public.products set is_active = false where id = prod_a;

  -- Trigger-level immutability on ingredient_price_history even when bypassing RLS
  reset role;
  begin
    update public.ingredient_price_history set purchase_price = 1 where ingredient_id = ing_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: superuser update ingredient_price_history';
  exception when others then
    if sqlerrm not like '%tidak boleh diubah%' then
      raise exception 'FAIL [5a]: trigger did not block UPDATE on ingredient_price_history: %', sqlerrm;
    end if;
  end;

  begin
    delete from public.ingredient_price_history where ingredient_id = ing_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: superuser delete ingredient_price_history';
  exception when others then
    if sqlerrm not like '%tidak boleh dihapus%' then
      raise exception 'FAIL [5a]: trigger did not block DELETE on ingredient_price_history: %', sqlerrm;
    end if;
  end;

  -- Verify storage bucket limits on product-photos
  select count(*) into v_cnt
  from storage.buckets
  where id = 'product-photos'
    and file_size_limit = 307200
    and allowed_mime_types = array['image/webp', 'image/jpeg'];
  if v_cnt <> 1 then
    raise exception 'FAIL [5]: product-photos bucket limits not configured as expected';
  end if;

  -- ================================================================
  -- 6. PHASE 6 HISTORY HARDENING (0006): INDEXES, DELETE GUARD,
  --    ADMIN VS OWNER ROUNDING STEP & SAME-PERIOD REVISIONS
  -- ================================================================
  -- 6a. Verify composite indexes from 0006 exist on public.calculations
  select count(*) into v_cnt
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'calculations'
    and indexname in (
      'idx_calculations_ws_period_calc_at',
      'idx_calculations_ws_product_period'
    );
  if v_cnt <> 2 then
    raise exception 'FAIL [6a]: expected 2 Phase 6 calculation indexes, found %', v_cnt;
  end if;

  -- 6b. Defense-in-depth trigger blocks DELETE on calculations even when bypassing RLS
  begin
    delete from public.calculations where id = calc_a;
    raise exception 'EXPECTED_ERROR_NOT_RAISED: superuser delete calculations';
  exception when others then
    if sqlerrm not like '%Riwayat perhitungan tidak boleh dihapus%' then
      raise exception 'FAIL [6b]: trg_calc_no_delete did not block DELETE: %', sqlerrm;
    end if;
  end;

  -- 6c. Add an admin member to ws_a; verify admin can read & save revisions,
  --     but CANNOT update workspaces.rounding_step (owner-only RLS)
  declare
    u_admin uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    calc_a_rev2 uuid;
    calc_a_step500 uuid;
    v_step integer;
    v_price_saved numeric;
    v_price_expected numeric;
    v_unit_rev2 numeric;
    v_ws_tmp uuid;
    v_prod_tmp uuid;
    v_ing_tmp uuid;
  begin
    insert into auth.users (id, aud, role, email)
    values (u_admin, 'authenticated', 'authenticated', 'admin-a@allamanda.test');

    insert into public.workspace_members (workspace_id, user_id, role)
    values (ws_a, u_admin, 'admin');

    -- Restore prod_a active so admin & owner can run save_calculation cleanly
    update public.products set is_active = true where id = prod_a;

    -- Switch to admin user
    perform set_config('request.jwt.claim.sub', u_admin::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', u_admin::text, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- Admin CANNOT change workspace rounding_step (0 rows updated by RLS workspaces_update)
    update public.workspaces set rounding_step = 500 where id = ws_a;
    get diagnostics v_cnt = row_count;
    select rounding_step into v_step from public.workspaces where id = ws_a;
    if v_cnt <> 0 or v_step <> 1 then
      raise exception 'FAIL [6c]: admin managed to update rounding_step (rows=%, step=%)', v_cnt, v_step;
    end if;

    -- Admin CAN read existing history and save a new same-period revision (immutable, no overwrite)
    calc_a_rev2 := public.save_calculation(prod_a, '2026-11-01', 'markup', 30);
    if calc_a_rev2 is null or calc_a_rev2 = calc_a then
      raise exception 'FAIL [6c]: revision did not create a distinct calculation row';
    end if;

    select count(*) into v_cnt
      from public.calculations
     where workspace_id = ws_a and product_id = prod_a and period = '2026-11-01';
    if v_cnt <> 2 then
      raise exception 'FAIL [6c]: expected 2 same-period revisions, found %', v_cnt;
    end if;

    -- Original snapshot calc_a remains untouched
    select unit_cost into v_unit_rev2 from public.calculations where id = calc_a;
    if v_unit_rev2 <> v_unit_before then
      raise exception 'FAIL [6c]: original snapshot changed after saving revision';
    end if;

    -- Admin still cannot directly DELETE or UPDATE calculations
    delete from public.calculations where id = calc_a_rev2;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then
      raise exception 'FAIL [6c]: admin managed to DELETE calculation';
    end if;

    -- Switch to owner u_a: owner CAN update rounding_step to 500, and save_calculation uses it
    reset role;
    perform set_config('request.jwt.claim.sub', u_a::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;

    update public.workspaces set rounding_step = 500 where id = ws_a;
    select rounding_step into v_step from public.workspaces where id = ws_a;
    if v_step <> 500 then
      raise exception 'FAIL [6d]: owner could not update rounding_step (step=%)', v_step;
    end if;

    calc_a_step500 := public.save_calculation(prod_a, '2026-11-01', 'margin', 55);
    select suggested_price, (public.price_suggest(unit_cost, 'margin', 55, 500)->>'suggested_price')::numeric
      into v_price_saved, v_price_expected
      from public.calculations
     where id = calc_a_step500;
    if v_price_saved is null or v_price_saved <> v_price_expected then
      raise exception 'FAIL [6d]: save_calculation rounding_step=500 mismatch (saved=%, expected=%)', v_price_saved, v_price_expected;
    end if;

    -- 6e. Whole-workspace ON DELETE CASCADE still succeeds cleanly with trg_calc_no_delete
    -- Create v_ws_tmp as authenticated owner u_a so save_calculation enforces full member auth.
    v_ws_tmp := public.create_workspace('Cascade Test WS');
    insert into public.ingredients (workspace_id, name, base_unit, purchase_price, purchase_qty_base)
      values (v_ws_tmp, 'Kopi Tmp', 'g', 100000, 1000) returning id into v_ing_tmp;
    insert into public.products (workspace_id, name, yield_qty)
      values (v_ws_tmp, 'Menu Tmp', 1) returning id into v_prod_tmp;
    insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base)
      values (v_ws_tmp, v_prod_tmp, v_ing_tmp, 10);
    perform public.save_calculation(v_prod_tmp, '2026-11-01', 'markup', 25);

    reset role;
    delete from public.workspaces where id = v_ws_tmp;
    select count(*) into v_cnt from public.calculations where workspace_id = v_ws_tmp;
    if v_cnt <> 0 then
      raise exception 'FAIL [6e]: workspace cascade delete left orphan calculations (%)', v_cnt;
    end if;

    -- 6f. Internal SECURITY DEFINER helpers and anon RPC execution remain revoked (0013)
    if exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.prosecdef
         and has_function_privilege('anon', p.oid, 'EXECUTE')
    ) then
      raise exception 'FAIL [6f]: anon can still execute a SECURITY DEFINER function';
    end if;

    if exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in (
           '_assert_workspace_access',
           '_copy_category_default_allocations',
           '_sync_category_expense_pool',
           '_sync_individual_expense_pool',
           'log_ingredient_price'
         )
         and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    ) then
      raise exception 'FAIL [6f]: authenticated can directly execute internal helper function';
    end if;

    if exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proconfig is null
    ) then
      raise exception 'FAIL [6f]: public function found with mutable search_path';
    end if;
  end;
end $test$;

select 'ALL RLS AND COMPOSITE FK TESTS PASSED' as result;
rollback;

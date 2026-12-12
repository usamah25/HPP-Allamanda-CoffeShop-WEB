-- Data entry support, readiness consistency, atomic allocation, recipe preview, and demo seed tests (0004 & 0005).
-- Run: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/data_entry_test.sql   (rolls back at the end)
begin;

create function pg_temp.chk(label text, got numeric, want numeric) returns void language plpgsql as $f$
begin
  if got is null or abs(got - want) > 0.000001 then
    raise exception 'FAIL [%]: got %, want %', label, got, want;
  end if;
end $f$;

create function pg_temp.step_status(v jsonb, k text) returns text language sql as $f$
  select s->>'status' from jsonb_array_elements(v->'steps') s where s->>'key' = k
$f$;

create function pg_temp.step_detail(v jsonb, k text) returns text language sql as $f$
  select s->>'detail' from jsonb_array_elements(v->'steps') s where s->>'key' = k
$f$;

do $test$
declare
  u_a uuid := '11111111-1111-4111-8111-111111111111';
  u_b uuid := '22222222-2222-4222-8222-222222222222';
  ws_a uuid;
  ws_b uuid;
  ws_empty uuid;
  ws_recipe_only uuid;
  v_period date := '2026-11-01';
  v jsonb;
  v_hpp jsonb;
  v_prev jsonb;
  v_prod record;
  v_rc_listrik uuid;
  v_act_mesin uuid;
  v_act_persiapan uuid;
  v_act_kemas uuid;
  v_act_b uuid;
  v_ing_r uuid;
  v_prod_r uuid;
  v_cnt integer;
  v_bad_est integer;
begin
  insert into auth.users (id, aud, role, email)
  values (u_a, 'authenticated', 'authenticated', 'entry-a@allamanda.test'),
         (u_b, 'authenticated', 'authenticated', 'entry-b@allamanda.test');

  -- Switch to authenticated user A
  perform set_config('request.jwt.claim.sub', u_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  ws_a := public.create_workspace('Allamanda Demo A');
  ws_empty := public.create_workspace('Allamanda Kosong');
  ws_recipe_only := public.create_workspace('Allamanda Resep Saja');

  -- ================================================================
  -- 1. EMPTY WORKSPACE READINESS & PERIOD VALIDATION
  -- ================================================================
  begin
    perform public.data_readiness(ws_empty, '2026-11-15');
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-1st period';
  exception when others then
    if sqlerrm not like '%Periode harus tanggal 1 bulan%' then
      raise exception 'FAIL [1]: wrong error on non-1st period: %', sqlerrm;
    end if;
  end;

  v := public.data_readiness(ws_empty, v_period);
  if (v->>'ready')::boolean then
    raise exception 'FAIL [1]: empty workspace must not be ready: %', v::text;
  end if;
  if pg_temp.step_status(v, 'bahan') <> 'missing'
     or pg_temp.step_status(v, 'menu') <> 'missing'
     or pg_temp.step_status(v, 'resep') <> 'missing'
     or pg_temp.step_status(v, 'aktivitas') <> 'missing'
     or pg_temp.step_status(v, 'sumber_daya') <> 'missing'
     or pg_temp.step_status(v, 'alokasi') <> 'missing'
     or pg_temp.step_status(v, 'kapasitas') <> 'missing'
     or pg_temp.step_status(v, 'pemakaian') <> 'missing'
     or pg_temp.step_status(v, 'volume') <> 'warning'
     or pg_temp.step_status(v, 'kualitas') <> 'warning' then
    raise exception 'FAIL [1]: unexpected empty workspace steps: %', v::text;
  end if;
  if pg_temp.step_detail(v, 'kualitas') <> 'Belum ada data masukan' then
    raise exception 'FAIL [1]: unexpected empty kualitas detail: %', pg_temp.step_detail(v, 'kualitas');
  end if;
  perform pg_temp.chk('empty total_inputs', (v->>'total_inputs')::numeric, 0);
  perform pg_temp.chk('empty estimate_inputs', (v->>'estimate_inputs')::numeric, 0);

  -- ================================================================
  -- 2. SEED DEMO DATA (FX-01) + EXACT ORACLE & PREVIEW MATCH
  -- ================================================================
  perform public.seed_demo_data(ws_a, v_period);
  set constraints all immediate;

  -- All 3 FX-01 products match oracle unit_cost and recipe_material_breakdown matches material_cost exactly
  v_hpp := public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Es Kopi Gula Aren'), v_period);
  perform pg_temp.chk('FX-01 Es Kopi unit_cost', (v_hpp->>'unit_cost')::numeric, 12405.000000000000);
  v_prev := public.recipe_material_breakdown((select id from public.products where workspace_id = ws_a and name = 'Es Kopi Gula Aren'));
  if jsonb_typeof(v_prev->'material_total') <> 'string'
     or jsonb_typeof(v_prev->'material_per_unit') <> 'string'
     or jsonb_typeof(v_prev->'yield_qty') <> 'string'
     or jsonb_typeof(v_prev->'items'->0->'line_cost') <> 'string'
     or jsonb_typeof(v_prev->'items'->0->'unit_cost') <> 'string'
     or (v_prev->>'is_preview')::boolean is not true then
    raise exception 'FAIL [2]: recipe_material_breakdown numeric fields must be JSON strings with is_preview=true: %', v_prev::text;
  end if;
  perform pg_temp.chk('FX-01 Es Kopi preview == hpp material_cost', (v_prev->>'material_total')::numeric, (v_hpp->>'material_cost')::numeric);

  v_hpp := public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Cafe Latte'), v_period);
  perform pg_temp.chk('FX-01 Cafe Latte unit_cost', (v_hpp->>'unit_cost')::numeric, 20353.157894736842);
  v_prev := public.recipe_material_breakdown((select id from public.products where workspace_id = ws_a and name = 'Cafe Latte'));
  perform pg_temp.chk('FX-01 Cafe Latte preview == hpp material_cost (5% waste)', (v_prev->>'material_total')::numeric, (v_hpp->>'material_cost')::numeric);
  perform pg_temp.chk('FX-01 Cafe Latte material_total exact', (v_prev->>'material_total')::numeric, 19063.157894736842);

  v_hpp := public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Americano'), v_period);
  perform pg_temp.chk('FX-01 Americano unit_cost', (v_hpp->>'unit_cost')::numeric, 6940.000000000000);
  v_prev := public.recipe_material_breakdown((select id from public.products where workspace_id = ws_a and name = 'Americano'));
  perform pg_temp.chk('FX-01 Americano preview == hpp material_cost', (v_prev->>'material_total')::numeric, (v_hpp->>'material_cost')::numeric);

  -- All 29 metadata rows in demo workspace must be is_estimate=true with source_note='Data contoh'
  v_bad_est := (select count(*) from public.ingredients where workspace_id = ws_a and (not is_estimate or source_note is distinct from 'Data contoh'))
             + (select count(*) from public.resource_costs where workspace_id = ws_a and (not is_estimate or source_note is distinct from 'Data contoh'))
             + (select count(*) from public.activity_capacity where workspace_id = ws_a and (not is_estimate or source_note is distinct from 'Data contoh'))
             + (select count(*) from public.product_activity_usage where workspace_id = ws_a and (not is_estimate or source_note is distinct from 'Data contoh'))
             + (select count(*) from public.production_volumes where workspace_id = ws_a and (not is_estimate or source_note is distinct from 'Data contoh'));
  if v_bad_est <> 0 then
    raise exception 'FAIL [2]: demo seed rows missing is_estimate=true or Data contoh note (count=%)', v_bad_est;
  end if;

  v := public.data_readiness(ws_a, v_period);
  if (v->>'ready')::boolean is not true then
    raise exception 'FAIL [2]: demo workspace must be ready: %', v::text;
  end if;
  perform pg_temp.chk('demo estimate_inputs', (v->>'estimate_inputs')::numeric, 29);
  perform pg_temp.chk('demo total_inputs', (v->>'total_inputs')::numeric, 29);
  perform pg_temp.chk('demo missing_source_notes', (v->>'missing_source_notes')::numeric, 0);

  -- Calling seed_demo_data again on non-empty workspace MUST fail
  begin
    perform public.seed_demo_data(ws_a, v_period);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: seed_demo_data twice';
  exception when others then
    if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%tidak kosong%' then
      raise exception 'FAIL [2]: wrong error on seed_demo_data twice: %', sqlerrm;
    end if;
  end;

  -- ================================================================
  -- 3. SAVE_ALLOCATIONS (100 ACCEPTED, 90 / DUP / <=0 REJECTED)
  -- ================================================================
  select id into v_rc_listrik from public.resource_costs where workspace_id = ws_a and period = v_period and name = 'Listrik';
  select id into v_act_mesin from public.activities where workspace_id = ws_a and name = 'Mesin kopi';
  select id into v_act_persiapan from public.activities where workspace_id = ws_a and name = 'Persiapan bahan';
  select id into v_act_kemas from public.activities where workspace_id = ws_a and name = 'Pengemasan';

  -- Exact Decimal string shares summing to 100 (33.33 + 33.33 + 33.34)
  perform public.save_allocations(
    v_rc_listrik,
    jsonb_build_array(
      jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '33.33'),
      jsonb_build_object('activity_id', v_act_persiapan, 'share_pct', '33.33'),
      jsonb_build_object('activity_id', v_act_kemas, 'share_pct', '33.34')
    )
  );
  set constraints all immediate;

  -- Restore FX-01 Listrik 80 / 10 / 10
  perform public.save_allocations(
    v_rc_listrik,
    jsonb_build_array(
      jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '80'),
      jsonb_build_object('activity_id', v_act_persiapan, 'share_pct', '10'),
      jsonb_build_object('activity_id', v_act_kemas, 'share_pct', '10')
    )
  );
  set constraints all immediate;

  -- Total 90 rejected with exact message
  begin
    perform public.save_allocations(
      v_rc_listrik,
      jsonb_build_array(jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '90'))
    );
    raise exception 'EXPECTED_ERROR_NOT_RAISED: save_allocations 90';
  exception when others then
    if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%Total alokasi biaya harus tepat 100 persen%' then
      raise exception 'FAIL [3]: wrong error on save_allocations 90: %', sqlerrm;
    end if;
  end;

  -- Duplicate activity_id rejected with exact Indonesian message
  begin
    perform public.save_allocations(
      v_rc_listrik,
      jsonb_build_array(
        jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '50'),
        jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '50')
      )
    );
    raise exception 'EXPECTED_ERROR_NOT_RAISED: duplicate activity_id';
  exception when others then
    if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%Aktivitas tidak boleh dobel dalam satu alokasi%' then
      raise exception 'FAIL [3]: wrong error on duplicate activity_id: %', sqlerrm;
    end if;
  end;

  -- Negative/zero share_pct cancelling out (120 + -20) rejected
  begin
    perform public.save_allocations(
      v_rc_listrik,
      jsonb_build_array(
        jsonb_build_object('activity_id', v_act_mesin, 'share_pct', '120'),
        jsonb_build_object('activity_id', v_act_persiapan, 'share_pct', '-20')
      )
    );
    raise exception 'EXPECTED_ERROR_NOT_RAISED: negative share_pct';
  exception when others then
    if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%lebih dari 0%' then
      raise exception 'FAIL [3]: wrong error on negative share_pct: %', sqlerrm;
    end if;
  end;

  -- ================================================================
  -- 4. CONSISTENCY: data_readiness <-> hpp_calculate
  -- ================================================================
  -- 4a. When ready = true (capacity mode), hpp_calculate succeeds for ALL active menus
  v := public.data_readiness(ws_a, v_period);
  if (v->>'ready')::boolean is not true then
    raise exception 'FAIL [4a]: expected ready=true in capacity mode: %', v::text;
  end if;
  for v_prod in select id from public.products where workspace_id = ws_a and is_active loop
    perform public.hpp_calculate(v_prod.id, v_period);
  end loop;

  -- 4b. When ready = true (absorb_all mode), hpp_calculate succeeds for ALL active menus
  update public.workspaces set capacity_mode = 'absorb_all' where id = ws_a;
  v := public.data_readiness(ws_a, v_period);
  if (v->>'ready')::boolean is not true then
    raise exception 'FAIL [4b]: expected ready=true in absorb_all mode: %', v::text;
  end if;
  for v_prod in select id from public.products where workspace_id = ws_a and is_active loop
    perform public.hpp_calculate(v_prod.id, v_period);
  end loop;
  update public.workspaces set capacity_mode = 'capacity' where id = ws_a;

  -- 4c. Variation 1: capacity deleted in capacity mode -> ready=false AND hpp_calculate fails
  begin
    delete from public.activity_capacity where workspace_id = ws_a and activity_id = v_act_mesin and period = v_period;
    v := public.data_readiness(ws_a, v_period);
    if (v->>'ready')::boolean or pg_temp.step_status(v, 'kapasitas') <> 'missing'
       or pg_temp.step_detail(v, 'kapasitas') not like '%Mesin kopi%' then
      raise exception 'FAIL [4c]: expected kapasitas missing for Mesin kopi: %', v::text;
    end if;
    begin
      perform public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Es Kopi Gula Aren'), v_period);
      raise exception 'EXPECTED_ERROR_NOT_RAISED: hpp without capacity';
    exception when others then
      if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%Kapasitas atau volume driver belum diisi%' then
        raise exception 'FAIL [4c]: unexpected hpp error without capacity: %', sqlerrm;
      end if;
    end;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- 4d. Variation 2: all volumes = 0 in absorb_all mode -> ready=false (volume missing) AND hpp_calculate fails
  begin
    update public.workspaces set capacity_mode = 'absorb_all' where id = ws_a;
    update public.production_volumes set units_produced = 0 where workspace_id = ws_a and period = v_period;
    v := public.data_readiness(ws_a, v_period);
    if (v->>'ready')::boolean or pg_temp.step_status(v, 'volume') <> 'missing'
       or pg_temp.step_detail(v, 'volume') not like '%Driver terpakai 0%' then
      raise exception 'FAIL [4d]: expected volume missing with driver terpakai 0: %', v::text;
    end if;
    begin
      perform public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Es Kopi Gula Aren'), v_period);
      raise exception 'EXPECTED_ERROR_NOT_RAISED: hpp absorb_all zero volume';
    exception when others then
      if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%Kapasitas atau volume driver belum diisi%' then
        raise exception 'FAIL [4d]: unexpected hpp error with zero volume: %', sqlerrm;
      end if;
    end;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- 4e. Variation 3: unallocated resource cost -> ready=false (alokasi missing) AND hpp_calculate fails
  begin
    insert into public.resource_costs (workspace_id, period, name, amount, is_estimate, source_note)
      values (ws_a, v_period, 'Internet', 500000, true, 'Estimasi awal');
    v := public.data_readiness(ws_a, v_period);
    if (v->>'ready')::boolean or pg_temp.step_status(v, 'alokasi') <> 'missing'
       or pg_temp.step_detail(v, 'alokasi') not like '%Internet%' then
      raise exception 'FAIL [4e]: expected alokasi missing for Internet: %', v::text;
    end if;
    begin
      perform public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Es Kopi Gula Aren'), v_period);
      raise exception 'EXPECTED_ERROR_NOT_RAISED: hpp unallocated cost';
    exception when others then
      if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%belum dialokasikan ke aktivitas%' then
        raise exception 'FAIL [4e]: unexpected hpp error for unallocated cost: %', sqlerrm;
      end if;
    end;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- 4f. Variation 4: active product without recipe -> ready=false (resep missing) AND hpp_calculate fails
  begin
    insert into public.products (workspace_id, name, yield_qty)
      values (ws_a, 'Menu Tanpa Resep', 1);
    v := public.data_readiness(ws_a, v_period);
    if (v->>'ready')::boolean or pg_temp.step_status(v, 'resep') <> 'missing'
       or pg_temp.step_detail(v, 'resep') not like '%Menu Tanpa Resep%' then
      raise exception 'FAIL [4f]: expected resep missing for Menu Tanpa Resep: %', v::text;
    end if;
    begin
      perform public.hpp_calculate((select id from public.products where workspace_id = ws_a and name = 'Menu Tanpa Resep'), v_period);
      raise exception 'EXPECTED_ERROR_NOT_RAISED: hpp no recipe';
    exception when others then
      if sqlerrm like 'EXPECTED_ERROR_NOT_RAISED%' or sqlerrm not like '%Resep minimal 1 bahan baku%' then
        raise exception 'FAIL [4f]: unexpected hpp error without recipe: %', sqlerrm;
      end if;
    end;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- 4g. Variation 5: missing volume in capacity mode -> warning (NOT blocking) AND hpp_calculate succeeds
  begin
    delete from public.production_volumes where workspace_id = ws_a and period = v_period;
    v := public.data_readiness(ws_a, v_period);
    if (v->>'ready')::boolean is not true or pg_temp.step_status(v, 'volume') <> 'warning' then
      raise exception 'FAIL [4g]: expected ready=true and volume=warning in capacity mode: %', v::text;
    end if;
    for v_prod in select id from public.products where workspace_id = ws_a and is_active loop
      perform public.hpp_calculate(v_prod.id, v_period);
    end loop;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- 4h. Missing source_note count reported in kualitas step (non-blocking)
  begin
    update public.ingredients set source_note = null where workspace_id = ws_a and name = 'Kopi';
    v := public.data_readiness(ws_a, v_period);
    perform pg_temp.chk('missing_source_notes = 1', (v->>'missing_source_notes')::numeric, 1);
    if pg_temp.step_detail(v, 'kualitas') not like '%1 tanpa catatan sumber%' then
      raise exception 'FAIL [4h]: expected kualitas detail to report 1 tanpa catatan sumber: %', pg_temp.step_detail(v, 'kualitas');
    end if;
    raise exception 'ROLLBACK_SUBTEST';
  exception when others then
    if sqlerrm <> 'ROLLBACK_SUBTEST' then raise; end if;
  end;

  -- ================================================================
  -- 5. RECIPE PREVIEW WORKS WITHOUT ANY ABC DATA + RLS ISOLATION
  -- ================================================================
  insert into public.ingredients (workspace_id, name, base_unit, purchase_price, purchase_qty_base, waste_pct, is_estimate, source_note)
    values (ws_recipe_only, 'Kopi Uji', 'g', 300000, 1000, 0, true, 'Perkiraan awal') returning id into v_ing_r;
  insert into public.products (workspace_id, name, yield_qty, yield_label)
    values (ws_recipe_only, 'Espresso Uji', 1, 'gelas') returning id into v_prod_r;
  insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base)
    values (ws_recipe_only, v_prod_r, v_ing_r, 18);

  v_prev := public.recipe_material_breakdown(v_prod_r);
  perform pg_temp.chk('recipe preview without ABC', (v_prev->>'material_total')::numeric, 5400);

  -- Switch to user B (non-member of ws_a / ws_recipe_only)
  reset role;
  perform set_config('request.jwt.claim.sub', u_b::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_b::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  ws_b := public.create_workspace('Kedai B');
  insert into public.activities (workspace_id, name, cost_class, driver_name)
    values (ws_b, 'Act B', 'labor', 'menit') returning id into v_act_b;

  begin
    perform public.data_readiness(ws_a, v_period);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member data_readiness';
  exception when others then
    if sqlerrm not like '%tidak ditemukan atau tidak ada akses%' then
      raise exception 'FAIL [5]: wrong error on non-member data_readiness: %', sqlerrm;
    end if;
  end;

  begin
    perform public.save_allocations(v_rc_listrik, jsonb_build_array(jsonb_build_object('activity_id', v_act_b, 'share_pct', '100')));
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member save_allocations';
  exception when others then
    if sqlerrm not like '%tidak ditemukan atau tidak ada akses%' then
      raise exception 'FAIL [5]: wrong error on non-member save_allocations: %', sqlerrm;
    end if;
  end;

  begin
    perform public.seed_demo_data(ws_empty, v_period);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member seed_demo_data';
  exception when others then
    if sqlerrm not like '%Tidak ada akses ke workspace%' then
      raise exception 'FAIL [5]: wrong error on non-member seed_demo_data: %', sqlerrm;
    end if;
  end;

  begin
    perform public.recipe_material_breakdown(v_prod_r);
    raise exception 'EXPECTED_ERROR_NOT_RAISED: non-member recipe_material_breakdown';
  exception when others then
    if sqlerrm not like '%tidak ditemukan atau tidak ada akses%' then
      raise exception 'FAIL [5]: wrong error on non-member recipe_material_breakdown: %', sqlerrm;
    end if;
  end;

  -- Switch back to user A and verify cross-workspace activity_id in save_allocations is rejected by composite FK
  reset role;
  perform set_config('request.jwt.claim.sub', u_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    perform public.save_allocations(
      v_rc_listrik,
      jsonb_build_array(jsonb_build_object('activity_id', v_act_b, 'share_pct', '100'))
    );
    raise exception 'EXPECTED_ERROR_NOT_RAISED: cross-workspace activity in save_allocations';
  exception when foreign_key_violation then null; end;

  select count(*) into v_cnt from public.resource_allocations where resource_cost_id = v_rc_listrik;
  if v_cnt <> 3 then
    raise exception 'FAIL [5]: Listrik allocations corrupted after rejected cross-ws save_allocations (count=%)', v_cnt;
  end if;
end $test$;

select 'ALL DATA ENTRY TESTS PASSED' as result;
rollback;

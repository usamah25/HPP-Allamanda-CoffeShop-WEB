-- Allamanda HPP — Test suite for migrations 0010 + 0011
-- Verifies unified primary workspace (`is_demo = false`), focused Oct-Nov 2026
-- simulation data (6 core operational categories, limited unexpected expenses,
-- 10 multi-category menus across Kopi/Non-Kopi/Makanan), all 15 preset categories
-- preserved with FK integrity, provenance tagging & single-row promotion,
-- idempotent re-seed, removal of retired `copy_expenses_to_period`, automatic
-- default activity usage & HPP calculation for new Kopi/Non-Kopi/Makanan menus
-- (incl. Cireng), sensitivity to ingredient price / operational expense / volume
-- changes, and cross-workspace RLS isolation.
begin;

do $test$
declare
  u_owner uuid := gen_random_uuid();
  u_other uuid := gen_random_uuid();
  ws_main uuid;
  res jsonb;
  sum_oct jsonb;
  sum_nov jsonb;
  rec_oct jsonb;
  rec_nov jsonb;
  origin_oct jsonb;
  origin_dec jsonb;
  exp_oct_id uuid;
  exp_oct_cat uuid;
  exp_nov_id uuid;
  custom_cat uuid;
  gas_cat uuid;
  listrik_cat uuid;
  sewa_cat uuid;
  gaji_cat uuid;
  air_cat uuid;
  unexp_cat uuid;
  p_kopi uuid;
  p_nonkopi uuid;
  p_cireng uuid;
  ing_cireng uuid;
  ing_kopi uuid;
  ing_susu uuid;
  ing_matcha uuid;
  hpp_cireng_base numeric;
  hpp_cireng_ing numeric;
  hpp_cireng_gas numeric;
  hpp_cireng_absorb_1 numeric;
  hpp_cireng_absorb_2 numeric;
  hpp_kopi jsonb;
  hpp_nonkopi jsonb;
  rec_dec_1 jsonb;
  rec_dec_2 jsonb;
  cap_cnt integer;
  v_err boolean;
  v_extra_cats text;
begin
  insert into auth.users (id, email) values
    (u_owner, 'unified-owner@allamanda.test'),
    (u_other, 'other-owner@allamanda.test');

  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 0. Retired `copy_expenses_to_period` RPC must NOT exist
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'copy_expenses_to_period'
  ) then
    raise exception 'FAIL [0]: copy_expenses_to_period RPC must be dropped by migration 0011';
  end if;

  -- 1. Create primary workspace with focused Oct-Nov 2026 initial data (`is_demo = false`)
  ws_main := public.create_workspace_with_initial_data('Allamanda Kopi Bintaro');

  if (select is_demo from public.workspaces where id = ws_main) then
    raise exception 'FAIL [1a]: primary workspace must have is_demo = false';
  end if;
  if (select initial_seed_applied_at from public.workspaces where id = ws_main) is null
     or (select initial_seed_version from public.workspaces where id = ws_main) <> 'oct_nov_2026_v2' then
    raise exception 'FAIL [1b]: initial_seed metadata mismatch';
  end if;

  -- 2. All 15 preset expense categories are preserved, plus clean focused Oct-Nov 2026 counts
  if (select count(*) from public.expense_categories where workspace_id = ws_main and is_active) <> 15 then
    raise exception 'FAIL [2a]: expected all 15 preset expense categories retained';
  end if;
  if (select count(*) from public.expenses where workspace_id = ws_main and source_type = 'seed_simulation') <> 19 then
    raise exception 'FAIL [2b]: expected 19 seed_simulation expenses (9 Oct + 10 Nov)';
  end if;
  if (select count(*) from public.calculations where workspace_id = ws_main and source_type = 'seed_simulation') <> 21 then
    raise exception 'FAIL [2c]: expected 21 seed_simulation calculations (10 Oct + 10 Nov + 1 Nov rev)';
  end if;
  if (select count(*) from public.ingredients where workspace_id = ws_main and source_type = 'seed_simulation') <> 17 then
    raise exception 'FAIL [2d]: expected 17 seed_simulation ingredients';
  end if;
  if (select count(*) from public.products where workspace_id = ws_main and source_type = 'seed_simulation') <> 10 then
    raise exception 'FAIL [2e]: expected 10 seed_simulation products (Kopi/Non-Kopi/Makanan)';
  end if;
  if (select count(*) from public.products where workspace_id = ws_main and category = 'Makanan') <> 3
     or not exists (select 1 from public.products where workspace_id = ws_main and name = 'Cireng Bumbu Rujak') then
    raise exception 'FAIL [2f]: expected 3 Makanan menus including Cireng Bumbu Rujak';
  end if;
  if (select count(*) from public.resource_costs where workspace_id = ws_main and origin_type = 'seed_simulation') = 0 then
    raise exception 'FAIL [2g]: expected seed_simulation origin_type on resource_costs';
  end if;
  if exists (
    select 1 from public.expenses where workspace_id = ws_main and coalesce(source_note, '') like '%SIMULASI DEMO%'
  ) or exists (
    select 1 from public.production_volumes where workspace_id = ws_main and coalesce(source_note, '') like '%SIMULASI DEMO%'
  ) then
    raise exception 'FAIL [2h]: seeded source_note must not contain [SIMULASI DEMO]';
  end if;

  -- 3. Verify ONLY the 6 prioritized operational expense categories are used in Oct & Nov 2026
  select string_agg(distinct ec.name, ', ') into v_extra_cats
    from public.expenses e
    join public.expense_categories ec on ec.id = e.category_id
   where e.workspace_id = ws_main
     and ec.name not in (
       'Gaji & Upah Barista',
       'Sewa Area Produksi',
       'Listrik (PLN)',
       'Air (PDAM & Sanitasi)',
       'Gas (LPG Dapur/Oven)',
       'Pengeluaran Tak Terduga & Lain-lain'
     );
  if v_extra_cats is not null then
    raise exception 'FAIL [3a]: unexpected categories in simulation expenses: %', v_extra_cats;
  end if;

  -- Exact Oct & Nov totals, limited unexpected counts (1 Oct, 2 Nov), and zero sync_gap
  sum_oct := public.expense_period_summary(ws_main, '2026-10-01');
  sum_nov := public.expense_period_summary(ws_main, '2026-11-01');
  if (sum_oct->>'transaction_count')::int <> 9
     or (sum_oct->>'total_all')::numeric <> 18310000
     or (sum_oct->>'abc_eligible_total')::numeric <> 17960000
     or (sum_oct->>'unexpected_expense_total')::numeric <> 350000
     or (sum_oct->>'direct_material_total')::numeric <> 0 then
    raise exception 'FAIL [3b]: Oct summary mismatch: %', sum_oct;
  end if;
  if (select count(*) from public.expenses where workspace_id = ws_main and period = '2026-10-01' and classification = 'unexpected_expense') <> 1 then
    raise exception 'FAIL [3c]: expected exactly 1 unexpected expense in Oct 2026';
  end if;
  if (sum_nov->>'transaction_count')::int <> 10
     or (sum_nov->>'total_all')::numeric <> 19315000
     or (sum_nov->>'abc_eligible_total')::numeric <> 18490000
     or (sum_nov->>'unexpected_expense_total')::numeric <> 825000
     or (sum_nov->>'direct_material_total')::numeric <> 0 then
    raise exception 'FAIL [3d]: Nov summary mismatch: %', sum_nov;
  end if;
  if (select count(*) from public.expenses where workspace_id = ws_main and period = '2026-11-01' and classification = 'unexpected_expense') <> 2 then
    raise exception 'FAIL [3e]: expected exactly 2 unexpected expenses in Nov 2026';
  end if;

  rec_oct := public.full_cost_reconciliation(ws_main, '2026-10-01');
  rec_nov := public.full_cost_reconciliation(ws_main, '2026-11-01');
  if (rec_oct->>'sync_gap')::numeric <> 0 or (rec_nov->>'sync_gap')::numeric <> 0 then
    raise exception 'FAIL [3f]: non-zero sync_gap on Oct/Nov reconciliation';
  end if;

  -- 4. Guard: primary workspace protected from delete_demo_workspace & used category protected by FK
  v_err := false;
  begin
    perform public.delete_demo_workspace(ws_main);
  exception when others then
    v_err := sqlerrm like '%Hanya workspace demo%';
  end;
  if not v_err then
    raise exception 'FAIL [4a]: primary workspace must be protected from delete_demo_workspace';
  end if;

  -- Used operational category is blocked by expense_ledger protection trigger / FK
  v_err := false;
  begin
    delete from public.expense_categories
     where workspace_id = ws_main and name = 'Gas (LPG Dapur/Oven)';
  exception
    when foreign_key_violation then v_err := true;
    when raise_exception then v_err := sqlerrm like '%Pengeluaran Operasional%';
  end;
  if not v_err then
    raise exception 'FAIL [4b]: deleting a used operational category must be blocked';
  end if;

  -- Used non-ABC category (no resource_cost cascade) is blocked directly by FK constraint
  v_err := false;
  begin
    delete from public.expense_categories
     where workspace_id = ws_main and name = 'Pengeluaran Tak Terduga & Lain-lain';
  exception when foreign_key_violation then
    v_err := true;
  end;
  if not v_err then
    raise exception 'FAIL [4c]: deleting a category referenced by expenses must fail with FK violation';
  end if;

  -- 5. Editing one Oct simulation expense promotes ONLY that row to `user_entry`
  select id, category_id into exp_oct_id, exp_oct_cat
    from public.expenses
   where workspace_id = ws_main and period = '2026-10-01' and name like 'Token Listrik PLN #1%'
   limit 1;

  perform public.save_expense(jsonb_build_object(
    'id', exp_oct_id,
    'workspace_id', ws_main,
    'category_id', exp_oct_cat,
    'name', 'Token Listrik PLN #1 (Dikoreksi)',
    'classification', 'abc_overhead',
    'amount', '1300000',
    'transaction_date', '2026-10-05',
    'period', '2026-10-01',
    'payment_method', 'bank_transfer',
    'is_estimate', false,
    'source_note', 'Struk asli PLN'
  ));

  if (select source_type from public.expenses where id = exp_oct_id) <> 'user_entry' then
    raise exception 'FAIL [5a]: edited seed expense must promote to user_entry';
  end if;
  if (select count(*) from public.expenses where workspace_id = ws_main and period = '2026-10-01' and source_type = 'seed_simulation') <> 8 then
    raise exception 'FAIL [5b]: untouched Oct siblings must stay seed_simulation';
  end if;
  if (select count(*) from public.expenses where workspace_id = ws_main and period = '2026-11-01' and source_type = 'seed_simulation') <> 10 then
    raise exception 'FAIL [5c]: Nov simulation expenses must remain untouched';
  end if;

  -- 6. Deleting a seed expense + re-running `ensure_initial_oct_nov_2026_seed` is idempotent
  select id into exp_nov_id
    from public.expenses
   where workspace_id = ws_main and period = '2026-11-01' and classification = 'unexpected_expense'
   limit 1;
  perform public.delete_expense(exp_nov_id);

  res := public.ensure_initial_oct_nov_2026_seed(ws_main);
  if (res->>'seeded')::boolean then
    raise exception 'FAIL [6a]: re-running initial seed must be no-op (got %)', res;
  end if;
  if (select amount from public.expenses where id = exp_oct_id) <> 1300000 then
    raise exception 'FAIL [6b]: user edit was overwritten by re-seed';
  end if;
  if exists (select 1 from public.expenses where id = exp_nov_id) then
    raise exception 'FAIL [6c]: deleted simulation row was re-inserted';
  end if;

  -- 7. Record actual Dec 2026 expenses across all 6 core categories + 1 custom category (NO copy-month!)
  select id into gas_cat from public.expense_categories where workspace_id = ws_main and name = 'Gas (LPG Dapur/Oven)';
  select id into listrik_cat from public.expense_categories where workspace_id = ws_main and name = 'Listrik (PLN)';
  select id into sewa_cat from public.expense_categories where workspace_id = ws_main and name = 'Sewa Area Produksi';
  select id into gaji_cat from public.expense_categories where workspace_id = ws_main and name = 'Gaji & Upah Barista';
  select id into air_cat from public.expense_categories where workspace_id = ws_main and name = 'Air (PDAM & Sanitasi)';
  select id into unexp_cat from public.expense_categories where workspace_id = ws_main and name = 'Pengeluaran Tak Terduga & Lain-lain';

  insert into public.expense_categories (workspace_id, name, default_classification, description)
  values (ws_main, 'Kemasan Khusus & Stiker', 'abc_overhead', 'Kategori baru tambahan pemilik')
  returning id into custom_cat;

  perform public.ensure_default_category_allocation(ws_main, custom_cat);
  if (select sum(share_pct) from public.expense_category_default_allocations where category_id = custom_cat) <> 100 then
    raise exception 'FAIL [7a]: auto default allocation must sum to exactly 100';
  end if;

  perform public.ensure_period_capacities(ws_main, '2026-12-01');
  select count(*) into cap_cnt from public.activity_capacity where workspace_id = ws_main and period = '2026-12-01';
  if cap_cnt <> 6 then
    raise exception 'FAIL [7b]: expected 6 carried-forward capacities for Dec 2026, got %', cap_cnt;
  end if;

  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', sewa_cat, 'name', 'Sewa Ruko (Des)', 'classification', 'abc_overhead', 'amount', '6000000', 'transaction_date', '2026-12-01', 'period', '2026-12-01', 'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Bukti transfer sewa'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', listrik_cat, 'name', 'Listrik PLN (Des)', 'classification', 'abc_overhead', 'amount', '2400000', 'transaction_date', '2026-12-05', 'period', '2026-12-01', 'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Token PLN'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', gas_cat, 'name', 'Gas LPG (Des)', 'classification', 'abc_overhead', 'amount', '450000', 'transaction_date', '2026-12-06', 'period', '2026-12-01', 'payment_method', 'cash', 'is_estimate', false, 'source_note', 'Nota gas'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', air_cat, 'name', 'Air PDAM (Des)', 'classification', 'abc_overhead', 'amount', '550000', 'transaction_date', '2026-12-10', 'period', '2026-12-01', 'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Tagihan PDAM'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', gaji_cat, 'name', 'Gaji Tim (Des)', 'classification', 'abc_labor', 'amount', '8800000', 'transaction_date', '2026-12-25', 'period', '2026-12-01', 'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Slip gaji'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', unexp_cat, 'name', 'Ganti Lampu Dapur', 'classification', 'unexpected_expense', 'amount', '150000', 'transaction_date', '2026-12-14', 'period', '2026-12-01', 'payment_method', 'cash', 'is_estimate', false, 'source_note', 'Nota toko listrik'));
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', custom_cat, 'name', 'Stiker Logo Gelas (Des)', 'classification', 'abc_overhead', 'amount', '300000', 'transaction_date', '2026-12-15', 'period', '2026-12-01', 'payment_method', 'qris_ewallet', 'is_estimate', false, 'source_note', 'Nota percetakan'));

  -- 8. Add NEW Kopi, Non-Kopi, & Makanan (Cireng) menus, auto-assign baseline usage, verify HPP sensitivity
  select id into ing_kopi from public.ingredients where workspace_id = ws_main and name = 'Biji Kopi Espresso Blend';
  select id into ing_susu from public.ingredients where workspace_id = ws_main and name = 'Susu Fresh Milk Full Cream';
  select id into ing_matcha from public.ingredients where workspace_id = ws_main and name = 'Bubuk Matcha Ceremonial';
  select id into ing_cireng from public.ingredients where workspace_id = ws_main and name = 'Adonan Cireng Siap Goreng';

  insert into public.products (workspace_id, name, category, yield_qty, yield_label)
  values (ws_main, 'Kopi Susu Gula Kelapa', 'Kopi Susu', 1, 'gelas') returning id into p_kopi;
  insert into public.products (workspace_id, name, category, yield_qty, yield_label)
  values (ws_main, 'Matcha Oat Spesial', 'Non-Kopi', 1, 'gelas') returning id into p_nonkopi;
  insert into public.products (workspace_id, name, category, yield_qty, yield_label)
  values (ws_main, 'Cireng Keju Crispy', 'Makanan', 1, 'porsi') returning id into p_cireng;

  perform public.ensure_default_product_activity_usage(ws_main, p_kopi);
  perform public.ensure_default_product_activity_usage(ws_main, p_nonkopi);
  perform public.ensure_default_product_activity_usage(ws_main, p_cireng);

  -- Verify Kopi Susu receives espresso usage = 1, while Cireng (Makanan) receives espresso = 0 and oven/gas = 4
  if (select u.driver_qty_per_batch from public.product_activity_usage u join public.activities a on a.id = u.activity_id where u.product_id = p_kopi and a.name = 'Operasi Mesin Espresso') <> 1 then
    raise exception 'FAIL [8a]: Kopi Susu must receive espresso driver = 1';
  end if;
  if (select u.driver_qty_per_batch from public.product_activity_usage u join public.activities a on a.id = u.activity_id where u.product_id = p_cireng and a.name = 'Operasi Mesin Espresso') <> 0
     or (select u.driver_qty_per_batch from public.product_activity_usage u join public.activities a on a.id = u.activity_id where u.product_id = p_cireng and a.name = 'Pemanasan Oven & Pantry') <> 4 then
    raise exception 'FAIL [8b]: Makanan (Cireng) must receive espresso = 0 and pantry/gas = 4';
  end if;

  insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values
    (ws_main, p_kopi, ing_kopi, 18),
    (ws_main, p_kopi, ing_susu, 150),
    (ws_main, p_nonkopi, ing_matcha, 8),
    (ws_main, p_nonkopi, ing_susu, 170),
    (ws_main, p_cireng, ing_cireng, 150);

  hpp_kopi := public.hpp_calculate(p_kopi, '2026-12-01');
  hpp_nonkopi := public.hpp_calculate(p_nonkopi, '2026-12-01');
  hpp_cireng_base := (public.hpp_calculate(p_cireng, '2026-12-01')->>'unit_cost')::numeric;
  if (hpp_kopi->>'unit_cost')::numeric <= 0
     or (hpp_nonkopi->>'unit_cost')::numeric <= 0
     or hpp_cireng_base <= 0 then
    raise exception 'FAIL [8c]: HPP must compute > 0 for new Kopi, Non-Kopi, and Makanan menus';
  end if;

  -- Ingredient price increase raises Cireng HPP
  update public.ingredients set purchase_price = 42000 where id = ing_cireng;
  hpp_cireng_ing := (public.hpp_calculate(p_cireng, '2026-12-01')->>'unit_cost')::numeric;
  if hpp_cireng_ing <= hpp_cireng_base then
    raise exception 'FAIL [8d]: ingredient price rise must increase Cireng HPP (% vs %)', hpp_cireng_ing, hpp_cireng_base;
  end if;

  -- Operational Gas expense increase raises Cireng HPP
  perform public.save_expense(jsonb_build_object('workspace_id', ws_main, 'category_id', gas_cat, 'name', 'Gas LPG Tambahan (Des)', 'classification', 'abc_overhead', 'amount', '750000', 'transaction_date', '2026-12-20', 'period', '2026-12-01', 'payment_method', 'cash', 'is_estimate', false, 'source_note', 'Nota gas #2'));
  hpp_cireng_gas := (public.hpp_calculate(p_cireng, '2026-12-01')->>'unit_cost')::numeric;
  if hpp_cireng_gas <= hpp_cireng_ing then
    raise exception 'FAIL [8e]: Gas expense rise must increase Cireng HPP (% vs %)', hpp_cireng_gas, hpp_cireng_ing;
  end if;

  -- Production volume change updates absorbed cost (capacity mode) & unit HPP (absorb_all mode)
  insert into public.production_volumes (workspace_id, product_id, period, units_produced, is_estimate, source_note)
  values (ws_main, p_cireng, '2026-12-01', 200, false, 'Rekap Desember awal');
  rec_dec_1 := public.period_reconciliation(ws_main, '2026-12-01');

  update public.production_volumes set units_produced = 500 where product_id = p_cireng and period = '2026-12-01';
  rec_dec_2 := public.period_reconciliation(ws_main, '2026-12-01');
  if (rec_dec_2->>'absorbed_total')::numeric <= (rec_dec_1->>'absorbed_total')::numeric then
    raise exception 'FAIL [8f]: higher production volume must increase absorbed_total in capacity mode';
  end if;

  update public.workspaces set capacity_mode = 'absorb_all' where id = ws_main;
  hpp_cireng_absorb_1 := (public.hpp_calculate(p_cireng, '2026-12-01')->>'unit_cost')::numeric;
  update public.production_volumes set units_produced = 1000 where product_id = p_cireng and period = '2026-12-01';
  hpp_cireng_absorb_2 := (public.hpp_calculate(p_cireng, '2026-12-01')->>'unit_cost')::numeric;
  if hpp_cireng_absorb_2 >= hpp_cireng_absorb_1 then
    raise exception 'FAIL [8g]: higher volume must lower unit HPP in absorb_all mode';
  end if;
  update public.workspaces set capacity_mode = 'capacity' where id = ws_main;

  -- 9. Provenance summary: Oct mixed vs Dec pure user_entry
  origin_oct := public.period_data_origin(ws_main, '2026-10-01');
  origin_dec := public.period_data_origin(ws_main, '2026-12-01');
  if not (origin_oct->>'has_seed_simulation')::boolean or (origin_oct->>'is_all_seed_simulation')::boolean then
    raise exception 'FAIL [9a]: Oct should be mixed simulation + user_entry: %', origin_oct;
  end if;
  if (origin_dec->>'has_seed_simulation')::boolean or (origin_dec->>'expense_user_count')::integer <> 8 then
    raise exception 'FAIL [9b]: Dec should be pure user_entry (8 tx): %', origin_dec;
  end if;

  -- 10. RLS isolation: another authenticated user cannot view ws_main rows
  perform set_config('request.jwt.claim.sub', u_other::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other::text, 'role', 'authenticated')::text, true);
  if (select count(*) from public.expenses where workspace_id = ws_main) <> 0
     or (select count(*) from public.products where workspace_id = ws_main) <> 0
     or (select count(*) from public.calculations where workspace_id = ws_main) <> 0
     or (select count(*) from public.expense_categories where workspace_id = ws_main) <> 0 then
    raise exception 'FAIL [10]: cross-workspace RLS isolation leaked rows';
  end if;
end $test$;

select 'ALL UNIFIED WORKSPACE, FOCUSED SEED & MULTI-PRODUCT TESTS PASSED' as result;
rollback;

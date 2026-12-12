-- Operational Expenses & Atomic ABC Sync verification (FASE 7 — 0007 & 0008)
-- Runs inside a rolled-back transaction so the database stays clean.
begin;

do $test$
declare
  u_owner uuid := gen_random_uuid();
  u_admin uuid := gen_random_uuid();
  u_other uuid := gen_random_uuid();
  ws_a uuid;
  ws_b uuid;
  ws_demo uuid;
  cat_listrik uuid;
  cat_bahan uuid;
  cat_wifi uuid;
  cat_unexp uuid;
  cat_gaji uuid;
  act_bar uuid;
  act_machine uuid;
  exp_pln_1 uuid;
  exp_pln_2 uuid;
  exp_mat uuid;
  exp_wifi uuid;
  exp_unexp uuid;
  exp_indiv uuid;
  rc_pln uuid;
  rc_amt numeric;
  rc_cnt integer;
  tpl_id uuid;
  gen_cnt integer;
  summary jsonb;
  recon jsonb;
  v_err boolean;
begin
  -- Create isolated test users in auth.users
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (u_owner, 'authenticated', 'authenticated', 'exp-owner@test.local', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (u_admin, 'authenticated', 'authenticated', 'exp-admin@test.local', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (u_other, 'authenticated', 'authenticated', 'exp-other@test.local', '{}'::jsonb, '{}'::jsonb, now(), now());

  -- Authenticate as u_owner and create ws_a
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  ws_a := public.create_workspace('Allamanda Test A');

  -- Add u_admin to ws_a as admin (using non-RLS insert)
  reset role;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws_a, u_admin, 'admin');

  -- Create ws_b as u_other for cross-tenant isolation tests
  perform set_config('request.jwt.claim.sub', u_other::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ws_b := public.create_workspace('Other Cafe B');

  -- Switch back to u_owner
  reset role;
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Seed 15 default categories idempotently
  gen_cnt := public.seed_default_expense_categories(ws_a);
  if gen_cnt <> 15 then
    raise exception 'FAIL [1]: expected 15 preset categories, got %', gen_cnt;
  end if;
  gen_cnt := public.seed_default_expense_categories(ws_a);
  if gen_cnt <> 0 then
    raise exception 'FAIL [1b]: second preset seed should insert 0, got %', gen_cnt;
  end if;

  select id into cat_listrik from public.expense_categories where workspace_id = ws_a and name = 'Listrik (PLN)';
  select id into cat_bahan   from public.expense_categories where workspace_id = ws_a and name = 'Pembelian Bahan Baku & Kemasan Resep';
  select id into cat_wifi    from public.expense_categories where workspace_id = ws_a and name = 'Internet & Wi-Fi';
  select id into cat_unexp   from public.expense_categories where workspace_id = ws_a and name = 'Pengeluaran Tak Terduga & Lain-lain';
  select id into cat_gaji    from public.expense_categories where workspace_id = ws_a and name = 'Gaji & Upah Barista';

  -- Create 2 ABC activities & configure 100% default allocation for Listrik
  insert into public.activities (workspace_id, name, cost_class, driver_name)
    values (ws_a, 'Peracikan Bar', 'labor', 'menit') returning id into act_bar;
  insert into public.activities (workspace_id, name, cost_class, driver_name)
    values (ws_a, 'Mesin Espresso', 'overhead', 'shot') returning id into act_machine;

  perform public.save_category_default_allocations(
    cat_listrik,
    jsonb_build_array(
      jsonb_build_object('activity_id', act_machine, 'share_pct', '75'),
      jsonb_build_object('activity_id', act_bar, 'share_pct', '25')
    )
  );

  -- 2. Direct client INSERT into public.expenses MUST be rejected by RLS
  v_err := false;
  begin
    insert into public.expenses (workspace_id, category_id, name, classification, amount, transaction_date, period)
      values (ws_a, cat_wifi, 'Bypass Insert', 'period_expense', 100000, '2026-10-05', '2026-10-01');
  exception when insufficient_privilege then
    v_err := true;
  end;
  if not v_err then
    raise exception 'FAIL [2]: direct INSERT into expenses was not blocked by RLS';
  end if;

  -- 3. Two PLN tokens in Oct roll up into ONE resource_costs row with auto-copied 75/25 allocations
  exp_pln_1 := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_listrik, 'name', 'Token PLN #1',
    'classification', 'abc_overhead', 'amount', '1180000',
    'transaction_date', '2026-10-05', 'period', '2026-10-01',
    'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Bukti PLN #1'
  ));
  exp_pln_2 := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_listrik, 'name', 'Token PLN #2',
    'classification', 'abc_overhead', 'amount', '1020000',
    'transaction_date', '2026-10-19', 'period', '2026-10-01',
    'payment_method', 'bank_transfer', 'is_estimate', true, 'source_note', 'Perkiraan token #2'
  ));

  select count(*), min(id::text)::uuid, sum(amount)
    into rc_cnt, rc_pln, rc_amt
    from public.resource_costs
   where workspace_id = ws_a and period = '2026-10-01' and source_type = 'expense_ledger';

  if rc_cnt <> 1 or rc_amt <> 2200000 then
    raise exception 'FAIL [3]: expected 1 rolled-up PLN pool = 2200000, got cnt=% amt=%', rc_cnt, rc_amt;
  end if;

  -- Check bool_or(is_estimate) = true because exp_pln_2 is estimate
  if not (select is_estimate from public.resource_costs where id = rc_pln) then
    raise exception 'FAIL [3b]: rolled-up pool should be is_estimate=true when any child is estimate';
  end if;

  -- Check auto-copied default allocations sum to 100
  if (select coalesce(sum(share_pct), 0) from public.resource_allocations where resource_cost_id = rc_pln) <> 100 then
    raise exception 'FAIL [3c]: default allocations were not auto-copied to rolled-up pool';
  end if;

  -- 4. Manual UPDATE/DELETE on expense_ledger resource_cost MUST be rejected by trigger
  v_err := false;
  begin
    update public.resource_costs set amount = 999999 where id = rc_pln;
  exception when others then
    v_err := sqlerrm like '%Pengeluaran Operasional%';
  end;
  if not v_err then
    raise exception 'FAIL [4a]: manual UPDATE on expense_ledger resource_cost was allowed';
  end if;

  v_err := false;
  begin
    delete from public.resource_costs where id = rc_pln;
  exception when others then
    v_err := sqlerrm like '%Pengeluaran Operasional%';
  end;
  if not v_err then
    raise exception 'FAIL [4b]: manual DELETE on expense_ledger resource_cost was allowed';
  end if;

  -- 5. Non-ABC expenses (direct_material, period_expense, unexpected_expense) NEVER create resource_costs
  exp_mat := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_bahan, 'name', 'Invoice Biji Kopi 10kg',
    'classification', 'direct_material', 'amount', '2800000',
    'transaction_date', '2026-10-02', 'period', '2026-10-01',
    'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Nota Roastery'
  ));
  exp_wifi := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_wifi, 'name', 'Biznet Wi-Fi',
    'classification', 'period_expense', 'amount', '485000',
    'transaction_date', '2026-10-07', 'period', '2026-10-01',
    'payment_method', 'bank_transfer', 'is_estimate', false, 'source_note', 'Invoice Biznet'
  ));
  exp_unexp := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_unexp, 'name', 'Pipa Bocor',
    'classification', 'unexpected_expense', 'amount', '385000',
    'transaction_date', '2026-10-12', 'period', '2026-10-01',
    'payment_method', 'cash', 'is_estimate', false, 'source_note', 'Kwitansi tukang'
  ));

  select count(*) into rc_cnt from public.resource_costs where workspace_id = ws_a and period = '2026-10-01';
  if rc_cnt <> 1 then
    raise exception 'FAIL [5]: non-ABC expenses leaked into resource_costs (cnt=%)', rc_cnt;
  end if;

  -- 6. Individual allocation mode creates its own dedicated resource_costs row
  exp_indiv := public.save_expense(jsonb_build_object(
    'workspace_id', ws_a, 'category_id', cat_gaji, 'name', 'Bonus Barista Khusus',
    'classification', 'abc_labor', 'amount', '500000',
    'transaction_date', '2026-10-28', 'period', '2026-10-01',
    'payment_method', 'cash', 'is_estimate', false, 'source_note', 'Slip bonus',
    'allocation_mode', 'individual',
    'allocations', jsonb_build_array(jsonb_build_object('activity_id', act_bar, 'share_pct', '100'))
  ));

  -- 7. Summary & Reconciliation RPCs return exact TEXT numerics with sync_gap = 0
  summary := public.expense_period_summary(ws_a, '2026-10-01');
  if (summary->>'total_all')::numeric <> 6370000
     or (summary->>'abc_eligible_total')::numeric <> 2700000
     or (summary->>'direct_material_total')::numeric <> 2800000
     or (summary->>'period_expense_total')::numeric <> 485000
     or (summary->>'unexpected_expense_total')::numeric <> 385000 then
    raise exception 'FAIL [7a]: expense_period_summary mismatch: %', summary;
  end if;

  recon := public.full_cost_reconciliation(ws_a, '2026-10-01');
  if (recon->>'sync_gap')::numeric <> 0
     or (recon->>'resource_total')::numeric <> 2700000
     or (recon->>'unallocated_total')::numeric <> 0 then
    raise exception 'FAIL [7b]: full_cost_reconciliation mismatch: %', recon;
  end if;

  -- 8. Moving exp_pln_2 to unexpected_expense updates PLN pool down to 1,180,000 & is_estimate=false
  perform public.save_expense(jsonb_build_object(
    'id', exp_pln_2, 'workspace_id', ws_a, 'category_id', cat_unexp,
    'name', 'Token PLN #2 (reclassified)', 'classification', 'unexpected_expense',
    'amount', '1020000', 'transaction_date', '2026-10-19', 'period', '2026-10-01',
    'payment_method', 'bank_transfer', 'is_estimate', true, 'source_note', 'Reclass'
  ));
  select amount into rc_amt from public.resource_costs where id = rc_pln;
  if rc_amt <> 1180000 or (select is_estimate from public.resource_costs where id = rc_pln) then
    raise exception 'FAIL [8]: PLN pool failed to recompute after reclass (amt=%)', rc_amt;
  end if;

  -- 9. Deleting exp_pln_1 removes empty PLN resource_cost pool completely
  perform public.delete_expense(exp_pln_1);
  if exists (select 1 from public.resource_costs where id = rc_pln) then
    raise exception 'FAIL [9]: empty PLN pool was not cleaned up after deleting last child expense';
  end if;

  -- 10. Recurring expense template idempotency
  insert into public.recurring_expense_templates (
    workspace_id, category_id, name, classification, default_amount, payment_method, day_of_month
  ) values (
    ws_a, cat_wifi, 'Internet Bulanan Rutin', 'period_expense', 485000, 'bank_transfer', 7
  ) returning id into tpl_id;

  gen_cnt := public.apply_recurring_expenses(ws_a, '2026-11-01');
  if gen_cnt <> 1 then
    raise exception 'FAIL [10a]: expected 1 generated recurring expense, got %', gen_cnt;
  end if;
  gen_cnt := public.apply_recurring_expenses(ws_a, '2026-11-01');
  if gen_cnt <> 0 then
    raise exception 'FAIL [10b]: duplicate recurring generation should insert 0, got %', gen_cnt;
  end if;

  -- 11. Cross-tenant isolation: u_other cannot read or mutate ws_a expenses
  reset role;
  perform set_config('request.jwt.claim.sub', u_other::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  if (select count(*) from public.expenses where workspace_id = ws_a) <> 0 then
    raise exception 'FAIL [11a]: u_other can read ws_a expenses';
  end if;

  v_err := false;
  begin
    perform public.delete_expense(exp_wifi);
  exception when others then
    v_err := true;
  end;
  if not v_err then
    raise exception 'FAIL [11b]: u_other deleted ws_a expense';
  end if;

  -- 12. delete_demo_workspace guards: rejects non-demo ws_a and rejects admin
  reset role;
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_err := false;
  begin
    perform public.delete_demo_workspace(ws_a);
  exception when others then
    v_err := sqlerrm like '%Hanya workspace demo%';
  end;
  if not v_err then
    raise exception 'FAIL [12a]: delete_demo_workspace allowed deleting non-demo workspace';
  end if;

  -- Verify admin cannot delete a demo workspace even when is_demo=true
  ws_demo := public.create_workspace('Demo Guard WS');
  reset role;
  update public.workspaces set is_demo = true where id = ws_demo;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws_demo, u_admin, 'admin');

  perform set_config('request.jwt.claim.sub', u_admin::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_err := false;
  begin
    perform public.delete_demo_workspace(ws_demo);
  exception when others then
    v_err := sqlerrm like '%Pemilik%';
  end;
  if not v_err then
    raise exception 'FAIL [12b]: admin was allowed to delete demo workspace';
  end if;

  -- Owner CAN delete ws_demo cleanly
  reset role;
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.delete_demo_workspace(ws_demo);
end $test$;

select 'ALL OPERATIONAL EXPENSE & ATOMIC SYNC TESTS PASSED' as result;
rollback;

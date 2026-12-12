-- Allamanda HPP - migration 0008: Operational Expense atomic RPCs, summary, reconciliation, & safe demo delete
-- Guardrails:
--   - Does NOT modify frozen migrations 0001..0006, hpp_calculate, activity_rates, price_suggest, or save_calculation.
--   - Summary & reconciliation RPCs return all NUMERIC values serialized as TEXT for exact Decimal parsing in Dart.
--   - Atomic synchronization keeps resource_costs identical to SUM(abc-eligible expenses) without double counting.

-- ---------------------------------------------------------------- 1. Auth & membership helper
create or replace function public._assert_workspace_access(
  p_workspace uuid,
  p_require_owner boolean default false
) returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if current_setting('role', true) in ('anon', 'authenticated')
     or (not exists (select 1 from pg_roles where rolname = session_user and rolsuper)
         and current_setting('role', true) <> 'service_role') then
    if auth.uid() is null then
      raise exception 'not authenticated';
    end if;
    if p_workspace is null or not public.is_member(p_workspace) then
      raise exception 'Workspace tidak ditemukan atau tidak ada akses';
    end if;
    if p_require_owner and not exists (
      select 1 from public.workspace_members m
       where m.workspace_id = p_workspace
         and m.user_id = auth.uid()
         and m.role = 'owner'
    ) then
      raise exception 'Aksi ini hanya dapat dilakukan oleh Pemilik workspace';
    end if;
  end if;
end $$;

revoke all on function public._assert_workspace_access(uuid, boolean) from public;

-- ---------------------------------------------------------------- 2. Internal atomic sync helpers
create or replace function public._copy_category_default_allocations(
  p_workspace uuid,
  p_category uuid,
  p_resource_cost uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cnt integer;
  v_sum numeric;
begin
  -- Do not overwrite if resource_cost already has custom allocations.
  if exists (select 1 from public.resource_allocations where resource_cost_id = p_resource_cost) then
    return;
  end if;

  select count(*), coalesce(sum(share_pct), 0)
    into v_cnt, v_sum
    from public.expense_category_default_allocations
   where workspace_id = p_workspace
     and category_id = p_category;

  if v_cnt > 0 and v_sum = 100 then
    set constraints all deferred;
    insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
    select p_workspace, p_resource_cost, activity_id, share_pct
      from public.expense_category_default_allocations
     where workspace_id = p_workspace
       and category_id = p_category;
  end if;
end $$;

revoke all on function public._copy_category_default_allocations(uuid, uuid, uuid) from public;

create or replace function public._sync_category_expense_pool(
  p_workspace uuid,
  p_category uuid,
  p_period date
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cnt integer;
  v_est_cnt integer;
  v_act_cnt integer;
  v_sum numeric;
  v_any_est boolean;
  v_cat_name text;
  v_note text;
  v_rc_id uuid;
  v_prev_sync text := coalesce(current_setting('allamanda.expense_sync', true), '');
begin
  if p_category is null or p_period is null then
    return null;
  end if;

  perform set_config('allamanda.expense_sync', '1', true);

  select count(*),
         count(*) filter (where is_estimate),
         count(*) filter (where not is_estimate),
         coalesce(sum(amount), 0),
         coalesce(bool_or(is_estimate), true)
    into v_cnt, v_est_cnt, v_act_cnt, v_sum, v_any_est
    from public.expenses
   where workspace_id = p_workspace
     and category_id = p_category
     and period = p_period
     and allocation_mode = 'category_pool'
     and classification in ('abc_labor', 'abc_overhead');

  select id into v_rc_id
    from public.resource_costs
   where workspace_id = p_workspace
     and source_type = 'expense_ledger'
     and expense_category_id = p_category
     and period = p_period;

  if v_cnt = 0 then
    if v_rc_id is not null then
      update public.expenses
         set resource_cost_id = null
       where workspace_id = p_workspace
         and resource_cost_id = v_rc_id;
      delete from public.resource_costs where id = v_rc_id;
    end if;
    perform set_config('allamanda.expense_sync', v_prev_sync, true);
    return null;
  end if;

  select name into v_cat_name
    from public.expense_categories
   where workspace_id = p_workspace and id = p_category;

  v_note := 'Agregasi ' || v_cnt || ' transaksi pengeluaran (' ||
            v_act_cnt || ' aktual, ' || v_est_cnt || ' estimasi)';

  if v_rc_id is null then
    insert into public.resource_costs (
      workspace_id, period, name, amount, is_estimate, source_note,
      source_type, expense_category_id, source_expense_id
    ) values (
      p_workspace, p_period, coalesce(v_cat_name, 'Biaya Operasional'),
      v_sum, v_any_est, v_note,
      'expense_ledger', p_category, null
    )
    returning id into v_rc_id;

    perform public._copy_category_default_allocations(p_workspace, p_category, v_rc_id);
  else
    update public.resource_costs
       set name = coalesce(v_cat_name, name),
           amount = v_sum,
           is_estimate = v_any_est,
           source_note = v_note
     where id = v_rc_id;
  end if;

  update public.expenses
     set resource_cost_id = v_rc_id
   where workspace_id = p_workspace
     and category_id = p_category
     and period = p_period
     and allocation_mode = 'category_pool'
     and classification in ('abc_labor', 'abc_overhead')
     and resource_cost_id is distinct from v_rc_id;

  perform set_config('allamanda.expense_sync', v_prev_sync, true);
  return v_rc_id;
end $$;

revoke all on function public._sync_category_expense_pool(uuid, uuid, date) from public;

create or replace function public._sync_individual_expense_pool(
  p_expense_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_exp public.expenses%rowtype;
  v_rc_id uuid;
  v_note text;
  v_prev_sync text := coalesce(current_setting('allamanda.expense_sync', true), '');
begin
  perform set_config('allamanda.expense_sync', '1', true);

  select * into v_exp from public.expenses where id = p_expense_id;

  select id into v_rc_id
    from public.resource_costs
   where source_type = 'expense_ledger'
     and source_expense_id = p_expense_id;

  if v_exp.id is null or v_exp.allocation_mode <> 'individual'
     or v_exp.classification not in ('abc_labor', 'abc_overhead') then
    if v_rc_id is not null then
      update public.expenses set resource_cost_id = null where id = p_expense_id and resource_cost_id = v_rc_id;
      delete from public.resource_costs where id = v_rc_id;
    end if;
    perform set_config('allamanda.expense_sync', v_prev_sync, true);
    return null;
  end if;

  v_note := coalesce(nullif(btrim(v_exp.source_note), ''), 'Transaksi pengeluaran individu');

  if v_rc_id is null then
    insert into public.resource_costs (
      workspace_id, period, name, amount, is_estimate, source_note,
      source_type, expense_category_id, source_expense_id
    ) values (
      v_exp.workspace_id, v_exp.period, v_exp.name,
      v_exp.amount, v_exp.is_estimate, v_note,
      'expense_ledger', null, v_exp.id
    )
    returning id into v_rc_id;

    perform public._copy_category_default_allocations(v_exp.workspace_id, v_exp.category_id, v_rc_id);
  else
    update public.resource_costs
       set period = v_exp.period,
           name = v_exp.name,
           amount = v_exp.amount,
           is_estimate = v_exp.is_estimate,
           source_note = v_note
     where id = v_rc_id;
  end if;

  if v_exp.resource_cost_id is distinct from v_rc_id then
    update public.expenses set resource_cost_id = v_rc_id where id = v_exp.id;
  end if;

  perform set_config('allamanda.expense_sync', v_prev_sync, true);
  return v_rc_id;
end $$;

revoke all on function public._sync_individual_expense_pool(uuid) from public;

-- ---------------------------------------------------------------- 3. Seed 15 preset categories (idempotent)
create or replace function public.seed_default_expense_categories(p_workspace uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer := 0;
begin
  perform public._assert_workspace_access(p_workspace, false);

  with presets(name, default_classification, description, sort_order) as (
    values
      ('Gaji & Upah Barista', 'abc_labor'::public.expense_classification, 'Gaji pokok barista, uang lembur produksi, bonus shift bar', 10),
      ('Gaji Admin & Non-Produksi', 'period_expense'::public.expense_classification, 'Gaji kasir murni, admin pembukuan, atau staf non-produksi', 20),
      ('Listrik (PLN)', 'abc_overhead'::public.expense_classification, 'Token prabayar atau tagihan pascabayar listrik produksi/bar', 30),
      ('Air (PDAM & Sanitasi)', 'abc_overhead'::public.expense_classification, 'Tagihan PDAM dan air cuci peralatan bar', 40),
      ('Gas (LPG Dapur/Oven)', 'abc_overhead'::public.expense_classification, 'Isi ulang tabung LPG untuk oven pastry dan pantry', 50),
      ('Sewa Area Produksi', 'abc_overhead'::public.expense_classification, 'Porsi sewa tempat untuk bar, dapur, dan penyimpanan bahan', 60),
      ('Sewa Area Non-Produksi', 'period_expense'::public.expense_classification, 'Porsi sewa area duduk pelanggan (dine-in), teras, dan parkir', 70),
      ('Kebersihan & Sanitasi', 'abc_overhead'::public.expense_classification, 'Chemical mesin kopi, sabun food-grade, disinfektan, lap bar', 80),
      ('Perawatan Mesin Rutin', 'abc_overhead'::public.expense_classification, 'Servis berkala, gasket group head, descaling, kalibrasi grinder', 90),
      ('Perlengkapan Operasional Non-Resep', 'abc_overhead'::public.expense_classification, 'Tisu, plastik sampah, lakban, plastik carrier non-resep', 100),
      ('Penyusutan Peralatan', 'abc_overhead'::public.expense_classification, 'Alokasi non-kas penyusutan mesin espresso, grinder, oven, chiller', 110),
      ('Internet & Wi-Fi', 'period_expense'::public.expense_classification, 'Tagihan internet bulanan dan Wi-Fi untuk pelanggan', 120),
      ('Pembelian Bahan Baku & Kemasan Resep', 'direct_material'::public.expense_classification, 'Invoice kopi, susu, sirup, cup, tutup, sedotan resep (non-ABC agar tidak dobel)', 130),
      ('Pemasaran, Admin & Bank', 'period_expense'::public.expense_classification, 'Iklan media sosial, cetak promo/menu, admin bank, iuran lingkungan', 140),
      ('Pengeluaran Tak Terduga & Lain-lain', 'unexpected_expense'::public.expense_classification, 'Perbaikan mendadak/darurat, kerusakan tak terduga, denda', 150)
  ),
  ins as (
    insert into public.expense_categories (
      workspace_id, name, default_classification, description, is_system_preset, sort_order
    )
    select p_workspace, p.name, p.default_classification, p.description, true, p.sort_order
      from presets p
    on conflict (workspace_id, name) do nothing
    returning id
  )
  select count(*) into v_inserted from ins;

  return v_inserted;
end $$;

-- ---------------------------------------------------------------- 4. Atomic save of category default allocations
create or replace function public.save_category_default_allocations(
  p_category uuid,
  p_items jsonb
) returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ws uuid;
  v_total numeric;
begin
  select workspace_id into v_ws
    from public.expense_categories
   where id = p_category;

  if v_ws is null then
    raise exception 'Kategori pengeluaran tidak ditemukan atau tidak ada akses';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Daftar alokasi default harus berupa array JSON';
  end if;

  set constraints all deferred;
  delete from public.expense_category_default_allocations where category_id = p_category;

  if jsonb_array_length(p_items) = 0 then
    return;
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_items) i
     where i->>'activity_id' is null
        or btrim(i->>'activity_id') = ''
        or i->>'share_pct' is null
        or btrim(i->>'share_pct') = ''
        or (i->>'share_pct')::numeric <= 0
  ) then
    raise exception 'Setiap baris alokasi wajib memiliki aktivitas dan persentase lebih dari 0';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_items) i
     group by (i->>'activity_id')::uuid
    having count(*) > 1
  ) then
    raise exception 'Aktivitas tidak boleh dobel dalam satu alokasi';
  end if;

  select coalesce(sum((i->>'share_pct')::numeric), 0) into v_total
    from jsonb_array_elements(p_items) i;

  if v_total <> 100 then
    raise exception 'Total alokasi default kategori harus tepat 100 persen (sekarang %)', v_total;
  end if;

  insert into public.expense_category_default_allocations (
    workspace_id, category_id, activity_id, share_pct
  )
  select v_ws, p_category, (i->>'activity_id')::uuid, (i->>'share_pct')::numeric
    from jsonb_array_elements(p_items) i;
end $$;

-- ---------------------------------------------------------------- 5. Atomic create/update expense + ABC sync
create or replace function public.save_expense(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_ws uuid;
  v_old public.expenses%rowtype;
  v_is_update boolean := false;
  v_cat_id uuid;
  v_name text;
  v_class public.expense_classification;
  v_amount numeric;
  v_tx_date date;
  v_period date;
  v_method public.payment_method;
  v_notes text;
  v_receipt text;
  v_is_est boolean;
  v_src_note text;
  v_alloc_mode public.expense_allocation_mode;
  v_tpl_id uuid;
  v_uid uuid := auth.uid();
  v_rc_id uuid;
  v_custom_alloc jsonb;
  v_prev_sync text := coalesce(current_setting('allamanda.expense_sync', true), '');
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload pengeluaran tidak valid';
  end if;

  if nullif(btrim(p_payload->>'id'), '') is not null then
    v_id := (p_payload->>'id')::uuid;
    select * into v_old from public.expenses where id = v_id;
    if found then
      v_is_update := true;
      v_ws := v_old.workspace_id;
    else
      v_ws := (p_payload->>'workspace_id')::uuid;
    end if;
  else
    v_ws := (p_payload->>'workspace_id')::uuid;
  end if;

  perform public._assert_workspace_access(v_ws, false);

  v_cat_id := (p_payload->>'category_id')::uuid;
  if v_cat_id is null or not exists (
    select 1 from public.expense_categories
     where id = v_cat_id and workspace_id = v_ws
  ) then
    raise exception 'Kategori pengeluaran tidak ditemukan pada workspace ini';
  end if;

  v_name := btrim(coalesce(p_payload->>'name', ''));
  if v_name = '' then
    raise exception 'Nama pengeluaran wajib diisi';
  end if;

  v_class := (p_payload->>'classification')::public.expense_classification;
  v_amount := (p_payload->>'amount')::numeric;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Nominal pengeluaran harus lebih dari 0';
  end if;

  v_tx_date := (p_payload->>'transaction_date')::date;
  if v_tx_date is null then
    raise exception 'Tanggal transaksi wajib diisi';
  end if;

  v_period := coalesce(
    (nullif(btrim(p_payload->>'period'), ''))::date,
    date_trunc('month', v_tx_date)::date
  );
  if extract(day from v_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;

  v_method := coalesce(
    nullif(btrim(p_payload->>'payment_method'), '')::public.payment_method,
    'bank_transfer'::public.payment_method
  );
  v_notes := nullif(btrim(coalesce(p_payload->>'notes', '')), '');
  v_receipt := nullif(btrim(coalesce(p_payload->>'receipt_path', '')), '');
  v_is_est := coalesce((p_payload->>'is_estimate')::boolean, true);
  v_src_note := nullif(btrim(coalesce(p_payload->>'source_note', '')), '');
  if not v_is_est and v_src_note is null then
    raise exception 'Data berstatus Aktual wajib menyertakan catatan bukti/sumber';
  end if;

  v_alloc_mode := coalesce(
    nullif(btrim(p_payload->>'allocation_mode'), '')::public.expense_allocation_mode,
    'category_pool'::public.expense_allocation_mode
  );
  if v_class not in ('abc_labor', 'abc_overhead') then
    v_alloc_mode := 'category_pool';
  end if;

  v_tpl_id := nullif(btrim(coalesce(p_payload->>'recurring_template_id', '')), '')::uuid;

  perform set_config('allamanda.expense_sync', '1', true);
  set constraints all deferred;

  if v_is_update then
    update public.expenses
       set category_id = v_cat_id,
           name = v_name,
           classification = v_class,
           amount = v_amount,
           transaction_date = v_tx_date,
           period = v_period,
           payment_method = v_method,
           notes = v_notes,
           receipt_path = case
             when p_payload ? 'receipt_path' then v_receipt
             else receipt_path
           end,
           is_estimate = v_is_est,
           source_note = v_src_note,
           allocation_mode = v_alloc_mode,
           resource_cost_id = case
             when v_class not in ('abc_labor', 'abc_overhead') then null
             when v_old.allocation_mode is distinct from v_alloc_mode
                  or v_old.category_id is distinct from v_cat_id
                  or v_old.period is distinct from v_period then null
             else resource_cost_id
           end,
           updated_by = coalesce(v_uid, updated_by)
     where id = v_id;

    -- Re-sync old pool if moved out of previous category/period/mode/classification.
    if v_old.classification in ('abc_labor', 'abc_overhead') then
      if v_old.allocation_mode = 'category_pool' and (
        v_class not in ('abc_labor', 'abc_overhead')
        or v_alloc_mode <> 'category_pool'
        or v_old.category_id <> v_cat_id
        or v_old.period <> v_period
      ) then
        perform public._sync_category_expense_pool(v_ws, v_old.category_id, v_old.period);
      elsif v_old.allocation_mode = 'individual' and (
        v_class not in ('abc_labor', 'abc_overhead')
        or v_alloc_mode <> 'individual'
      ) then
        perform public._sync_individual_expense_pool(v_id);
      end if;
    end if;
  else
    insert into public.expenses (
      id, workspace_id, category_id, name, classification, amount,
      transaction_date, period, payment_method, notes, receipt_path,
      is_estimate, source_note, allocation_mode, resource_cost_id,
      recurring_template_id, created_by, updated_by
    ) values (
      coalesce(v_id, gen_random_uuid()), v_ws, v_cat_id, v_name, v_class, v_amount,
      v_tx_date, v_period, v_method, v_notes, v_receipt,
      v_is_est, v_src_note, v_alloc_mode, null,
      v_tpl_id, v_uid, v_uid
    )
    returning id into v_id;
  end if;

  -- Sync destination ABC pool if eligible.
  if v_class in ('abc_labor', 'abc_overhead') then
    if v_alloc_mode = 'category_pool' then
      v_rc_id := public._sync_category_expense_pool(v_ws, v_cat_id, v_period);
    else
      v_rc_id := public._sync_individual_expense_pool(v_id);
    end if;

    -- Optional inline allocation items submitted with the form.
    v_custom_alloc := p_payload->'allocations';
    if v_rc_id is not null and v_custom_alloc is not null
       and jsonb_typeof(v_custom_alloc) = 'array'
       and jsonb_array_length(v_custom_alloc) > 0 then
      perform public.save_allocations(v_rc_id, v_custom_alloc);
    end if;
  end if;

  perform set_config('allamanda.expense_sync', v_prev_sync, true);
  return v_id;
end $$;

-- ---------------------------------------------------------------- 6. Atomic delete expense + ABC pool recompute
create or replace function public.delete_expense(p_expense uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.expenses%rowtype;
  v_prev_sync text := coalesce(current_setting('allamanda.expense_sync', true), '');
begin
  select * into v_old from public.expenses where id = p_expense;
  if not found then
    raise exception 'Transaksi pengeluaran tidak ditemukan atau tidak ada akses';
  end if;

  perform public._assert_workspace_access(v_old.workspace_id, false);
  perform set_config('allamanda.expense_sync', '1', true);
  set constraints all deferred;

  delete from public.expenses where id = p_expense;

  if v_old.classification in ('abc_labor', 'abc_overhead') then
    if v_old.allocation_mode = 'category_pool' then
      perform public._sync_category_expense_pool(v_old.workspace_id, v_old.category_id, v_old.period);
    else
      delete from public.resource_costs
       where source_type = 'expense_ledger'
         and source_expense_id = p_expense;
    end if;
  end if;

  perform set_config('allamanda.expense_sync', v_prev_sync, true);
end $$;

-- ---------------------------------------------------------------- 7. Idempotent monthly recurring expense generation
create or replace function public.apply_recurring_expenses(
  p_workspace uuid,
  p_period date,
  p_template_ids uuid[] default null
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tpl public.recurring_expense_templates%rowtype;
  v_created integer := 0;
  v_tx_date date;
begin
  perform public._assert_workspace_access(p_workspace, false);
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;

  for v_tpl in
    select * from public.recurring_expense_templates
     where workspace_id = p_workspace
       and is_active = true
       and (p_template_ids is null or id = any(p_template_ids))
     order by day_of_month asc, name asc
  loop
    if exists (
      select 1 from public.expenses e
       where e.recurring_template_id = v_tpl.id
         and e.period = p_period
    ) then
      continue;
    end if;

    v_tx_date := (p_period + (v_tpl.day_of_month - 1))::date;

    perform public.save_expense(jsonb_build_object(
      'workspace_id', p_workspace,
      'category_id', v_tpl.category_id,
      'name', v_tpl.name,
      'classification', v_tpl.classification,
      'amount', v_tpl.default_amount::text,
      'transaction_date', v_tx_date::text,
      'period', p_period::text,
      'payment_method', v_tpl.payment_method,
      'notes', v_tpl.notes,
      'is_estimate', v_tpl.is_estimate_default,
      'source_note', v_tpl.source_note_default,
      'allocation_mode', v_tpl.allocation_mode,
      'recurring_template_id', v_tpl.id
    ));
    v_created := v_created + 1;
  end loop;

  return v_created;
end $$;

-- ---------------------------------------------------------------- 8. Monthly expense summary RPC (exact TEXT numerics)
create or replace function public.expense_period_summary(
  p_workspace uuid,
  p_period date
) returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_prev_period date;
  v_total numeric;
  v_cash numeric;
  v_non_cash numeric;
  v_direct numeric;
  v_abc_labor numeric;
  v_abc_ovh numeric;
  v_period numeric;
  v_unexp numeric;
  v_tx_count integer;
  v_est_count integer;
  v_prev_total numeric;
  v_by_cat jsonb;
begin
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace) then
    raise exception 'Workspace tidak ditemukan atau tidak ada akses';
  end if;

  v_prev_period := (p_period - interval '1 month')::date;

  select coalesce(sum(amount), 0),
         coalesce(sum(amount) filter (where payment_method <> 'non_cash'), 0),
         coalesce(sum(amount) filter (where payment_method = 'non_cash'), 0),
         coalesce(sum(amount) filter (where classification = 'direct_material'), 0),
         coalesce(sum(amount) filter (where classification = 'abc_labor'), 0),
         coalesce(sum(amount) filter (where classification = 'abc_overhead'), 0),
         coalesce(sum(amount) filter (where classification = 'period_expense'), 0),
         coalesce(sum(amount) filter (where classification = 'unexpected_expense'), 0),
         count(*),
         count(*) filter (where is_estimate)
    into v_total, v_cash, v_non_cash, v_direct, v_abc_labor, v_abc_ovh,
         v_period, v_unexp, v_tx_count, v_est_count
    from public.expenses
   where workspace_id = p_workspace
     and period = p_period;

  select coalesce(sum(amount), 0)
    into v_prev_total
    from public.expenses
   where workspace_id = p_workspace
     and period = v_prev_period;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'category_id', c.category_id,
        'category_name', c.category_name,
        'classification', c.default_classification,
        'transaction_count', c.tx_cnt,
        'total_amount', c.tot::text,
        'abc_amount', c.abc_tot::text,
        'cash_amount', c.cash_tot::text
      ) order by c.tot desc, c.category_name asc
    ),
    '[]'::jsonb
  ) into v_by_cat
  from (
    select ec.id as category_id,
           ec.name as category_name,
           ec.default_classification,
           count(e.id) as tx_cnt,
           coalesce(sum(e.amount), 0) as tot,
           coalesce(sum(e.amount) filter (where e.classification in ('abc_labor', 'abc_overhead')), 0) as abc_tot,
           coalesce(sum(e.amount) filter (where e.payment_method <> 'non_cash'), 0) as cash_tot
      from public.expenses e
      join public.expense_categories ec on ec.id = e.category_id
     where e.workspace_id = p_workspace
       and e.period = p_period
     group by ec.id, ec.name, ec.default_classification
  ) c;

  return jsonb_build_object(
    'period', p_period,
    'previous_period', v_prev_period,
    'transaction_count', v_tx_count,
    'estimate_count', v_est_count,
    'total_all', v_total::text,
    'total_cash', v_cash::text,
    'total_non_cash', v_non_cash::text,
    'direct_material_total', v_direct::text,
    'abc_labor_total', v_abc_labor::text,
    'abc_overhead_total', v_abc_ovh::text,
    'abc_eligible_total', (v_abc_labor + v_abc_ovh)::text,
    'period_expense_total', v_period::text,
    'unexpected_expense_total', v_unexp::text,
    'previous_period_total', v_prev_total::text,
    'delta_vs_previous', (v_total - v_prev_total)::text,
    'by_category', v_by_cat
  );
end $$;

-- ---------------------------------------------------------------- 9. Full 3-tier Expense-to-ABC Reconciliation RPC
create or replace function public.full_cost_reconciliation(
  p_workspace uuid,
  p_period date
) returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_exp jsonb;
  v_recon jsonb;
  v_manual_rc numeric;
  v_synced_rc numeric;
  v_abc_exp numeric;
  v_theo_mat numeric;
  v_direct_inv numeric;
begin
  v_exp := public.expense_period_summary(p_workspace, p_period);
  v_recon := public.period_reconciliation(p_workspace, p_period);

  select coalesce(sum(amount) filter (where source_type = 'manual'), 0),
         coalesce(sum(amount) filter (where source_type = 'expense_ledger'), 0)
    into v_manual_rc, v_synced_rc
    from public.resource_costs
   where workspace_id = p_workspace
     and period = p_period;

  -- Theoretical recipe direct material consumption (indicative backtest vs invoices)
  select coalesce(sum(
    (v.units_produced / p.yield_qty) *
    (ri.qty_base / (1 - ing.waste_pct) * (ing.purchase_price / ing.purchase_qty_base))
  ), 0)
    into v_theo_mat
    from public.production_volumes v
    join public.products p on p.id = v.product_id
    join public.recipe_items ri on ri.product_id = p.id
    join public.ingredients ing on ing.id = ri.ingredient_id
   where v.workspace_id = p_workspace
     and v.period = p_period;

  v_abc_exp := (v_exp->>'abc_eligible_total')::numeric;
  v_direct_inv := (v_exp->>'direct_material_total')::numeric;

  return jsonb_build_object(
    'period', p_period,
    'expense_summary', v_exp,
    'abc_eligible_expense_total', v_abc_exp::text,
    'synced_resource_cost_total', v_synced_rc::text,
    'manual_resource_cost_total', v_manual_rc::text,
    'sync_gap', (v_abc_exp - v_synced_rc)::text,
    'resource_total', ((v_recon->>'resource_total')::numeric)::text,
    'allocated_total', ((v_recon->>'allocated_total')::numeric)::text,
    'unallocated_total', ((v_recon->>'unallocated_total')::numeric)::text,
    'absorbed_total', ((v_recon->>'absorbed_total')::numeric)::text,
    'unused_total', ((v_recon->>'unused_total')::numeric)::text,
    'direct_material_invoices', v_direct_inv::text,
    'theoretical_recipe_material', v_theo_mat::text,
    'material_purchase_variance', (v_direct_inv - v_theo_mat)::text,
    'activities', v_recon->'activities'
  );
end $$;

-- ---------------------------------------------------------------- 10. Safe demo workspace delete (owner + is_demo only)
create or replace function public.delete_demo_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_demo boolean;
  v_prev_sync text := coalesce(current_setting('allamanda.expense_sync', true), '');
begin
  perform public._assert_workspace_access(p_workspace, true);

  select is_demo into v_is_demo
    from public.workspaces
   where id = p_workspace;

  if v_is_demo is null then
    raise exception 'Workspace tidak ditemukan atau tidak ada akses';
  end if;

  if not v_is_demo then
    raise exception 'Hanya workspace demo yang dapat dihapus melalui fungsi ini';
  end if;

  perform set_config('allamanda.expense_sync', '1', true);
  -- Delete workspace; ON DELETE CASCADE safely clears child tables including
  -- calculations (trg_calc_no_delete allows when parent workspace is gone) and
  -- ingredient_price_history (trg_price_history_no_delete allows when parent workspace is gone).
  delete from public.expenses where workspace_id = p_workspace;
  delete from public.recurring_expense_templates where workspace_id = p_workspace;
  delete from public.workspaces where id = p_workspace;
  perform set_config('allamanda.expense_sync', v_prev_sync, true);
end $$;

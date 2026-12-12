-- Allamanda HPP - migration 0004: Data entry support RPCs, readiness gate, and recipe preview
-- Guardrails:
--   - Does NOT modify frozen files (0001_init.sql, 0002_estimate_metadata.sql, golden_abc.sql).
--   - All RPCs are SECURITY INVOKER with locked search_path so RLS applies to every table.
--   - recipe_material_breakdown returns all NUMERIC values as TEXT strings for exact Decimal parsing in Dart.

-- ---------------------------------------------------------------- 1. Non-blank checks & operational indexes
alter table public.activities
  add constraint activities_name_not_blank check (btrim(name) <> ''),
  add constraint activities_driver_name_not_blank check (btrim(driver_name) <> '');

alter table public.resource_costs
  add constraint resource_costs_name_not_blank check (btrim(name) <> '');

create index if not exists idx_activities_ws_name
  on public.activities (workspace_id, name);

create index if not exists idx_activity_capacity_ws_period
  on public.activity_capacity (workspace_id, period);

create index if not exists idx_product_activity_usage_ws_product
  on public.product_activity_usage (workspace_id, product_id);

create index if not exists idx_production_volumes_ws_period
  on public.production_volumes (workspace_id, period);

-- ---------------------------------------------------------------- 2. Atomic 100% allocation replacement (US-403)
-- Flutter MUST only mutate resource_allocations through this RPC, never row-by-row.
create or replace function public.save_allocations(p_resource_cost uuid, p_items jsonb)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ws uuid;
  v_total numeric;
begin
  select workspace_id into v_ws
    from public.resource_costs
   where id = p_resource_cost;

  if v_ws is null then
    raise exception 'Biaya sumber daya tidak ditemukan atau tidak ada akses';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Daftar alokasi biaya harus berupa array JSON';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception 'Total alokasi biaya harus tepat 100 persen (sekarang 0)';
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
    raise exception 'Total alokasi biaya harus tepat 100 persen (sekarang %)', v_total;
  end if;

  -- Defer constraint trigger during atomic replace so DELETE + INSERT validates as one unit.
  set constraints all deferred;
  delete from public.resource_allocations where resource_cost_id = p_resource_cost;

  insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct)
  select v_ws, p_resource_cost, (i->>'activity_id')::uuid, (i->>'share_pct')::numeric
  from jsonb_array_elements(p_items) i;
end $$;

-- ---------------------------------------------------------------- 3. Readiness gate (US-406)
create or replace function public._ready_step(
  p_key text,
  p_label text,
  p_required boolean,
  p_ok boolean,
  p_detail text
)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'key', p_key,
    'label', p_label,
    'required', p_required,
    'status', case when p_ok then 'done' when p_required then 'missing' else 'warning' end,
    'detail', p_detail
  );
$$;

-- Evaluates whether workspace data for p_period is complete enough for hpp_calculate.
-- Uses activity_rates() so readiness strictly mirrors hpp_calculate failure conditions.
create or replace function public.data_readiness(p_workspace uuid, p_period date)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_mode public.capacity_mode;
  v_steps jsonb := '[]'::jsonb;
  v_n integer;
  v_rc integer;
  v_bad integer;
  v_zero_cnt integer;
  v_names text;
  v_zero_names text;
  v_menus integer;
  v_acts integer;
  v_est integer;
  v_tot integer;
  v_no_note integer;
  v_ready boolean;
begin
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;

  select capacity_mode into v_mode
    from public.workspaces
   where id = p_workspace;

  if v_mode is null then
    raise exception 'Workspace tidak ditemukan atau tidak ada akses';
  end if;

  -- 1. bahan
  select count(*) into v_n
    from public.ingredients
   where workspace_id = p_workspace and not is_archived;
  v_steps := v_steps || public._ready_step(
    'bahan', 'Bahan baku', true, v_n > 0, v_n || ' bahan'
  );

  -- 2. menu
  select count(*) into v_menus
    from public.products
   where workspace_id = p_workspace and is_active;
  v_steps := v_steps || public._ready_step(
    'menu', 'Menu', true, v_menus > 0, v_menus || ' menu aktif'
  );

  -- 3. resep
  select count(*), coalesce(string_agg(p.name, ', ' order by p.name), '')
    into v_bad, v_names
    from public.products p
   where p.workspace_id = p_workspace
     and p.is_active
     and not exists (select 1 from public.recipe_items ri where ri.product_id = p.id);
  v_steps := v_steps || public._ready_step(
    'resep',
    'Resep tiap menu',
    true,
    v_menus > 0 and v_bad = 0,
    case
      when v_menus = 0 then 'Belum ada menu'
      when v_bad = 0 then 'Semua menu punya resep'
      else 'Menu tanpa resep: ' || v_names
    end
  );

  -- 4. aktivitas
  select count(*) into v_acts
    from public.activities
   where workspace_id = p_workspace;
  v_steps := v_steps || public._ready_step(
    'aktivitas', 'Aktivitas dan cost driver', true, v_acts > 0, v_acts || ' aktivitas'
  );

  -- 5. sumber_daya
  select count(*) into v_rc
    from public.resource_costs
   where workspace_id = p_workspace and period = p_period;
  v_steps := v_steps || public._ready_step(
    'sumber_daya', 'Biaya sumber daya bulan ini', true, v_rc > 0, v_rc || ' biaya'
  );

  -- 6. alokasi (100% enforced by trigger + save_allocations)
  select count(*), coalesce(string_agg(rc.name, ', ' order by rc.name), '')
    into v_bad, v_names
    from public.resource_costs rc
   where rc.workspace_id = p_workspace
     and rc.period = p_period
     and not exists (select 1 from public.resource_allocations ra where ra.resource_cost_id = rc.id);
  v_steps := v_steps || public._ready_step(
    'alokasi',
    'Alokasi biaya ke aktivitas (100%)',
    true,
    v_rc > 0 and v_bad = 0,
    case
      when v_rc = 0 then 'Belum ada biaya sumber daya'
      when v_bad = 0 then 'Semua biaya sudah dialokasikan 100%'
      else 'Belum dialokasikan: ' || v_names
    end
  );

  -- 7. kapasitas (wajib hanya pada mode capacity; memakai activity_rates)
  if exists (
    select 1
    from public.product_activity_usage u
    join public.products p on p.id = u.product_id
    where p.workspace_id = p_workspace
      and p.is_active
      and u.driver_qty_per_batch > 0
  ) then
    if v_mode = 'capacity' then
      select count(*), coalesce(string_agg(a_name, ', ' order by a_name), '')
        into v_bad, v_names
      from (
        select distinct r.activity_name as a_name
        from public.product_activity_usage u
        join public.products p on p.id = u.product_id
        join public.activity_rates(p_workspace, p_period) r on r.activity_id = u.activity_id
        where p.workspace_id = p_workspace
          and p.is_active
          and u.driver_qty_per_batch > 0
          and r.rate is null
      ) missing_cap;
    else
      select count(*), coalesce(string_agg(a_name, ', ' order by a_name), '')
        into v_bad, v_names
      from (
        select distinct r.activity_name as a_name
        from public.product_activity_usage u
        join public.products p on p.id = u.product_id
        join public.activity_rates(p_workspace, p_period) r on r.activity_id = u.activity_id
        where p.workspace_id = p_workspace
          and p.is_active
          and u.driver_qty_per_batch > 0
          and r.capacity_qty is null
      ) missing_cap;
    end if;
  else
    select count(*), coalesce(string_agg(a.name, ', ' order by a.name), '')
      into v_bad, v_names
    from public.activities a
    where a.workspace_id = p_workspace
      and not exists (
        select 1 from public.activity_capacity c
        where c.activity_id = a.id and c.period = p_period
      );
  end if;

  v_steps := v_steps || public._ready_step(
    'kapasitas',
    'Kapasitas driver per aktivitas',
    v_mode = 'capacity',
    v_acts > 0 and v_bad = 0,
    case
      when v_acts = 0 then 'Belum ada aktivitas'
      when v_bad = 0 then 'Kapasitas lengkap'
      else 'Kapasitas kosong: ' || v_names
    end
  );

  -- 8. pemakaian
  select count(*), coalesce(string_agg(p.name, ', ' order by p.name), '')
    into v_bad, v_names
    from public.products p
   where p.workspace_id = p_workspace
     and p.is_active
     and not exists (select 1 from public.product_activity_usage u where u.product_id = p.id);
  v_steps := v_steps || public._ready_step(
    'pemakaian',
    'Pemakaian aktivitas per menu',
    true,
    v_menus > 0 and v_bad = 0,
    case
      when v_menus = 0 then 'Belum ada menu'
      when v_bad = 0 then 'Semua menu punya pemakaian aktivitas'
      else 'Menu tanpa pemakaian: ' || v_names
    end
  );

  -- 9. volume (wajib hanya pada mode absorb_all; memakai activity_rates)
  select count(*), coalesce(string_agg(p.name, ', ' order by p.name), '')
    into v_bad, v_names
    from public.products p
   where p.workspace_id = p_workspace
     and p.is_active
     and not exists (
       select 1 from public.production_volumes v
       where v.product_id = p.id and v.period = p_period
     );

  if v_mode = 'absorb_all' then
    select count(*), coalesce(string_agg(a_name, ', ' order by a_name), '')
      into v_zero_cnt, v_zero_names
    from (
      select distinct r.activity_name as a_name
      from public.product_activity_usage u
      join public.products p on p.id = u.product_id
      join public.activity_rates(p_workspace, p_period) r on r.activity_id = u.activity_id
      where p.workspace_id = p_workspace
        and p.is_active
        and u.driver_qty_per_batch > 0
        and r.rate is null
    ) zero_driver;

    v_steps := v_steps || public._ready_step(
      'volume',
      'Volume produksi bulan ini',
      true,
      v_menus > 0 and v_zero_cnt = 0 and v_bad = 0,
      case
        when v_menus = 0 then 'Belum ada menu'
        when v_zero_cnt > 0 then 'Driver terpakai 0 pada aktivitas: ' || v_zero_names
        when v_bad > 0 then 'Volume kosong: ' || v_names
        else 'Volume lengkap'
      end
    );
  else
    v_steps := v_steps || public._ready_step(
      'volume',
      'Volume produksi bulan ini',
      false,
      v_menus > 0 and v_bad = 0,
      case
        when v_menus = 0 then 'Belum ada menu'
        when v_bad = 0 then 'Volume lengkap'
        else 'Volume kosong (dibutuhkan untuk rekonsiliasi): ' || v_names
      end
    );
  end if;

  -- 10. kualitas data (estimasi & catatan sumber lintas 5 tabel metadata 0002; tidak memblokir)
  v_est := (select count(*) from public.ingredients where workspace_id = p_workspace and not is_archived and is_estimate)
         + (select count(*) from public.resource_costs where workspace_id = p_workspace and period = p_period and is_estimate)
         + (select count(*) from public.activity_capacity where workspace_id = p_workspace and period = p_period and is_estimate)
         + (select count(*) from public.product_activity_usage where workspace_id = p_workspace and is_estimate)
         + (select count(*) from public.production_volumes where workspace_id = p_workspace and period = p_period and is_estimate);

  v_tot := (select count(*) from public.ingredients where workspace_id = p_workspace and not is_archived)
         + (select count(*) from public.resource_costs where workspace_id = p_workspace and period = p_period)
         + (select count(*) from public.activity_capacity where workspace_id = p_workspace and period = p_period)
         + (select count(*) from public.product_activity_usage where workspace_id = p_workspace)
         + (select count(*) from public.production_volumes where workspace_id = p_workspace and period = p_period);

  v_no_note := (select count(*) from public.ingredients where workspace_id = p_workspace and not is_archived and (source_note is null or btrim(source_note) = ''))
             + (select count(*) from public.resource_costs where workspace_id = p_workspace and period = p_period and (source_note is null or btrim(source_note) = ''))
             + (select count(*) from public.activity_capacity where workspace_id = p_workspace and period = p_period and (source_note is null or btrim(source_note) = ''))
             + (select count(*) from public.product_activity_usage where workspace_id = p_workspace and (source_note is null or btrim(source_note) = ''))
             + (select count(*) from public.production_volumes where workspace_id = p_workspace and period = p_period and (source_note is null or btrim(source_note) = ''));

  v_steps := v_steps || public._ready_step(
    'kualitas',
    'Kualitas data',
    false,
    v_tot > 0 and v_est = 0 and v_no_note = 0,
    case
      when v_tot = 0 then 'Belum ada data masukan'
      when v_est = 0 and v_no_note = 0 then 'Semua ' || v_tot || ' masukan aktual dengan catatan sumber'
      else v_est || ' dari ' || v_tot || ' masukan berstatus estimasi; ' || v_no_note || ' tanpa catatan sumber'
    end
  );

  select coalesce(bool_and(s->>'status' = 'done'), false) into v_ready
    from jsonb_array_elements(v_steps) s
   where (s->>'required')::boolean;

  return jsonb_build_object(
    'ready', v_ready,
    'period', p_period,
    'capacity_mode', v_mode,
    'steps', v_steps,
    'estimate_inputs', v_est,
    'total_inputs', v_tot,
    'missing_source_notes', v_no_note
  );
end $$;

-- ---------------------------------------------------------------- 4. Server-side recipe material cost preview (US-401)
-- Read-only SECURITY INVOKER preview using the exact material formula from hpp_calculate.
-- All NUMERIC values are serialized as TEXT strings so Dart parses with Decimal.parse (no double).
create or replace function public.recipe_material_breakdown(p_product uuid)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_ws uuid;
  v_name text;
  v_yield numeric;
  v_yield_label text;
  v_items jsonb;
  v_material numeric;
begin
  select workspace_id, name, yield_qty, yield_label
    into v_ws, v_name, v_yield, v_yield_label
    from public.products
   where id = p_product;

  if v_ws is null then
    raise exception 'Produk tidak ditemukan atau tidak ada akses';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', i.recipe_item_id,
               'ingredient_id', i.ingredient_id,
               'ingredient_name', i.ingredient_name,
               'qty_base', i.qty_base::text,
               'base_unit', i.base_unit,
               'waste_pct', i.waste_pct::text,
               'unit_cost', i.unit_cost::text,
               'line_cost', i.line_cost::text,
               'is_estimate', i.is_estimate,
               'is_archived', i.is_archived
             ) order by i.ingredient_name
           ),
           '[]'::jsonb
         ),
         coalesce(sum(i.line_cost), 0)
    into v_items, v_material
  from (
    select
      ri.id as recipe_item_id,
      ing.id as ingredient_id,
      ing.name as ingredient_name,
      ri.qty_base,
      ing.base_unit,
      ing.waste_pct,
      ing.is_estimate,
      ing.is_archived,
      ing.purchase_price / ing.purchase_qty_base as unit_cost,
      ri.qty_base / (1 - ing.waste_pct) * (ing.purchase_price / ing.purchase_qty_base) as line_cost
    from public.recipe_items ri
    join public.ingredients ing on ing.id = ri.ingredient_id
    where ri.product_id = p_product
  ) i;

  return jsonb_build_object(
    'is_preview', true,
    'product_id', p_product,
    'product_name', v_name,
    'yield_qty', v_yield::text,
    'yield_label', v_yield_label,
    'items', v_items,
    'material_total', v_material::text,
    'material_per_unit', (v_material / v_yield)::text
  );
end $$;

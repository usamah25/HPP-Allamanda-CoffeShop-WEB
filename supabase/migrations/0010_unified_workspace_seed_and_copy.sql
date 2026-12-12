-- Allamanda HPP - migration 0010: Unified Workspace Initial Seed Provenance & Copy-Previous-Month RPC
-- Guardrails:
--   - Strictly additive; does NOT modify frozen migrations 0001..0006 or existing 0007..0009.
--   - Does NOT touch immutable calculation UPDATE/DELETE triggers (`trg_calc_immutable`, `trg_calc_no_delete`).
--   - Tags initial Oct-Nov 2026 simulation data directly inside the PRIMARY workspace (`is_demo = false`)
--     with `source_type = 'seed_simulation'`, while all user entries use `source_type = 'user_entry'`.
--   - Idempotent seeding NEVER duplicates rows and NEVER overwrites or re-inserts edited/deleted data.

-- ---------------------------------------------------------------- 1. Data provenance enum
do $$ begin
  create type public.record_source_type as enum (
    'seed_simulation',
    'user_entry'
  );
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------- 2. Additive columns & indexes
alter table public.workspaces
  add column if not exists initial_seed_applied_at timestamptz,
  add column if not exists initial_seed_version text;

alter table public.expenses
  add column if not exists source_type public.record_source_type not null default 'user_entry',
  add column if not exists seed_key text,
  add column if not exists copied_from_expense_id uuid;

do $$ begin
  alter table public.expenses
    add constraint expenses_copied_from_fkey
    foreign key (workspace_id, copied_from_expense_id)
    references public.expenses (workspace_id, id)
    on delete set null (copied_from_expense_id);
exception when duplicate_object then null;
end $$;

create unique index if not exists uq_expenses_ws_seed_key
  on public.expenses (workspace_id, seed_key)
  where seed_key is not null;

create unique index if not exists uq_expenses_copied_source_period
  on public.expenses (workspace_id, copied_from_expense_id, period)
  where copied_from_expense_id is not null;

create index if not exists idx_expenses_ws_period_source_type
  on public.expenses (workspace_id, period, source_type);

alter table public.ingredients
  add column if not exists source_type public.record_source_type not null default 'user_entry';

alter table public.ingredient_price_history
  add column if not exists source_type public.record_source_type not null default 'user_entry';

alter table public.products
  add column if not exists source_type public.record_source_type not null default 'user_entry';

alter table public.production_volumes
  add column if not exists source_type public.record_source_type not null default 'user_entry';

alter table public.activity_capacity
  add column if not exists source_type public.record_source_type not null default 'user_entry';

alter table public.calculations
  add column if not exists source_type public.record_source_type not null default 'user_entry';

-- Note: `resource_costs.source_type` already holds ('manual' | 'expense_ledger') from migration 0007.
alter table public.resource_costs
  add column if not exists origin_type public.record_source_type not null default 'user_entry';

-- ---------------------------------------------------------------- 3. Provenance tagging & promotion triggers
-- Tags rows inserted during `ensure_initial_oct_nov_2026_seed` as `seed_simulation` at INSERT time
-- (important for immutable `calculations` and append-only `ingredient_price_history`).
create or replace function public.tag_record_source_type() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(current_setting('allamanda.seeding_initial', true), '') = '1' then
    new.source_type := 'seed_simulation';
  end if;
  return new;
end $$;

create or replace function public.tag_resource_cost_origin_type() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(current_setting('allamanda.seeding_initial', true), '') = '1' then
    new.origin_type := 'seed_simulation';
  end if;
  return new;
end $$;

-- Promotes an edited `seed_simulation` expense to `user_entry` only when business fields change
-- (ignoring pure internal `resource_cost_id` relinking on sibling rows).
create or replace function public.promote_expense_to_user_entry() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.source_type = 'seed_simulation'
     and coalesce(current_setting('allamanda.seeding_initial', true), '') <> '1'
     and (
       new.name is distinct from old.name
       or new.category_id is distinct from old.category_id
       or new.classification is distinct from old.classification
       or new.amount is distinct from old.amount
       or new.transaction_date is distinct from old.transaction_date
       or new.period is distinct from old.period
       or new.payment_method is distinct from old.payment_method
       or new.notes is distinct from old.notes
       or new.receipt_path is distinct from old.receipt_path
       or new.is_estimate is distinct from old.is_estimate
       or new.source_note is distinct from old.source_note
       or new.allocation_mode is distinct from old.allocation_mode
     ) then
    new.source_type := 'user_entry';
  end if;
  return new;
end $$;

create or replace function public.promote_master_to_user_entry() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.source_type = 'seed_simulation'
     and coalesce(current_setting('allamanda.seeding_initial', true), '') <> '1' then
    new.source_type := 'user_entry';
  end if;
  return new;
end $$;

drop trigger if exists trg_expenses_tag_source_type on public.expenses;
create trigger trg_expenses_tag_source_type
  before insert on public.expenses
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_expenses_promote_user_entry on public.expenses;
create trigger trg_expenses_promote_user_entry
  before update on public.expenses
  for each row execute function public.promote_expense_to_user_entry();

drop trigger if exists trg_ingredients_tag_source_type on public.ingredients;
create trigger trg_ingredients_tag_source_type
  before insert on public.ingredients
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_ingredients_promote_user_entry on public.ingredients;
create trigger trg_ingredients_promote_user_entry
  before update on public.ingredients
  for each row execute function public.promote_master_to_user_entry();

drop trigger if exists trg_price_hist_tag_source_type on public.ingredient_price_history;
create trigger trg_price_hist_tag_source_type
  before insert on public.ingredient_price_history
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_products_tag_source_type on public.products;
create trigger trg_products_tag_source_type
  before insert on public.products
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_products_promote_user_entry on public.products;
create trigger trg_products_promote_user_entry
  before update on public.products
  for each row execute function public.promote_master_to_user_entry();

drop trigger if exists trg_volumes_tag_source_type on public.production_volumes;
create trigger trg_volumes_tag_source_type
  before insert on public.production_volumes
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_volumes_promote_user_entry on public.production_volumes;
create trigger trg_volumes_promote_user_entry
  before update on public.production_volumes
  for each row execute function public.promote_master_to_user_entry();

drop trigger if exists trg_capacity_tag_source_type on public.activity_capacity;
create trigger trg_capacity_tag_source_type
  before insert on public.activity_capacity
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_capacity_promote_user_entry on public.activity_capacity;
create trigger trg_capacity_promote_user_entry
  before update on public.activity_capacity
  for each row execute function public.promote_master_to_user_entry();

drop trigger if exists trg_calculations_tag_source_type on public.calculations;
create trigger trg_calculations_tag_source_type
  before insert on public.calculations
  for each row execute function public.tag_record_source_type();

drop trigger if exists trg_rc_tag_origin_type on public.resource_costs;
create trigger trg_rc_tag_origin_type
  before insert on public.resource_costs
  for each row execute function public.tag_resource_cost_origin_type();

-- ---------------------------------------------------------------- 4. Automatic background helpers for simple UX
-- Carries forward normal monthly capacities from the latest earlier period whenever
-- the user moves to a new month (e.g. Dec 2026+) so HPP stays immediately computable.
create or replace function public.ensure_period_capacities(
  p_workspace uuid,
  p_period date
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer := 0;
begin
  perform public._assert_workspace_access(p_workspace, false);
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;

  with missing_acts as (
    select a.id as activity_id
      from public.activities a
     where a.workspace_id = p_workspace
       and not exists (
         select 1 from public.activity_capacity ac
          where ac.workspace_id = p_workspace
            and ac.activity_id = a.id
            and ac.period = p_period
       )
  ),
  latest_prior as (
    select distinct on (ac.activity_id)
           ac.activity_id,
           ac.capacity_qty
      from public.activity_capacity ac
      join missing_acts m on m.activity_id = ac.activity_id
     where ac.workspace_id = p_workspace
       and ac.period < p_period
     order by ac.activity_id, ac.period desc
  ),
  ins as (
    insert into public.activity_capacity (
      workspace_id, activity_id, period, capacity_qty, is_estimate, source_note
    )
    select p_workspace, lp.activity_id, p_period, lp.capacity_qty,
           true, 'Salinan kapasitas normal bulan sebelumnya'
      from latest_prior lp
    on conflict (activity_id, period) do nothing
    returning activity_id
  )
  select count(*) into v_inserted from ins;

  return v_inserted;
end $$;

-- Assigns an exact 100% default allocation behind the scenes for any custom
-- operational expense category that does not yet have one, keeping ABC balanced.
create or replace function public.ensure_default_category_allocation(
  p_workspace uuid,
  p_category uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cls public.expense_classification;
  v_target_cost_class public.cost_class;
  v_act_ids uuid[];
  v_cnt integer;
  v_base numeric;
  v_rem numeric;
  v_i integer;
begin
  perform public._assert_workspace_access(p_workspace, false);

  select default_classification into v_cls
    from public.expense_categories
   where id = p_category and workspace_id = p_workspace;

  if v_cls is null or v_cls not in ('abc_labor', 'abc_overhead') then
    return;
  end if;

  if exists (
    select 1 from public.expense_category_default_allocations
     where workspace_id = p_workspace and category_id = p_category
  ) then
    return;
  end if;

  v_target_cost_class := case
    when v_cls = 'abc_labor' then 'labor'::public.cost_class
    else 'overhead'::public.cost_class
  end;

  select array_agg(id order by name asc) into v_act_ids
    from public.activities
   where workspace_id = p_workspace and cost_class = v_target_cost_class;

  if v_act_ids is null or array_length(v_act_ids, 1) is null then
    select array_agg(id order by name asc) into v_act_ids
      from public.activities
     where workspace_id = p_workspace;
  end if;

  v_cnt := coalesce(array_length(v_act_ids, 1), 0);
  if v_cnt = 0 then
    return;
  end if;

  -- Exact NUMERIC division with remainder placed on first activity so SUM = 100 exactly.
  v_base := trunc(100::numeric / v_cnt, 2);
  v_rem := 100::numeric - (v_base * v_cnt);

  set constraints all deferred;
  for v_i in 1..v_cnt loop
    insert into public.expense_category_default_allocations (
      workspace_id, category_id, activity_id, share_pct
    ) values (
      p_workspace,
      p_category,
      v_act_ids[v_i],
      case when v_i = 1 then v_base + v_rem else v_base end
    );
  end loop;
end $$;

-- ---------------------------------------------------------------- 5. Idempotent primary-workspace initial seed
-- Seeds Oct-Nov 2026 directly into the MAIN business workspace (`is_demo = false`) with
-- `source_type = 'seed_simulation'`. Safe to call repeatedly: never duplicates or overwrites data.
create or replace function public.ensure_initial_oct_nov_2026_seed(
  p_workspace uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_applied timestamptz;
  v_prev_seed text := coalesce(current_setting('allamanda.seeding_initial', true), '');
begin
  perform public._assert_workspace_access(p_workspace, true);

  select initial_seed_applied_at into v_applied
    from public.workspaces
   where id = p_workspace;

  if v_applied is not null
     or exists (select 1 from public.ingredients where workspace_id = p_workspace)
     or exists (select 1 from public.products where workspace_id = p_workspace)
     or exists (select 1 from public.activities where workspace_id = p_workspace)
     or exists (select 1 from public.resource_costs where workspace_id = p_workspace)
     or exists (select 1 from public.expenses where workspace_id = p_workspace)
     or exists (select 1 from public.calculations where workspace_id = p_workspace) then
    return jsonb_build_object(
      'seeded', false,
      'workspace_id', p_workspace,
      'reason', 'already_initialized'
    );
  end if;

  perform set_config('allamanda.seeding_initial', '1', true);

  perform public.seed_demo_oct_nov_2026(p_workspace);

  -- Assign deterministic audit seed keys for expenses (keeps source_type = 'seed_simulation').
  with numbered as (
    select id,
           'oct_nov_2026:' || to_char(period, 'YYYY-MM') || ':' ||
           row_number() over (partition by period order by transaction_date, name, id) as sk
      from public.expenses
     where workspace_id = p_workspace
       and seed_key is null
  )
  update public.expenses e
     set seed_key = n.sk,
         source_note = case
           when e.source_note like '[SIMULASI DEMO]%'
             then replace(e.source_note, '[SIMULASI DEMO] ', 'Data awal: ')
           else e.source_note
         end
    from numbered n
   where e.id = n.id;

  -- Replace prominent '[SIMULASI DEMO]' prefix with calm initial-data wording in the main workspace.
  update public.production_volumes
     set source_note = replace(source_note, '[SIMULASI DEMO] ', 'Data awal: ')
   where workspace_id = p_workspace and source_note like '[SIMULASI DEMO]%';

  update public.activity_capacity
     set source_note = replace(source_note, '[SIMULASI DEMO] ', 'Data awal: ')
   where workspace_id = p_workspace and source_note like '[SIMULASI DEMO]%';

  update public.product_activity_usage
     set source_note = replace(source_note, '[SIMULASI DEMO] ', 'Data awal: ')
   where workspace_id = p_workspace and source_note like '[SIMULASI DEMO]%';

  -- Keep this as the PRIMARY operational workspace (`is_demo = false`), protected from delete_demo_workspace.
  update public.workspaces
     set is_demo = false,
         initial_seed_applied_at = now(),
         initial_seed_version = 'oct_nov_2026_v1'
   where id = p_workspace;

  perform set_config('allamanda.seeding_initial', v_prev_seed, true);

  return jsonb_build_object(
    'seeded', true,
    'workspace_id', p_workspace,
    'is_demo', false,
    'seed_version', 'oct_nov_2026_v1',
    'periods', jsonb_build_array('2026-10-01', '2026-11-01')
  );
end $$;

-- Atomic creator for first-run primary workspace preloaded with editable Oct-Nov 2026 simulation data.
create or replace function public.create_workspace_with_initial_data(
  p_name text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ws uuid;
begin
  v_ws := public.create_workspace(p_name);
  perform public.ensure_initial_oct_nov_2026_seed(v_ws);
  return v_ws;
end $$;

-- ---------------------------------------------------------------- 6. Copy previous month expenses (editable starting values)
-- Accepts checked & user-edited items from a prior month and inserts them into `p_target_period`
-- as editable initial estimates (`is_estimate = true`, `source_type = 'user_entry'`).
-- Idempotent via `uq_expenses_copied_source_period`.
create or replace function public.copy_expenses_to_period(
  p_workspace uuid,
  p_target_period date,
  p_items jsonb
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_src_id uuid;
  v_cat_id uuid;
  v_name text;
  v_cls text;
  v_amt numeric;
  v_day integer;
  v_last_day integer;
  v_tx_date date;
  v_method text;
  v_notes text;
  v_new_id uuid;
  v_inserted integer := 0;
begin
  perform public._assert_workspace_access(p_workspace, false);
  if p_target_period is null or extract(day from p_target_period) <> 1 then
    raise exception 'Periode tujuan harus tanggal 1 bulan';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Daftar biaya yang disalin harus berupa array JSON';
  end if;

  -- Ensure normal activity capacities are ready for the new period automatically.
  perform public.ensure_period_capacities(p_workspace, p_target_period);

  v_last_day := extract(
    day from (p_target_period + interval '1 month' - interval '1 day')
  )::integer;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_src_id := nullif(btrim(coalesce(v_item->>'source_expense_id', '')), '')::uuid;
    if v_src_id is not null and exists (
      select 1 from public.expenses e
       where e.workspace_id = p_workspace
         and e.copied_from_expense_id = v_src_id
         and e.period = p_target_period
    ) then
      continue;
    end if;

    v_cat_id := (v_item->>'category_id')::uuid;
    v_name := btrim(coalesce(v_item->>'name', ''));
    v_cls := coalesce(nullif(btrim(v_item->>'classification'), ''), 'abc_overhead');
    v_amt := (v_item->>'amount')::numeric;
    if v_name = '' or v_amt is null or v_amt <= 0 then
      raise exception 'Setiap baris salinan wajib memiliki nama dan nominal lebih dari 0';
    end if;

    v_day := coalesce((nullif(btrim(v_item->>'day_of_month'), ''))::integer, 1);
    v_day := least(greatest(v_day, 1), v_last_day);
    v_tx_date := (p_target_period + (v_day - 1))::date;
    v_method := coalesce(nullif(btrim(v_item->>'payment_method'), ''), 'bank_transfer');
    v_notes := nullif(btrim(coalesce(v_item->>'notes', '')), '');

    perform public.ensure_default_category_allocation(p_workspace, v_cat_id);

    v_new_id := public.save_expense(jsonb_build_object(
      'workspace_id', p_workspace,
      'category_id', v_cat_id,
      'name', v_name,
      'classification', v_cls,
      'amount', v_amt::text,
      'transaction_date', v_tx_date::text,
      'period', p_target_period::text,
      'payment_method', v_method,
      'notes', v_notes,
      'is_estimate', true,
      'source_note', 'Salinan bulan sebelumnya (nilai awal — silakan sesuaikan)',
      'allocation_mode', 'category_pool'
    ));

    if v_src_id is not null then
      update public.expenses
         set copied_from_expense_id = v_src_id
       where id = v_new_id
         and workspace_id = p_workspace;
    end if;

    v_inserted := v_inserted + 1;
  end loop;

  return v_inserted;
end $$;

-- ---------------------------------------------------------------- 7. Period data provenance summary RPC
create or replace function public.period_data_origin(
  p_workspace uuid,
  p_period date
) returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_exp_seed integer;
  v_exp_user integer;
  v_calc_seed integer;
  v_calc_user integer;
begin
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace) then
    raise exception 'Workspace tidak ditemukan atau tidak ada akses';
  end if;

  select count(*) filter (where source_type = 'seed_simulation'),
         count(*) filter (where source_type = 'user_entry')
    into v_exp_seed, v_exp_user
    from public.expenses
   where workspace_id = p_workspace and period = p_period;

  select count(*) filter (where source_type = 'seed_simulation'),
         count(*) filter (where source_type = 'user_entry')
    into v_calc_seed, v_calc_user
    from public.calculations
   where workspace_id = p_workspace and period = p_period;

  return jsonb_build_object(
    'period', p_period,
    'expense_seed_count', v_exp_seed,
    'expense_user_count', v_exp_user,
    'calc_seed_count', v_calc_seed,
    'calc_user_count', v_calc_user,
    'has_seed_simulation', (v_exp_seed + v_calc_seed) > 0,
    'is_all_seed_simulation', (v_exp_seed + v_calc_seed) > 0 and (v_exp_user + v_calc_user) = 0
  );
end $$;

grant execute on function public.ensure_period_capacities(uuid, date) to authenticated;
grant execute on function public.ensure_default_category_allocation(uuid, uuid) to authenticated;
grant execute on function public.ensure_initial_oct_nov_2026_seed(uuid) to authenticated;
grant execute on function public.create_workspace_with_initial_data(text) to authenticated;
grant execute on function public.copy_expenses_to_period(uuid, date, jsonb) to authenticated;
grant execute on function public.period_data_origin(uuid, date) to authenticated;

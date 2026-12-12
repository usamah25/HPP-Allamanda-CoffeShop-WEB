-- Allamanda HPP - schema v2 (two-stage ABC, calculation engine in Postgres)
-- Rule: money/quantities are unconstrained NUMERIC (exact decimal). No float anywhere.

create type public.member_role     as enum ('owner','admin');
create type public.base_unit       as enum ('g','ml','pcs');
create type public.cost_class      as enum ('labor','overhead');
create type public.pricing_method  as enum ('markup','margin');
create type public.capacity_mode   as enum ('capacity','absorb_all');

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  rounding_step integer not null default 1 check (rounding_step >= 1),
  capacity_mode public.capacity_mode not null default 'capacity',
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'admin',
  primary key (workspace_id, user_id)
);

create or replace function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid());
$$;

create or replace function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_name := btrim(coalesce(p_name, ''));
  if v_name = '' then raise exception 'Nama usaha wajib diisi'; end if;
  insert into public.workspaces(name) values (v_name) returning id into v_id;
  insert into public.workspace_members(workspace_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

-- ---------------------------------------------------------------- direct materials
create table public.ingredient_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  unique (workspace_id, name),
  unique (workspace_id, id)
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id uuid,
  name text not null,
  base_unit public.base_unit not null,
  purchase_price numeric not null check (purchase_price >= 0),
  purchase_qty_base numeric not null check (purchase_qty_base > 0),   -- pack size in base unit
  purchase_qty_input numeric,        -- display only, e.g. 1
  purchase_unit_input text,          -- display only, e.g. 'kg'
  purchased_at date,
  waste_pct numeric not null default 0 check (waste_pct >= 0 and waste_pct < 1),  -- 0.05 = 5% loss
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (workspace_id, id),
  foreign key (workspace_id, category_id) references public.ingredient_categories (workspace_id, id) on delete set null (category_id)
);

create table public.ingredient_price_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ingredient_id uuid not null,
  purchase_price numeric not null,
  purchase_qty_base numeric not null,
  purchased_at date not null default current_date,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, ingredient_id) references public.ingredients (workspace_id, id) on delete cascade
);

create or replace function public.log_ingredient_price() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT'
     or new.purchase_price is distinct from old.purchase_price
     or new.purchase_qty_base is distinct from old.purchase_qty_base then
    insert into public.ingredient_price_history
      (workspace_id, ingredient_id, purchase_price, purchase_qty_base, purchased_at)
    values (new.workspace_id, new.id, new.purchase_price, new.purchase_qty_base,
            coalesce(new.purchased_at, current_date));
  end if;
  return new;
end $$;
create trigger trg_log_ingredient_price after insert or update on public.ingredients
  for each row execute function public.log_ingredient_price();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text,
  description text,
  photo_path text,
  is_active boolean not null default true,
  yield_qty numeric not null default 1 check (yield_qty > 0),   -- units produced per recipe/batch
  yield_label text not null default 'gelas',
  created_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (workspace_id, id)
);

create table public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null,
  ingredient_id uuid not null,
  qty_base numeric not null check (qty_base > 0),
  unique (product_id, ingredient_id),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade,
  foreign key (workspace_id, ingredient_id) references public.ingredients (workspace_id, id) on delete restrict
);

-- ---------------------------------------------------------------- ABC stage 1: resources -> activities
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  cost_class public.cost_class not null,
  driver_name text not null,
  unique (workspace_id, name),
  unique (workspace_id, id)
);

create table public.resource_costs (            -- listrik, gaji, sewa, penyusutan, ...
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  name text not null,
  amount numeric not null check (amount >= 0),
  unique (workspace_id, id)
);

create table public.resource_allocations (      -- how each resource cost is split over activities
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  resource_cost_id uuid not null,
  activity_id uuid not null,
  share_pct numeric not null check (share_pct > 0 and share_pct <= 100),
  primary key (resource_cost_id, activity_id),
  foreign key (workspace_id, resource_cost_id) references public.resource_costs (workspace_id, id) on delete cascade,
  foreign key (workspace_id, activity_id) references public.activities (workspace_id, id) on delete cascade
);

create or replace function public.check_allocation_total() returns trigger
language plpgsql as $$
declare v_id uuid; v_sum numeric; v_ids uuid[];
begin
  if tg_op = 'DELETE' then
    v_ids := array[old.resource_cost_id];
  elsif tg_op = 'UPDATE' and old.resource_cost_id is distinct from new.resource_cost_id then
    v_ids := array[old.resource_cost_id, new.resource_cost_id];
  else
    v_ids := array[new.resource_cost_id];
  end if;
  foreach v_id in array v_ids loop
    if not exists (select 1 from public.resource_costs where id = v_id) then continue; end if; -- parent deleted
    select coalesce(sum(share_pct), 0) into v_sum
      from public.resource_allocations where resource_cost_id = v_id;
    if v_sum <> 100 then
      raise exception 'Total alokasi biaya harus tepat 100 persen (sekarang %)', v_sum;
    end if;
  end loop;
  return null;
end $$;
create constraint trigger trg_check_allocation_total
  after insert or update or delete on public.resource_allocations
  deferrable initially deferred for each row execute function public.check_allocation_total();

-- ---------------------------------------------------------------- ABC stage 2: activities -> products
create table public.activity_capacity (          -- denominator of the activity rate, per month
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  activity_id uuid not null,
  period date not null check (extract(day from period) = 1),
  capacity_qty numeric not null check (capacity_qty > 0),
  primary key (activity_id, period),
  foreign key (workspace_id, activity_id) references public.activities (workspace_id, id) on delete cascade
);

create table public.product_activity_usage (     -- cost-driver units consumed per batch of a product
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null,
  activity_id uuid not null,
  driver_qty_per_batch numeric not null check (driver_qty_per_batch >= 0),
  primary key (product_id, activity_id),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade,
  foreign key (workspace_id, activity_id) references public.activities (workspace_id, id) on delete cascade
);

create table public.production_volumes (         -- units produced per month (needed for reconciliation)
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null,
  period date not null check (extract(day from period) = 1),
  units_produced numeric not null check (units_produced >= 0),
  primary key (product_id, period),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade
);

-- ---------------------------------------------------------------- history (immutable)
create table public.calculations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid,
  product_name text not null,
  period date not null,
  calculated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id),
  yield_qty numeric not null,
  material_cost numeric not null,
  labor_cost numeric not null,
  overhead_cost numeric not null,
  total_cost numeric not null,
  unit_cost numeric not null,
  capacity_mode public.capacity_mode not null,
  pricing_method public.pricing_method not null,
  pricing_percent numeric not null,
  suggested_price numeric not null,
  formula_version integer not null,
  snapshot jsonb not null,
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete set null (product_id)
);
create or replace function public.forbid_update() returns trigger language plpgsql as $$
begin raise exception 'Riwayat perhitungan tidak boleh diubah'; end $$;
create trigger trg_calc_immutable before update on public.calculations
  for each row execute function public.forbid_update();

create index on public.ingredients (workspace_id);
create index on public.recipe_items (product_id);
create index on public.resource_costs (workspace_id, period);
create index on public.resource_allocations (activity_id);
create index on public.calculations (workspace_id, calculated_at desc);

-- ================================================================ CALCULATION ENGINE
-- Stage 1+2: pool, capacity, consumed driver, rate, absorbed, unused per activity.
create or replace function public.activity_rates(p_workspace uuid, p_period date)
returns table (
  activity_id uuid, activity_name text, cost_class public.cost_class, driver_name text,
  pool numeric, capacity_qty numeric, consumed_qty numeric, rate numeric,
  absorbed numeric, unused numeric)
language sql stable as $$
  with wm as (
    select w.capacity_mode as m from public.workspaces w where w.id = p_workspace
  ),
  pools as (
    select a.id as activity_id, a.name, a.cost_class, a.driver_name,
           coalesce(sum(rc.amount * ra.share_pct / 100), 0) as pool
    from public.activities a
    left join public.resource_allocations ra on ra.activity_id = a.id
    left join public.resource_costs rc on rc.id = ra.resource_cost_id and rc.period = p_period
    where a.workspace_id = p_workspace
    group by a.id, a.name, a.cost_class, a.driver_name
  ),
  consumed as (
    select u.activity_id, sum(v.units_produced / p.yield_qty * u.driver_qty_per_batch) as qty
    from public.production_volumes v
    join public.products p on p.id = v.product_id
    join public.product_activity_usage u on u.product_id = p.id
    where v.workspace_id = p_workspace and v.period = p_period
    group by u.activity_id
  ),
  base as (
    select pl.activity_id, pl.name, pl.cost_class, pl.driver_name, pl.pool,
           c.capacity_qty, coalesce(co.qty, 0) as consumed_qty,
           case when (select m from wm) = 'absorb_all'
                then pl.pool / nullif(coalesce(co.qty, 0), 0)
                else pl.pool / nullif(c.capacity_qty, 0) end as rate
    from pools pl
    left join public.activity_capacity c on c.activity_id = pl.activity_id and c.period = p_period
    left join consumed co on co.activity_id = pl.activity_id
  )
  select b.activity_id, b.name, b.cost_class, b.driver_name, b.pool, b.capacity_qty,
         b.consumed_qty, b.rate,
         coalesce(b.rate * b.consumed_qty, 0),
         b.pool - coalesce(b.rate * b.consumed_qty, 0)
  from base b;
$$;

-- Cost of ONE batch of a product (and per unit). Fails loudly on incomplete data.
create or replace function public.hpp_calculate(p_product uuid, p_period date)
returns jsonb language plpgsql stable as $$
declare
  v_ws uuid; v_name text; v_yield numeric; v_mode public.capacity_mode;
  v_items jsonb; v_acts jsonb;
  v_material numeric; v_labor numeric; v_overhead numeric; v_batch numeric;
  v_warnings jsonb := '[]'::jsonb; v_missing text; v_over text;
begin
  select workspace_id, name, yield_qty into v_ws, v_name, v_yield
    from public.products where id = p_product;
  if v_ws is null then raise exception 'Produk tidak ditemukan atau tidak ada akses'; end if;
  if extract(day from p_period) <> 1 then raise exception 'Periode harus tanggal 1 bulan'; end if;
  select capacity_mode into v_mode from public.workspaces where id = v_ws;

  if not exists (select 1 from public.recipe_items where product_id = p_product) then
    raise exception 'Resep minimal 1 bahan baku';
  end if;

  if exists (select 1 from public.resource_costs rc
             where rc.workspace_id = v_ws and rc.period = p_period
               and not exists (select 1 from public.resource_allocations ra where ra.resource_cost_id = rc.id)) then
    raise exception 'Ada biaya sumber daya periode % yang belum dialokasikan ke aktivitas', p_period;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'ingredient', i.name, 'qty_base', i.qty_base, 'unit', i.base_unit,
           'waste_pct', i.waste_pct, 'unit_cost', i.unit_cost, 'cost', i.line) order by i.name), '[]'::jsonb),
         coalesce(sum(i.line), 0)
    into v_items, v_material
  from (
    select ing.name, ri.qty_base, ing.base_unit, ing.waste_pct,
           ing.purchase_price / ing.purchase_qty_base as unit_cost,
           ri.qty_base / (1 - ing.waste_pct) * (ing.purchase_price / ing.purchase_qty_base) as line
    from public.recipe_items ri
    join public.ingredients ing on ing.id = ri.ingredient_id
    where ri.product_id = p_product
  ) i;

  select string_agg(r.activity_name, ', ') into v_missing
  from public.product_activity_usage u
  join public.activity_rates(v_ws, p_period) r on r.activity_id = u.activity_id
  where u.product_id = p_product and u.driver_qty_per_batch > 0 and r.rate is null;
  if v_missing is not null then
    raise exception 'Kapasitas atau volume driver belum diisi untuk aktivitas: % (periode %)', v_missing, p_period;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'activity', r.activity_name, 'cost_class', r.cost_class, 'driver', r.driver_name,
           'rate', r.rate, 'usage_per_batch', u.driver_qty_per_batch,
           'cost', r.rate * u.driver_qty_per_batch) order by r.activity_name), '[]'::jsonb),
         coalesce(sum(r.rate * u.driver_qty_per_batch) filter (where r.cost_class = 'labor'), 0),
         coalesce(sum(r.rate * u.driver_qty_per_batch) filter (where r.cost_class = 'overhead'), 0)
    into v_acts, v_labor, v_overhead
  from public.product_activity_usage u
  join public.activity_rates(v_ws, p_period) r on r.activity_id = u.activity_id
  where u.product_id = p_product;

  if v_acts = '[]'::jsonb then
    v_warnings := v_warnings || to_jsonb('Menu belum memiliki pemakaian aktivitas; biaya tenaga kerja dan overhead dihitung 0'::text);
  end if;

  select string_agg(r.activity_name, ', ') into v_over
  from public.activity_rates(v_ws, p_period) r
  where r.capacity_qty is not null and r.consumed_qty > r.capacity_qty;
  if v_over is not null then
    v_warnings := v_warnings || to_jsonb(('Pemakaian driver melebihi kapasitas pada: ' || v_over)::text);
  end if;

  v_batch := v_material + v_labor + v_overhead;
  return jsonb_build_object(
    'formula_version', 1, 'product_id', p_product, 'product_name', v_name,
    'period', p_period, 'yield_qty', v_yield, 'capacity_mode', v_mode,
    'ingredients', v_items, 'activities', v_acts,
    'material_cost', v_material, 'labor_cost', v_labor, 'overhead_cost', v_overhead,
    'batch_cost', v_batch, 'unit_cost', v_batch / v_yield, 'warnings', v_warnings);
end $$;

-- Selling price. Values within 1e-6 of an integer multiple are treated as that multiple.
create or replace function public.price_suggest(
  p_unit_cost numeric, p_method public.pricing_method, p_percent numeric, p_step integer default 1)
returns jsonb language plpgsql immutable as $$
declare v_raw numeric; v_price numeric;
begin
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'HPP tidak valid'; end if;
  if p_step is null or p_step < 1 then raise exception 'Langkah pembulatan minimal 1'; end if;
  if p_percent is null or p_percent < 0 then raise exception 'Persentase tidak boleh negatif'; end if;
  if p_method = 'markup' then
    v_raw := p_unit_cost * (1 + p_percent / 100);
  else
    if p_percent >= 100 then raise exception 'Margin harus di bawah 100 persen'; end if;
    v_raw := p_unit_cost / (1 - p_percent / 100);
  end if;
  v_price := ceil(round(v_raw / p_step, 6)) * p_step;
  return jsonb_build_object('method', p_method, 'percent', p_percent, 'raw_price', v_raw,
    'rounding_step', p_step, 'suggested_price', v_price, 'profit_per_unit', v_price - p_unit_cost);
end $$;

-- Server-side snapshot: the client can never write its own numbers into history.
create or replace function public.save_calculation(
  p_product uuid, p_period date, p_method public.pricing_method, p_percent numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_calc jsonb; v_price jsonb; v_ws uuid; v_step integer; v_id uuid;
begin
  select workspace_id into v_ws from public.products where id = p_product;
  if current_setting('role', true) in ('anon', 'authenticated')
     or (not exists (select 1 from pg_roles where rolname = session_user and rolsuper)
         and current_setting('role', true) <> 'service_role') then
    if auth.uid() is null then raise exception 'not authenticated'; end if;
    if v_ws is null or not public.is_member(v_ws) then
      raise exception 'Produk tidak ditemukan atau tidak ada akses';
    end if;
  end if;
  v_calc := public.hpp_calculate(p_product, p_period);
  select rounding_step into v_step from public.workspaces where id = v_ws;
  v_price := public.price_suggest((v_calc->>'unit_cost')::numeric, p_method, p_percent, v_step);
  insert into public.calculations (
    workspace_id, product_id, product_name, period, yield_qty, material_cost, labor_cost,
    overhead_cost, total_cost, unit_cost, capacity_mode, pricing_method, pricing_percent,
    suggested_price, formula_version, snapshot)
  values (
    v_ws, p_product, v_calc->>'product_name', p_period, (v_calc->>'yield_qty')::numeric,
    (v_calc->>'material_cost')::numeric, (v_calc->>'labor_cost')::numeric,
    (v_calc->>'overhead_cost')::numeric, (v_calc->>'batch_cost')::numeric,
    (v_calc->>'unit_cost')::numeric, (v_calc->>'capacity_mode')::public.capacity_mode,
    p_method, p_percent, (v_price->>'suggested_price')::numeric,
    (v_calc->>'formula_version')::integer,
    v_calc || jsonb_build_object('pricing', v_price))
  returning id into v_id;
  return v_id;
end $$;

-- Cost-flow audit: every rupiah of resource cost is either absorbed by products or reported as unused.
create or replace function public.period_reconciliation(p_workspace uuid, p_period date)
returns jsonb language sql stable as $$
  with r as (select * from public.activity_rates(p_workspace, p_period)),
       t as (select coalesce(sum(amount), 0) as total
             from public.resource_costs where workspace_id = p_workspace and period = p_period)
  select jsonb_build_object(
    'period', p_period,
    'resource_total', (select total from t),
    'allocated_total', (select coalesce(sum(pool), 0) from r),
    'unallocated_total', (select total from t) - (select coalesce(sum(pool), 0) from r),
    'absorbed_total', (select coalesce(sum(absorbed), 0) from r),
    'unused_total', (select coalesce(sum(unused), 0) from r),
    'activities', (select coalesce(jsonb_agg(to_jsonb(r) order by r.activity_name), '[]'::jsonb) from r));
$$;

-- ================================================================ RLS
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
create policy workspaces_select on public.workspaces for select to authenticated using (public.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (exists (select 1 from public.workspace_members m
                 where m.workspace_id = id and m.user_id = auth.uid() and m.role = 'owner'));
create policy members_select on public.workspace_members for select to authenticated using (public.is_member(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['ingredient_categories','ingredients','ingredient_price_history','products',
    'recipe_items','activities','resource_costs','resource_allocations','activity_capacity',
    'product_activity_usage','production_volumes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_member(workspace_id)) with check (public.is_member(workspace_id))', t || '_member_all', t);
  end loop;
end $$;

alter table public.calculations enable row level security;
create policy calc_select on public.calculations for select to authenticated using (public.is_member(workspace_id));
-- Direct client INSERT/UPDATE/DELETE on calculations is forbidden; writes must go through save_calculation().

insert into storage.buckets (id, name, public) values ('product-photos', 'product-photos', false)
on conflict (id) do nothing;
create policy photos_member_all on storage.objects for all to authenticated
  using (
    bucket_id = 'product-photos'
    and public.is_member(
      case
        when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then ((storage.foldername(name))[1])::uuid
      end
    )
  )
  with check (
    bucket_id = 'product-photos'
    and public.is_member(
      case
        when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then ((storage.foldername(name))[1])::uuid
      end
    )
  );

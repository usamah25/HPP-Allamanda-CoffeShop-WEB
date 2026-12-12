-- Allamanda HPP — Additive migration 0012: Repeat Ingredient Purchase History
-- Leaves migrations 0001-0011 completely untouched.
-- Per owner confirmation:
--   - Records every repeat ingredient purchase transaction separately inside the Bahan tab
--     (NOT mixed into operational expenses like Gas/Listrik/Sewa/Gaji/Air).
--   - HPP continues using the LATEST purchase price (`0001_init.sql` formula untouched):
--     recording a purchase on or after the ingredient's current `purchased_at` atomically
--     updates `ingredients` (which logs append-only `ingredient_price_history`).
--   - Backdated purchases are saved in history & monthly totals without overwriting a newer price.
--   - Exact PostgreSQL NUMERIC throughout; serialized as TEXT in summary JSONB RPC.

create table if not exists public.ingredient_purchases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ingredient_id uuid not null,
  purchased_at date not null default current_date,
  period date not null check (extract(day from period) = 1),
  qty_input numeric not null check (qty_input > 0),
  unit_input text not null check (btrim(unit_input) <> ''),
  qty_base numeric not null check (qty_base > 0),
  total_price numeric not null check (total_price >= 0),
  unit_cost_base numeric generated always as (total_price / qty_base) stored,
  is_estimate boolean not null default false,
  source_note text,
  source_type public.record_source_type not null default 'user_entry',
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint ing_purchases_actual_requires_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> '')),
  foreign key (workspace_id, ingredient_id)
    references public.ingredients (workspace_id, id) on delete cascade
);

create index if not exists idx_ing_purchases_ws_ing_date
  on public.ingredient_purchases (workspace_id, ingredient_id, purchased_at desc, created_at desc);

create index if not exists idx_ing_purchases_ws_period_date
  on public.ingredient_purchases (workspace_id, period desc, purchased_at desc, created_at desc);

drop trigger if exists trg_ing_purchases_tag_source_type on public.ingredient_purchases;
create trigger trg_ing_purchases_tag_source_type
  before insert on public.ingredient_purchases
  for each row execute function public.tag_record_source_type();

-- RLS: authenticated members can SELECT their own workspace's purchases;
-- INSERT/DELETE happen exclusively via atomic SECURITY DEFINER RPCs below.
alter table public.ingredient_purchases enable row level security;

drop policy if exists ing_purchases_select_member on public.ingredient_purchases;
create policy ing_purchases_select_member
  on public.ingredient_purchases
  for select to authenticated
  using (public.is_member(workspace_id));

-- Helper: validate & convert input unit into ingredient's exact base quantity.
create or replace function public._convert_ingredient_unit_to_base(
  p_qty_input numeric,
  p_unit_input text,
  p_expected_base public.base_unit
) returns numeric
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_unit text := lower(btrim(coalesce(p_unit_input, '')));
begin
  if p_qty_input is null or p_qty_input <= 0 then
    raise exception 'Jumlah pembelian harus lebih dari 0';
  end if;

  if p_expected_base = 'g' then
    if v_unit = 'g' then return p_qty_input; end if;
    if v_unit = 'kg' then return p_qty_input * 1000; end if;
    raise exception 'Satuan "%" tidak cocok dengan satuan dasar bahan (g/kg)', p_unit_input;
  elsif p_expected_base = 'ml' then
    if v_unit = 'ml' then return p_qty_input; end if;
    if v_unit = 'l' then return p_qty_input * 1000; end if;
    raise exception 'Satuan "%" tidak cocok dengan satuan dasar bahan (ml/L)', p_unit_input;
  elsif p_expected_base = 'pcs' then
    if v_unit = 'pcs' then return p_qty_input; end if;
    raise exception 'Satuan "%" tidak cocok dengan satuan dasar bahan (pcs)', p_unit_input;
  end if;

  raise exception 'Satuan dasar bahan tidak dikenali';
end $$;

-- Atomic RPC: record a repeat ingredient purchase and sync latest price to `ingredients`.
create or replace function public.record_ingredient_purchase(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ws uuid;
  v_ing_id uuid;
  v_ing public.ingredients%rowtype;
  v_purchased_at date;
  v_period date;
  v_qty_input numeric;
  v_unit_input text;
  v_unit_canonical text;
  v_qty_base numeric;
  v_total_price numeric;
  v_is_est boolean;
  v_note text;
  v_id uuid;
begin
  v_ws := (p_payload->>'workspace_id')::uuid;
  v_ing_id := (p_payload->>'ingredient_id')::uuid;
  if v_ws is null or v_ing_id is null then
    raise exception 'Workspace dan bahan baku wajib diisi';
  end if;

  perform public._assert_workspace_access(v_ws, false);

  select * into v_ing
    from public.ingredients
   where id = v_ing_id and workspace_id = v_ws
   for update;
  if not found then
    raise exception 'Bahan baku tidak ditemukan atau tidak ada akses';
  end if;

  v_qty_input := (p_payload->>'qty_input')::numeric;
  v_unit_input := btrim(coalesce(p_payload->>'unit_input', ''));
  v_total_price := (p_payload->>'total_price')::numeric;
  if v_total_price is null or v_total_price < 0 then
    raise exception 'Total harga pembelian tidak valid';
  end if;

  v_unit_canonical := case lower(v_unit_input)
    when 'g' then 'g'
    when 'kg' then 'kg'
    when 'ml' then 'ml'
    when 'l' then 'L'
    when 'pcs' then 'pcs'
    else v_unit_input
  end;

  v_qty_base := public._convert_ingredient_unit_to_base(
    v_qty_input,
    v_unit_canonical,
    v_ing.base_unit
  );

  v_purchased_at := coalesce(
    nullif(btrim(coalesce(p_payload->>'purchased_at', '')), '')::date,
    current_date
  );
  v_period := date_trunc('month', v_purchased_at)::date;

  v_is_est := coalesce((p_payload->>'is_estimate')::boolean, false);
  v_note := nullif(btrim(coalesce(p_payload->>'source_note', '')), '');
  if not v_is_est and v_note is null then
    v_note := 'Pembelian bahan baku';
  end if;

  insert into public.ingredient_purchases (
    workspace_id,
    ingredient_id,
    purchased_at,
    period,
    qty_input,
    unit_input,
    qty_base,
    total_price,
    is_estimate,
    source_note
  ) values (
    v_ws,
    v_ing_id,
    v_purchased_at,
    v_period,
    v_qty_input,
    v_unit_canonical,
    v_qty_base,
    v_total_price,
    v_is_est,
    v_note
  )
  returning id into v_id;

  -- Latest-purchase pricing rule: update ingredient price only when this purchase
  -- is on or after the ingredient's current purchase date.
  if v_ing.purchased_at is null or v_purchased_at >= v_ing.purchased_at then
    update public.ingredients
       set purchase_price = v_total_price,
           purchase_qty_base = v_qty_base,
           purchase_qty_input = v_qty_input,
           purchase_unit_input = v_unit_canonical,
           purchased_at = v_purchased_at,
           is_estimate = v_is_est,
           source_note = coalesce(v_note, 'Pembelian bahan baku')
     where id = v_ing_id
       and workspace_id = v_ws;
  end if;

  return v_id;
end $$;

-- Atomic RPC: delete a recorded purchase and re-sync ingredient price to latest remaining purchase if applicable.
create or replace function public.delete_ingredient_purchase(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.ingredient_purchases%rowtype;
  v_latest public.ingredient_purchases%rowtype;
  v_ing public.ingredients%rowtype;
begin
  select * into v_old
    from public.ingredient_purchases
   where id = p_id;
  if not found then
    raise exception 'Catatan pembelian bahan tidak ditemukan';
  end if;

  perform public._assert_workspace_access(v_old.workspace_id, false);

  delete from public.ingredient_purchases
   where id = p_id and workspace_id = v_old.workspace_id;

  select * into v_ing
    from public.ingredients
   where id = v_old.ingredient_id and workspace_id = v_old.workspace_id
   for update;

  if found and v_ing.purchased_at = v_old.purchased_at
     and v_ing.purchase_price = v_old.total_price
     and v_ing.purchase_qty_base = v_old.qty_base then
    select * into v_latest
      from public.ingredient_purchases
     where workspace_id = v_old.workspace_id
       and ingredient_id = v_old.ingredient_id
     order by purchased_at desc, created_at desc
     limit 1;

    if found then
      update public.ingredients
         set purchase_price = v_latest.total_price,
             purchase_qty_base = v_latest.qty_base,
             purchase_qty_input = v_latest.qty_input,
             purchase_unit_input = v_latest.unit_input,
             purchased_at = v_latest.purchased_at,
             is_estimate = v_latest.is_estimate,
             source_note = coalesce(v_latest.source_note, 'Pembelian bahan baku')
       where id = v_old.ingredient_id
         and workspace_id = v_old.workspace_id;
    end if;
  end if;
end $$;

-- Exact monthly ingredient purchase summary (all NUMERIC values serialized as TEXT).
create or replace function public.ingredient_purchase_summary(
  p_workspace uuid,
  p_period date
) returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_total numeric;
  v_count integer;
  v_distinct integer;
begin
  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'Periode harus tanggal 1 bulan';
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace) then
    raise exception 'Workspace tidak ditemukan atau tidak ada akses';
  end if;

  select coalesce(sum(total_price), 0),
         count(*)::integer,
         count(distinct ingredient_id)::integer
    into v_total, v_count, v_distinct
    from public.ingredient_purchases
   where workspace_id = p_workspace
     and period = p_period;

  return jsonb_build_object(
    'period', p_period,
    'total_spent', v_total::text,
    'purchase_count', v_count,
    'distinct_ingredients', v_distinct
  );
end $$;

grant execute on function public.record_ingredient_purchase(jsonb) to authenticated;
grant execute on function public.delete_ingredient_purchase(uuid) to authenticated;
grant execute on function public.ingredient_purchase_summary(uuid, date) to authenticated;

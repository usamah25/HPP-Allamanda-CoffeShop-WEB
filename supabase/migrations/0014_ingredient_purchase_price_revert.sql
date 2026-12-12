-- Allamanda HPP - migration 0014: Restore ingredient baseline price when deleting sole/last purchase
-- Guardrails:
--   - Strictly additive; leaves frozen migrations 0001..0006 and historical 0007..0013 untouched.
--   - Does NOT modify any ABC calculation formula, oracle, golden data, or existing purchase rows.
--   - Preserves append-only immutability on public.ingredient_price_history (never UPDATE/DELETE rows).
--   - Preserves migration 0013 SECURITY DEFINER privilege hardening (no anon EXECUTE, no client trigger EXECUTE).

-- ---------------------------------------------------------------- 1. Additive audit metadata on ingredient_price_history
alter table public.ingredient_price_history
  add column if not exists from_purchase boolean not null default false,
  add column if not exists purchase_qty_input numeric,
  add column if not exists purchase_unit_input text;

create index if not exists idx_price_history_ws_ing_base_lookup
  on public.ingredient_price_history (workspace_id, ingredient_id, created_at desc, purchased_at desc, id desc)
  where not from_purchase;

-- ---------------------------------------------------------------- 2. Tag purchase-synced rows & capture input pack unit
create or replace function public.log_ingredient_price() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_from_purchase boolean := coalesce(current_setting('allamanda.purchase_sync', true), '') = '1';
begin
  if tg_op = 'INSERT'
     or new.purchase_price is distinct from old.purchase_price
     or new.purchase_qty_base is distinct from old.purchase_qty_base
     or new.purchased_at is distinct from old.purchased_at
     or new.is_estimate is distinct from old.is_estimate
     or new.source_note is distinct from old.source_note then
    insert into public.ingredient_price_history (
      workspace_id,
      ingredient_id,
      purchase_price,
      purchase_qty_base,
      purchase_qty_input,
      purchase_unit_input,
      purchased_at,
      is_estimate,
      source_note,
      from_purchase
    ) values (
      new.workspace_id,
      new.id,
      new.purchase_price,
      new.purchase_qty_base,
      new.purchase_qty_input,
      new.purchase_unit_input,
      coalesce(new.purchased_at, current_date),
      new.is_estimate,
      new.source_note,
      v_from_purchase
    );
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- 3. Mark purchase sync inside record_ingredient_purchase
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
  v_prev_sync text := coalesce(current_setting('allamanda.purchase_sync', true), '');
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
    perform set_config('allamanda.purchase_sync', '1', true);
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
    perform set_config('allamanda.purchase_sync', v_prev_sync, true);
  end if;

  return v_id;
end $$;

-- ---------------------------------------------------------------- 4. Restore latest purchase OR non-purchase baseline price
-- Never invents a price: picks the newer of (a) latest remaining row in ingredient_purchases or
-- (b) latest non-purchase seed/manual baseline in ingredient_price_history (created_at desc, purchased_at desc, id desc).
create or replace function public.delete_ingredient_purchase(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.ingredient_purchases%rowtype;
  v_latest public.ingredient_purchases%rowtype;
  v_has_latest boolean := false;
  v_base public.ingredient_price_history%rowtype;
  v_has_base boolean := false;
  v_legacy_self_hist_id uuid;
  v_ing public.ingredients%rowtype;
  v_restore_unit_input text;
  v_restore_qty_input numeric;
  v_prev_sync text := coalesce(current_setting('allamanda.purchase_sync', true), '');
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
    -- (a) Latest remaining repeat purchase, if any.
    select * into v_latest
      from public.ingredient_purchases
     where workspace_id = v_old.workspace_id
       and ingredient_id = v_old.ingredient_id
     order by purchased_at desc, created_at desc, id desc
     limit 1;
    v_has_latest := found;

    -- Exclude a pre-0014 untagged history row generated by this exact deleted purchase.
    select h.id into v_legacy_self_hist_id
      from public.ingredient_price_history h
     where h.workspace_id = v_old.workspace_id
       and h.ingredient_id = v_old.ingredient_id
       and not h.from_purchase
       and h.purchased_at = v_old.purchased_at
       and h.purchase_price = v_old.total_price
       and h.purchase_qty_base = v_old.qty_base
       and h.is_estimate = v_old.is_estimate
       and h.source_note is not distinct from coalesce(v_old.source_note, 'Pembelian bahan baku')
       and h.created_at >= v_old.created_at - interval '5 seconds'
     order by h.created_at desc, h.id desc
     limit 1;

    -- (b) Latest authoritative non-purchase baseline (initial seed or manual ingredient edit).
    select * into v_base
      from public.ingredient_price_history h
     where h.workspace_id = v_old.workspace_id
       and h.ingredient_id = v_old.ingredient_id
       and not h.from_purchase
       and h.id is distinct from v_legacy_self_hist_id
     order by h.created_at desc, h.purchased_at desc, h.id desc
     limit 1;
    v_has_base := found;

    perform set_config('allamanda.purchase_sync', '1', true);

    if v_has_latest and (not v_has_base or v_latest.purchased_at >= v_base.purchased_at) then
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
    elsif v_has_base then
      v_restore_unit_input := coalesce(
        nullif(btrim(coalesce(v_base.purchase_unit_input, '')), ''),
        case
          when v_ing.base_unit = 'g' and mod(v_base.purchase_qty_base, 1000) = 0 then 'kg'
          when v_ing.base_unit = 'ml' and mod(v_base.purchase_qty_base, 1000) = 0 then 'L'
          else v_ing.base_unit::text
        end
      );
      v_restore_qty_input := coalesce(
        v_base.purchase_qty_input,
        case
          when v_restore_unit_input in ('kg', 'L') then v_base.purchase_qty_base / 1000
          else v_base.purchase_qty_base
        end
      );

      update public.ingredients
         set purchase_price = v_base.purchase_price,
             purchase_qty_base = v_base.purchase_qty_base,
             purchase_qty_input = v_restore_qty_input,
             purchase_unit_input = v_restore_unit_input,
             purchased_at = v_base.purchased_at,
             is_estimate = v_base.is_estimate,
             source_note = v_base.source_note,
             source_type = v_base.source_type
       where id = v_old.ingredient_id
         and workspace_id = v_old.workspace_id;
    end if;

    perform set_config('allamanda.purchase_sync', v_prev_sync, true);
  end if;
end $$;

-- ---------------------------------------------------------------- 5. Maintain 0013 SECURITY DEFINER privilege hardening
revoke all on function public.log_ingredient_price() from public, anon, authenticated;
revoke all on function public.record_ingredient_purchase(jsonb) from public, anon;
revoke all on function public.delete_ingredient_purchase(uuid) from public, anon;
grant execute on function public.record_ingredient_purchase(jsonb) to authenticated, service_role;
grant execute on function public.delete_ingredient_purchase(uuid) to authenticated, service_role;

-- Allamanda HPP - migration 0003: Catalog integrity, append-only price history, and storage limits
-- Strict guardrails:
--   - Does NOT modify 0001_init.sql, 0002_estimate_metadata.sql, ABC formulas, oracle, or golden data.
--   - Does NOT include US-401 recipe preview functions (deferred to FASE 4).
--   - Preserves all composite (workspace_id, id) foreign keys and workspace isolation.

-- ---------------------------------------------------------------- 1. Non-blank name/label checks
alter table public.ingredient_categories
  add constraint ingredient_categories_name_not_blank check (btrim(name) <> '');

alter table public.ingredients
  add constraint ingredients_name_not_blank check (btrim(name) <> '');

alter table public.products
  add constraint products_name_not_blank check (btrim(name) <> ''),
  add constraint products_yield_label_not_blank check (btrim(yield_label) <> '');

-- ---------------------------------------------------------------- 2. Lock base_unit once used in recipes
create or replace function public.forbid_used_ingredient_unit_change() returns trigger
language plpgsql as $$
begin
  if new.base_unit is distinct from old.base_unit
     and exists (select 1 from public.recipe_items ri where ri.ingredient_id = old.id) then
    raise exception 'Satuan dasar bahan tidak dapat diubah karena sudah dipakai pada resep';
  end if;
  return new;
end $$;

create trigger trg_ingredients_lock_used_base_unit
  before update of base_unit on public.ingredients
  for each row execute function public.forbid_used_ingredient_unit_change();

-- ---------------------------------------------------------------- 3. Append-only ingredient_price_history
alter table public.ingredient_price_history
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint ingredient_price_history_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

-- Replace ON DELETE CASCADE on (workspace_id, ingredient_id) with ON DELETE RESTRICT so
-- ingredients with price history cannot be permanently deleted (archive via is_archived = true).
do $$
declare
  v_conname text;
begin
  select c.conname into v_conname
  from pg_constraint c
  where c.conrelid = 'public.ingredient_price_history'::regclass
    and c.confrelid = 'public.ingredients'::regclass
    and c.contype = 'f';
  if v_conname is not null then
    execute format('alter table public.ingredient_price_history drop constraint %I', v_conname);
  end if;
end $$;

alter table public.ingredient_price_history
  add constraint ingredient_price_history_workspace_ingredient_fkey
    foreign key (workspace_id, ingredient_id)
    references public.ingredients (workspace_id, id)
    on delete restrict;

-- Trigger function: SECURITY DEFINER with locked search_path; logs every relevant price/proof change.
create or replace function public.log_ingredient_price() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.purchase_price is distinct from old.purchase_price
     or new.purchase_qty_base is distinct from old.purchase_qty_base
     or new.purchased_at is distinct from old.purchased_at
     or new.is_estimate is distinct from old.is_estimate
     or new.source_note is distinct from old.source_note then
    insert into public.ingredient_price_history
      (workspace_id, ingredient_id, purchase_price, purchase_qty_base, purchased_at, is_estimate, source_note)
    values (
      new.workspace_id,
      new.id,
      new.purchase_price,
      new.purchase_qty_base,
      coalesce(new.purchased_at, current_date),
      new.is_estimate,
      new.source_note
    );
  end if;
  return new;
end $$;

revoke all on function public.log_ingredient_price() from public;

-- Enforce immutability of historical price rows at trigger layer (even if RLS is bypassed).
create or replace function public.forbid_price_history_update() returns trigger
language plpgsql as $$
begin
  raise exception 'Riwayat harga bahan tidak boleh diubah';
end $$;

create trigger trg_price_history_no_update
  before update on public.ingredient_price_history
  for each row execute function public.forbid_price_history_update();

create or replace function public.forbid_price_history_delete() returns trigger
language plpgsql as $$
begin
  -- Block direct deletion while parent workspace still exists (only allow whole-workspace cascade).
  if exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    raise exception 'Riwayat harga bahan tidak boleh dihapus';
  end if;
  return old;
end $$;

create trigger trg_price_history_no_delete
  before delete on public.ingredient_price_history
  for each row execute function public.forbid_price_history_delete();

-- Replace FOR ALL RLS policy with SELECT-only so clients can never forge INSERT, UPDATE, or DELETE.
drop policy if exists ingredient_price_history_member_all on public.ingredient_price_history;
create policy ingredient_price_history_select
  on public.ingredient_price_history
  for select to authenticated
  using (public.is_member(workspace_id));

-- ---------------------------------------------------------------- 4. Operational & FK indexes
create index if not exists idx_ingredients_ws_archived_name
  on public.ingredients (workspace_id, is_archived, name);

create index if not exists idx_ingredients_ws_category
  on public.ingredients (workspace_id, category_id);

create index if not exists idx_price_history_ws_ingredient_date
  on public.ingredient_price_history (workspace_id, ingredient_id, purchased_at desc, created_at desc);

create index if not exists idx_products_ws_active_name
  on public.products (workspace_id, is_active, name);

create index if not exists idx_recipe_items_ws_ingredient
  on public.recipe_items (workspace_id, ingredient_id);

-- ---------------------------------------------------------------- 5. Product photo bucket limits
-- Client targets <= 200 KB WebP (JPEG fallback); server enforces hard 300 KB ceiling and MIME types.
update storage.buckets
set file_size_limit = 307200,
    allowed_mime_types = array['image/webp', 'image/jpeg']
where id = 'product-photos';

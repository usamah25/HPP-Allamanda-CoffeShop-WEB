-- Allamanda HPP - migration 0007: Operational Expense Management schema & receipt storage
-- Guardrails:
--   - Additive only; does NOT modify frozen migrations 0001..0006, ABC formulas, oracle, or golden data.
--   - Money/quantities remain unconstrained NUMERIC (zero float/double).
--   - All cross-table FKs use composite (workspace_id, id) for strict tenant isolation.
--   - RLS enabled on all new tables; public.expenses is SELECT-only for clients (writes go through atomic RPCs in 0008).

-- ---------------------------------------------------------------- 1. Enums
do $$ begin
  create type public.expense_classification as enum (
    'direct_material',
    'abc_labor',
    'abc_overhead',
    'period_expense',
    'unexpected_expense'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.payment_method as enum (
    'cash',
    'bank_transfer',
    'qris_ewallet',
    'card',
    'non_cash'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.expense_allocation_mode as enum (
    'category_pool',
    'individual'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.resource_cost_source as enum (
    'manual',
    'expense_ledger'
  );
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------- 2. Shared updated_at trigger helper
create or replace function public.set_updated_at() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- 3. Additive workspace demo flag
alter table public.workspaces
  add column if not exists is_demo boolean not null default false;

-- ---------------------------------------------------------------- 4. Expense categories (configurable per workspace)
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  default_classification public.expense_classification not null,
  description text,
  is_system_preset boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (workspace_id, id)
);

drop trigger if exists trg_expense_categories_updated_at on public.expense_categories;
create trigger trg_expense_categories_updated_at
  before update on public.expense_categories
  for each row execute function public.set_updated_at();

create index if not exists idx_expense_categories_ws_active_sort
  on public.expense_categories (workspace_id, is_active, sort_order, name);

-- ---------------------------------------------------------------- 5. Default Stage-1 ABC allocation template per category
create table if not exists public.expense_category_default_allocations (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id uuid not null,
  activity_id uuid not null,
  share_pct numeric not null check (share_pct > 0 and share_pct <= 100),
  primary key (category_id, activity_id),
  foreign key (workspace_id, category_id)
    references public.expense_categories (workspace_id, id) on delete cascade,
  foreign key (workspace_id, activity_id)
    references public.activities (workspace_id, id) on delete cascade
);

create index if not exists idx_cat_default_alloc_ws_activity
  on public.expense_category_default_allocations (workspace_id, activity_id);

create or replace function public.check_cat_default_allocation_total() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_ids uuid[];
  v_cnt integer;
  v_sum numeric;
begin
  if tg_op = 'DELETE' then
    v_ids := array[old.category_id];
  elsif tg_op = 'UPDATE' and old.category_id is distinct from new.category_id then
    v_ids := array[old.category_id, new.category_id];
  else
    v_ids := array[new.category_id];
  end if;

  foreach v_id in array v_ids loop
    if not exists (select 1 from public.expense_categories where id = v_id) then
      continue;
    end if;
    select count(*), coalesce(sum(share_pct), 0)
      into v_cnt, v_sum
      from public.expense_category_default_allocations
     where category_id = v_id;
    -- Allow 0 rows (no default template configured), otherwise require exact 100%.
    if v_cnt > 0 and v_sum <> 100 then
      raise exception 'Total alokasi default kategori harus tepat 100 persen (sekarang %)', v_sum;
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists trg_check_cat_default_alloc_total on public.expense_category_default_allocations;
create constraint trigger trg_check_cat_default_alloc_total
  after insert or update or delete on public.expense_category_default_allocations
  deferrable initially deferred for each row
  execute function public.check_cat_default_allocation_total();

-- ---------------------------------------------------------------- 6. Recurring monthly expense templates
create table if not exists public.recurring_expense_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id uuid not null,
  name text not null check (btrim(name) <> ''),
  classification public.expense_classification not null,
  default_amount numeric not null check (default_amount > 0),
  payment_method public.payment_method not null default 'bank_transfer',
  day_of_month smallint not null default 1 check (day_of_month between 1 and 28),
  allocation_mode public.expense_allocation_mode not null default 'category_pool',
  notes text,
  is_estimate_default boolean not null default true,
  source_note_default text not null default 'Template biaya rutin bulanan'
    check (btrim(source_note_default) <> ''),
  is_active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (workspace_id, id),
  foreign key (workspace_id, category_id)
    references public.expense_categories (workspace_id, id) on delete no action
);

drop trigger if exists trg_recurring_templates_updated_at on public.recurring_expense_templates;
create trigger trg_recurring_templates_updated_at
  before update on public.recurring_expense_templates
  for each row execute function public.set_updated_at();

create index if not exists idx_recurring_templates_ws_active
  on public.recurring_expense_templates (workspace_id, is_active, day_of_month, name);

-- ---------------------------------------------------------------- 7. Additive linkage columns on resource_costs
alter table public.resource_costs
  add column if not exists source_type public.resource_cost_source not null default 'manual',
  add column if not exists expense_category_id uuid,
  add column if not exists source_expense_id uuid;

do $$ begin
  alter table public.resource_costs
    add constraint resource_costs_source_linkage_check
    check (
      (source_type = 'manual' and expense_category_id is null and source_expense_id is null)
      or
      (source_type = 'expense_ledger' and num_nonnulls(expense_category_id, source_expense_id) = 1)
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.resource_costs
    add constraint resource_costs_expense_category_fkey
    foreign key (workspace_id, expense_category_id)
    references public.expense_categories (workspace_id, id)
    on delete cascade;
exception when duplicate_object then null;
end $$;

create unique index if not exists uq_rc_expense_category_period
  on public.resource_costs (workspace_id, expense_category_id, period)
  where source_type = 'expense_ledger' and expense_category_id is not null;

create unique index if not exists uq_rc_source_expense
  on public.resource_costs (source_expense_id)
  where source_type = 'expense_ledger' and source_expense_id is not null;

-- Guard: prevent manual UPDATE/DELETE on expense-ledger-managed resource_costs outside atomic sync RPCs.
-- Whole-workspace ON DELETE CASCADE remains permitted.
create or replace function public.protect_expense_ledger_resource_cost() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.source_type = 'expense_ledger'
     and coalesce(current_setting('allamanda.expense_sync', true), '') <> '1'
     and exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    raise exception 'Biaya ini dikelola dari Pengeluaran Operasional. Ubah atau hapus melalui menu Pengeluaran.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.source_type = 'expense_ledger'
     and old.source_type = 'manual'
     and coalesce(current_setting('allamanda.expense_sync', true), '') <> '1' then
    raise exception 'Tipe sumber biaya sumber daya tidak dapat diubah secara manual.';
  end if;
  return new;
end $$;

drop trigger if exists trg_rc_protect_expense_ledger on public.resource_costs;
create trigger trg_rc_protect_expense_ledger
  before update or delete on public.resource_costs
  for each row execute function public.protect_expense_ledger_resource_cost();

-- ---------------------------------------------------------------- 8. Operational expense transactions (single-entry ledger)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id uuid not null,
  name text not null check (btrim(name) <> ''),
  classification public.expense_classification not null,
  amount numeric not null check (amount > 0),
  transaction_date date not null,
  period date not null check (extract(day from period) = 1),
  payment_method public.payment_method not null default 'bank_transfer',
  notes text,
  receipt_path text,
  is_estimate boolean not null default true,
  source_note text,
  allocation_mode public.expense_allocation_mode not null default 'category_pool',
  resource_cost_id uuid,
  recurring_template_id uuid,
  created_by uuid default auth.uid() references auth.users(id),
  updated_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint expenses_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> '')),
  constraint expenses_non_abc_no_resource_cost
    check (
      classification in ('abc_labor', 'abc_overhead')
      or resource_cost_id is null
    ),
  foreign key (workspace_id, category_id)
    references public.expense_categories (workspace_id, id) on delete no action,
  foreign key (workspace_id, resource_cost_id)
    references public.resource_costs (workspace_id, id) on delete set null (resource_cost_id),
  foreign key (workspace_id, recurring_template_id)
    references public.recurring_expense_templates (workspace_id, id) on delete set null (recurring_template_id)
);

do $$ begin
  alter table public.resource_costs
    add constraint resource_costs_source_expense_fkey
    foreign key (workspace_id, source_expense_id)
    references public.expenses (workspace_id, id)
    on delete cascade
    deferrable initially deferred;
exception when duplicate_object then null;
end $$;

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create unique index if not exists uq_expenses_recurring_period
  on public.expenses (recurring_template_id, period)
  where recurring_template_id is not null;

create index if not exists idx_expenses_ws_period_date
  on public.expenses (workspace_id, period desc, transaction_date desc, created_at desc);

create index if not exists idx_expenses_ws_period_class
  on public.expenses (workspace_id, period, classification);

create index if not exists idx_expenses_ws_category_period
  on public.expenses (workspace_id, category_id, period);

create index if not exists idx_expenses_ws_resource_cost
  on public.expenses (workspace_id, resource_cost_id)
  where resource_cost_id is not null;

-- ---------------------------------------------------------------- 9. Row Level Security
alter table public.expense_categories enable row level security;
drop policy if exists expense_categories_member_all on public.expense_categories;
create policy expense_categories_member_all
  on public.expense_categories
  for all to authenticated
  using (public.is_member(workspace_id))
  with check (public.is_member(workspace_id));

alter table public.expense_category_default_allocations enable row level security;
drop policy if exists cat_default_alloc_member_all on public.expense_category_default_allocations;
create policy cat_default_alloc_member_all
  on public.expense_category_default_allocations
  for all to authenticated
  using (public.is_member(workspace_id))
  with check (public.is_member(workspace_id));

alter table public.recurring_expense_templates enable row level security;
drop policy if exists recurring_templates_member_all on public.recurring_expense_templates;
create policy recurring_templates_member_all
  on public.recurring_expense_templates
  for all to authenticated
  using (public.is_member(workspace_id))
  with check (public.is_member(workspace_id));

-- expenses: SELECT-only for clients; all writes go through save_expense() / delete_expense() / apply_recurring_expenses()
-- so synchronization with public.resource_costs is strictly atomic and cannot be bypassed.
alter table public.expenses enable row level security;
drop policy if exists expenses_member_select on public.expenses;
create policy expenses_member_select
  on public.expenses
  for select to authenticated
  using (public.is_member(workspace_id));

-- ---------------------------------------------------------------- 10. Private Storage bucket for optional receipts
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = 307200,
      allowed_mime_types = array['image/webp', 'image/jpeg'];

drop policy if exists receipts_member_all on storage.objects;
create policy receipts_member_all on storage.objects for all to authenticated
  using (
    bucket_id = 'expense-receipts'
    and public.is_member(
      case
        when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then ((storage.foldername(name))[1])::uuid
      end
    )
  )
  with check (
    bucket_id = 'expense-receipts'
    and public.is_member(
      case
        when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then ((storage.foldername(name))[1])::uuid
      end
    )
  );

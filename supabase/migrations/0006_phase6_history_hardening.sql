-- Allamanda HPP - migration 0006: Phase 6 history query indexes & delete guard (Opsi B / P6-02)
-- Guardrails:
--   - Additive only; does NOT modify frozen migrations 0001..0005, ABC formulas, oracle, or golden data.
--   - Does NOT add UNIQUE(workspace_id, product_id, period) so same-period revisions remain immutable rows (P6-06).
--   - Preserves existing RLS policies (calc_select, workspaces_update) and whole-workspace ON DELETE CASCADE.

-- ---------------------------------------------------------------- 1. Composite indexes for US-602 / US-603 queries
-- Accelerates period-scoped history listing, period reports, and cost composition queries.
create index if not exists idx_calculations_ws_period_calc_at
  on public.calculations (workspace_id, period desc, calculated_at desc);

-- Accelerates monthly HPP trend queries per product and latest-snapshot lookup for duplicate confirmation.
create index if not exists idx_calculations_ws_product_period
  on public.calculations (workspace_id, product_id, period asc, calculated_at desc);

-- ---------------------------------------------------------------- 2. Defense-in-depth BEFORE DELETE guard on calculations
-- Mirrors trg_price_history_no_delete (0003): blocks direct deletion even if RLS is bypassed,
-- while still allowing ON DELETE CASCADE when the parent workspace itself is deleted.
create or replace function public.forbid_calculation_delete() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    raise exception 'Riwayat perhitungan tidak boleh dihapus';
  end if;
  return old;
end $$;

drop trigger if exists trg_calc_no_delete on public.calculations;
create trigger trg_calc_no_delete
  before delete on public.calculations
  for each row execute function public.forbid_calculation_delete();

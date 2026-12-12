-- Allamanda HPP - migration 0002: Estimate/Actual status & source proof metadata
-- Business rule:
--   - is_estimate = true  : preliminary/assumed value (default for safety; cannot be treated as actual)
--   - is_estimate = false : actual realized value, MUST include non-empty physical proof in source_note
-- Does NOT modify any ABC calculation formulas, oracle, or golden data.

alter table public.ingredients
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint ingredients_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

alter table public.resource_costs
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint resource_costs_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

alter table public.activity_capacity
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint activity_capacity_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

alter table public.product_activity_usage
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint product_activity_usage_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

alter table public.production_volumes
  add column is_estimate boolean not null default true,
  add column source_note text,
  add constraint production_volumes_actual_requires_source_note
    check (is_estimate or (source_note is not null and btrim(source_note) <> ''));

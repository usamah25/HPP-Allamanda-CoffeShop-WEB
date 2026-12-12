import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DECIMAL_HUNDRED,
  DECIMAL_ONE,
  DECIMAL_ZERO,
  parseDecimal,
  parseOptionalDecimal,
  type DecimalValue,
} from "@/lib/decimal";
import { AppFailure, mapAppError } from "@/lib/errors";
import {
  formatPeriodKey,
  formatPeriodSql,
  normalizePeriod,
  type PeriodDate,
} from "@/lib/formatters";
import type { PricingMethod } from "@/lib/pricing-math";
import type { CapacityMode } from "./workspace";

export interface HppIngredientLine {
  ingredient: string;
  qtyBase: DecimalValue;
  unit: string;
  wastePct: DecimalValue;
  unitCost: DecimalValue;
  cost: DecimalValue;
}

export interface HppActivityLine {
  activity: string;
  costClass: string;
  driver: string;
  rate: DecimalValue;
  usagePerBatch: DecimalValue;
  cost: DecimalValue;
}

export interface HppResult {
  formulaVersion: number;
  productId: string;
  productName: string;
  period: PeriodDate;
  yieldQty: DecimalValue;
  capacityMode: CapacityMode;
  ingredients: HppIngredientLine[];
  activities: HppActivityLine[];
  materialCost: DecimalValue;
  laborCost: DecimalValue;
  overheadCost: DecimalValue;
  batchCost: DecimalValue;
  unitCost: DecimalValue;
  warnings: string[];
}

export interface CalculationPricingSnapshot {
  method: PricingMethod;
  percent: DecimalValue;
  rawPrice: DecimalValue;
  roundingStep: number;
  suggestedPrice: DecimalValue;
  profitPerUnit: DecimalValue;
}

export interface CalculationRecord {
  id: string;
  workspaceId: string;
  productId: string | null;
  productName: string;
  productGroupKey: string;
  period: PeriodDate;
  periodKey: string;
  calculatedAt: string;
  createdBy: string | null;
  yieldQty: DecimalValue;
  materialCost: DecimalValue;
  laborCost: DecimalValue;
  overheadCost: DecimalValue;
  totalCost: DecimalValue;
  unitCost: DecimalValue;
  capacityMode: CapacityMode;
  pricingMethod: PricingMethod;
  pricingPercent: DecimalValue;
  suggestedPrice: DecimalValue;
  profitPerUnit: DecimalValue;
  actualMarginPct: DecimalValue;
  roundingStep: number;
  formulaVersion: number;
  ingredients: HppIngredientLine[];
  activities: HppActivityLine[];
  warnings: string[];
  pricingSnapshot: CalculationPricingSnapshot | null;
}

function mapIngredientLines(raw: unknown): HppIngredientLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const i = item as Record<string, unknown>;
    return {
      ingredient: String(i.ingredient ?? ""),
      qtyBase: parseDecimal(i.qty_base),
      unit: String(i.unit ?? ""),
      wastePct: parseDecimal(i.waste_pct),
      unitCost: parseDecimal(i.unit_cost),
      cost: parseDecimal(i.cost),
    };
  });
}

function mapActivityLines(raw: unknown): HppActivityLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const a = item as Record<string, unknown>;
    return {
      activity: String(a.activity ?? ""),
      costClass: String(a.cost_class ?? "overhead"),
      driver: String(a.driver ?? ""),
      rate: parseDecimal(a.rate),
      usagePerBatch: parseDecimal(a.usage_per_batch),
      cost: parseDecimal(a.cost),
    };
  });
}

export async function calculateHpp(
  client: SupabaseClient,
  productId: string,
  period: PeriodDate,
): Promise<HppResult> {
  try {
    const { data, error } = await client.rpc("hpp_calculate", {
      p_product: productId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    if (!data || typeof data !== "object") {
      throw new AppFailure(
        "database",
        "Respons perhitungan dari server tidak dikenali.",
      );
    }
    const json = data as Record<string, unknown>;
    return {
      formulaVersion: Number(json.formula_version ?? 1),
      productId: String(json.product_id),
      productName: String(json.product_name),
      period: normalizePeriod(String(json.period)),
      yieldQty: parseDecimal(json.yield_qty, DECIMAL_ONE),
      capacityMode:
        json.capacity_mode === "absorb_all" ? "absorb_all" : "capacity",
      ingredients: mapIngredientLines(json.ingredients),
      activities: mapActivityLines(json.activities),
      materialCost: parseDecimal(json.material_cost),
      laborCost: parseDecimal(json.labor_cost),
      overheadCost: parseDecimal(json.overhead_cost),
      batchCost: parseDecimal(json.batch_cost),
      unitCost: parseDecimal(json.unit_cost),
      warnings: Array.isArray(json.warnings)
        ? json.warnings.map((w) => String(w))
        : [],
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

/**
 * Authoritative server-side snapshot save (`save_calculation`).
 * Client sends ONLY `(productId, period, method, percent)` — never client-computed HPP.
 */
export async function saveCalculation(
  client: SupabaseClient,
  params: {
    productId: string;
    period: PeriodDate;
    method: PricingMethod;
    percent: DecimalValue;
  },
): Promise<string> {
  try {
    const { data, error } = await client.rpc("save_calculation", {
      p_product: params.productId,
      p_period: formatPeriodSql(params.period),
      p_method: params.method,
      p_percent: params.percent.toString(),
    });
    if (error) throw error;
    if (!data || typeof data !== "string") {
      throw new AppFailure(
        "unknown",
        "Server tidak mengembalikan ID riwayat perhitungan.",
      );
    }
    return data;
  } catch (error) {
    throw mapAppError(error);
  }
}

function mapCalculationRow(row: Record<string, unknown>): CalculationRecord {
  const snapshot =
    row.snapshot && typeof row.snapshot === "object"
      ? (row.snapshot as Record<string, unknown>)
      : {};

  let pricingSnapshot: CalculationPricingSnapshot | null = null;
  if (snapshot.pricing && typeof snapshot.pricing === "object") {
    const p = snapshot.pricing as Record<string, unknown>;
    pricingSnapshot = {
      method: p.method === "margin" ? "margin" : "markup",
      percent: parseDecimal(p.percent),
      rawPrice: parseDecimal(p.raw_price),
      roundingStep: Number(p.rounding_step ?? 1),
      suggestedPrice: parseDecimal(p.suggested_price),
      profitPerUnit: parseDecimal(p.profit_per_unit),
    };
  }

  const period = normalizePeriod(
    row.period ? String(row.period) : new Date(),
  );
  const unitCost = parseDecimal(row.unit_cost);
  const suggestedPrice = parseDecimal(row.suggested_price);
  const profitPerUnit =
    pricingSnapshot?.profitPerUnit ?? suggestedPrice.minus(unitCost);
  const actualMarginPct = suggestedPrice.gt(DECIMAL_ZERO)
    ? profitPerUnit
        .mul(DECIMAL_HUNDRED)
        .div(suggestedPrice)
        .toDecimalPlaces(4)
    : DECIMAL_ZERO;
  const productId = row.product_id ? String(row.product_id) : null;
  const productName = String(row.product_name ?? "");

  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    productId,
    productName,
    productGroupKey: productId ?? `name:${productName.toLowerCase()}`,
    period,
    periodKey: formatPeriodKey(period),
    calculatedAt: String(row.calculated_at ?? new Date().toISOString()),
    createdBy: row.created_by ? String(row.created_by) : null,
    yieldQty: parseOptionalDecimal(row.yield_qty) ?? DECIMAL_ONE,
    materialCost: parseDecimal(row.material_cost),
    laborCost: parseDecimal(row.labor_cost),
    overheadCost: parseDecimal(row.overhead_cost),
    totalCost: parseDecimal(row.total_cost),
    unitCost,
    capacityMode:
      row.capacity_mode === "absorb_all" ? "absorb_all" : "capacity",
    pricingMethod: row.pricing_method === "margin" ? "margin" : "markup",
    pricingPercent: parseDecimal(row.pricing_percent),
    suggestedPrice,
    profitPerUnit,
    actualMarginPct,
    roundingStep: pricingSnapshot?.roundingStep ?? 1,
    formulaVersion: Number(row.formula_version ?? 1),
    ingredients: mapIngredientLines(snapshot.ingredients),
    activities: mapActivityLines(snapshot.activities),
    warnings: Array.isArray(snapshot.warnings)
      ? snapshot.warnings.map((w) => String(w))
      : [],
    pricingSnapshot,
  };
}

export async function listCalculations(
  client: SupabaseClient,
  workspaceId: string,
  opts?: { period?: PeriodDate; productId?: string; limit?: number },
): Promise<CalculationRecord[]> {
  try {
    let q = client
      .from("calculations")
      .select("*")
      .eq("workspace_id", workspaceId);
    if (opts?.period) q = q.eq("period", formatPeriodSql(opts.period));
    if (opts?.productId) q = q.eq("product_id", opts.productId);
    const { data, error } = await q
      .order("calculated_at", { ascending: false })
      .limit(opts?.limit ?? 200);
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapCalculationRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getCalculation(
  client: SupabaseClient,
  id: string,
): Promise<CalculationRecord | null> {
  try {
    const { data, error } = await client
      .from("calculations")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? mapCalculationRow(data as unknown as Record<string, unknown>)
      : null;
  } catch (error) {
    throw mapAppError(error);
  }
}

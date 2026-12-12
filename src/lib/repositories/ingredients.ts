import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeDisplayUnitCost,
  DECIMAL_ONE,
  DECIMAL_ZERO,
  parseDecimal,
  parseOptionalDecimal,
  type DecimalValue,
} from "@/lib/decimal";
import { AppFailure, mapAppError } from "@/lib/errors";
import {
  formatPeriodSql,
  normalizePeriod,
  parseSqlDateLocal,
  type PeriodDate,
} from "@/lib/formatters";
import {
  convertToBaseUnit,
  parseBaseUnit,
  type BaseUnit,
  type InputUnit,
} from "@/lib/units";

export interface IngredientCategory {
  id: string;
  workspaceId: string;
  name: string;
}

export interface Ingredient {
  id: string;
  workspaceId: string;
  categoryId: string | null;
  categoryName: string | null;
  name: string;
  baseUnit: BaseUnit;
  purchasePrice: DecimalValue;
  purchaseQtyBase: DecimalValue;
  purchaseQtyInput: DecimalValue | null;
  purchaseUnitInput: string | null;
  purchasedAt: string | null; // YYYY-MM-DD
  wastePct: DecimalValue; // 0.. <1
  isArchived: boolean;
  isEstimate: boolean;
  sourceNote: string | null;
  createdAt: string;
  unitCostPerBase: DecimalValue;
}

export interface IngredientInput {
  name: string;
  categoryId: string | null;
  purchasePrice: DecimalValue;
  purchaseQtyInput: DecimalValue;
  purchaseUnit: InputUnit;
  purchasedAt: string | null; // YYYY-MM-DD
  wastePct: DecimalValue; // 0.. <1
  isEstimate: boolean;
  sourceNote: string;
}

export interface IngredientPriceEntry {
  id: string;
  workspaceId: string;
  ingredientId: string;
  purchasePrice: DecimalValue;
  purchaseQtyBase: DecimalValue;
  purchasedAt: string;
  isEstimate: boolean;
  sourceNote: string | null;
  createdAt: string;
  unitCostPerBase: DecimalValue;
}

export interface IngredientPurchaseRecord {
  id: string;
  workspaceId: string;
  ingredientId: string;
  ingredientName: string | null;
  baseUnit: BaseUnit;
  purchasedAt: string;
  period: string;
  qtyInput: DecimalValue;
  unitInput: string;
  qtyBase: DecimalValue;
  totalPrice: DecimalValue;
  isEstimate: boolean;
  sourceNote: string | null;
  createdAt: string;
  unitCostPerBase: DecimalValue;
}

export interface IngredientPurchaseInput {
  ingredientId: string;
  qtyInput: DecimalValue;
  unitInput: InputUnit;
  totalPrice: DecimalValue;
  purchasedAt: string; // YYYY-MM-DD
  isEstimate?: boolean;
  sourceNote?: string | null;
}

export interface IngredientPurchaseSummary {
  period: PeriodDate;
  totalSpent: DecimalValue;
  purchaseCount: number;
  distinctIngredients: number;
}

const INGREDIENT_SELECT =
  "id, workspace_id, category_id, name, base_unit, purchase_price, " +
  "purchase_qty_base, purchase_qty_input, purchase_unit_input, purchased_at, " +
  "waste_pct, is_archived, is_estimate, source_note, created_at, " +
  "ingredient_categories(name)";

const PRICE_HISTORY_SELECT =
  "id, workspace_id, ingredient_id, purchase_price, purchase_qty_base, " +
  "purchased_at, is_estimate, source_note, created_at";

const PURCHASE_SELECT =
  "id, workspace_id, ingredient_id, purchased_at, period, " +
  "qty_input, unit_input, qty_base, total_price, is_estimate, " +
  "source_note, created_at, ingredients(name, base_unit)";

export function isIngredientPriceStale(
  purchasedAt: string | null,
  now: Date = new Date(),
): boolean {
  if (!purchasedAt) return false;
  const d = parseSqlDateLocal(purchasedAt);
  const diffDays = Math.floor(
    (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24),
  );
  return diffDays > 30;
}

function mapIngredientRow(row: Record<string, unknown>): Ingredient {
  const cat = row.ingredient_categories as Record<string, unknown> | null;
  const purchasePrice = parseDecimal(row.purchase_price);
  const purchaseQtyBase = parseDecimal(row.purchase_qty_base);
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    categoryId: row.category_id ? String(row.category_id) : null,
    categoryName: cat?.name ? String(cat.name) : null,
    name: String(row.name),
    baseUnit: parseBaseUnit(String(row.base_unit)),
    purchasePrice,
    purchaseQtyBase,
    purchaseQtyInput: parseOptionalDecimal(row.purchase_qty_input),
    purchaseUnitInput: row.purchase_unit_input
      ? String(row.purchase_unit_input)
      : null,
    purchasedAt: row.purchased_at ? String(row.purchased_at) : null,
    wastePct: parseDecimal(row.waste_pct),
    isArchived: Boolean(row.is_archived),
    isEstimate: Boolean(row.is_estimate ?? true),
    sourceNote: row.source_note ? String(row.source_note) : null,
    createdAt: String(row.created_at),
    unitCostPerBase: computeDisplayUnitCost(purchasePrice, purchaseQtyBase),
  };
}

function mapPriceHistoryRow(
  row: Record<string, unknown>,
): IngredientPriceEntry {
  const purchasePrice = parseDecimal(row.purchase_price);
  const purchaseQtyBase = parseDecimal(row.purchase_qty_base);
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    ingredientId: String(row.ingredient_id),
    purchasePrice,
    purchaseQtyBase,
    purchasedAt: String(row.purchased_at),
    isEstimate: Boolean(row.is_estimate ?? true),
    sourceNote: row.source_note ? String(row.source_note) : null,
    createdAt: String(row.created_at),
    unitCostPerBase: computeDisplayUnitCost(purchasePrice, purchaseQtyBase),
  };
}

function mapPurchaseRow(
  row: Record<string, unknown>,
): IngredientPurchaseRecord {
  const ing = row.ingredients as Record<string, unknown> | null;
  const qtyBase = parseDecimal(row.qty_base);
  const totalPrice = parseDecimal(row.total_price);
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    ingredientId: String(row.ingredient_id),
    ingredientName: ing?.name ? String(ing.name) : null,
    baseUnit: parseBaseUnit(ing?.base_unit ? String(ing.base_unit) : "g"),
    purchasedAt: String(row.purchased_at),
    period: String(row.period),
    qtyInput: parseDecimal(row.qty_input),
    unitInput: String(row.unit_input ?? "g"),
    qtyBase,
    totalPrice,
    isEstimate: Boolean(row.is_estimate ?? false),
    sourceNote: row.source_note ? String(row.source_note) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    unitCostPerBase: computeDisplayUnitCost(totalPrice, qtyBase),
  };
}

function buildIngredientPayload(input: IngredientInput): Record<string, unknown> {
  const name = input.name.trim();
  if (!name) {
    throw new AppFailure("validation", "Nama bahan wajib diisi.");
  }
  if (input.purchasePrice.lt(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Harga beli tidak boleh negatif.");
  }
  if (input.purchaseQtyInput.lte(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Isi kemasan harus lebih besar dari nol.");
  }
  if (input.wastePct.lt(DECIMAL_ZERO) || input.wastePct.gte(DECIMAL_ONE)) {
    throw new AppFailure(
      "validation",
      "Persentase susut harus antara 0% sampai di bawah 100%.",
    );
  }
  const note = input.sourceNote.trim();
  if (!note) {
    throw new AppFailure(
      "validation",
      input.isEstimate
        ? "Catatan sumber wajib diisi meski berstatus Estimasi."
        : "Data berstatus Aktual wajib menyertakan catatan bukti/sumber.",
    );
  }
  const conversion = convertToBaseUnit(input.purchaseQtyInput, input.purchaseUnit);
  return {
    name,
    category_id: input.categoryId || null,
    base_unit: conversion.baseUnit,
    purchase_price: input.purchasePrice.toString(),
    purchase_qty_base: conversion.quantityBase.toString(),
    purchase_qty_input: input.purchaseQtyInput.toString(),
    purchase_unit_input: input.purchaseUnit,
    purchased_at: input.purchasedAt || null,
    waste_pct: input.wastePct.toString(),
    is_estimate: input.isEstimate,
    source_note: note,
  };
}

export async function listIngredientCategories(
  client: SupabaseClient,
  workspaceId: string,
): Promise<IngredientCategory[]> {
  try {
    const { data, error } = await client
      .from("ingredient_categories")
      .select("id, workspace_id, name")
      .eq("workspace_id", workspaceId)
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      name: String(r.name),
    }));
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function createIngredientCategory(
  client: SupabaseClient,
  workspaceId: string,
  name: string,
): Promise<IngredientCategory> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppFailure("validation", "Nama kategori wajib diisi.");
  }
  try {
    const { data, error } = await client
      .from("ingredient_categories")
      .insert({ workspace_id: workspaceId, name: trimmed })
      .select("id, workspace_id, name")
      .single();
    if (error) throw error;
    return {
      id: String(data.id),
      workspaceId: String(data.workspace_id),
      name: String(data.name),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function updateIngredientCategory(
  client: SupabaseClient,
  id: string,
  name: string,
): Promise<IngredientCategory> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppFailure("validation", "Nama kategori wajib diisi.");
  }
  try {
    const { data, error } = await client
      .from("ingredient_categories")
      .update({ name: trimmed })
      .eq("id", id)
      .select("id, workspace_id, name")
      .single();
    if (error) throw error;
    return {
      id: String(data.id),
      workspaceId: String(data.workspace_id),
      name: String(data.name),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteIngredientCategory(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const { error } = await client
      .from("ingredient_categories")
      .delete()
      .eq("id", id);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listIngredients(
  client: SupabaseClient,
  workspaceId: string,
  includeArchived = true,
): Promise<Ingredient[]> {
  try {
    let q = client
      .from("ingredients")
      .select(INGREDIENT_SELECT)
      .eq("workspace_id", workspaceId);
    if (!includeArchived) q = q.eq("is_archived", false);
    const { data, error } = await q.order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapIngredientRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getIngredient(
  client: SupabaseClient,
  id: string,
): Promise<Ingredient | null> {
  try {
    const { data, error } = await client
      .from("ingredients")
      .select(INGREDIENT_SELECT)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? mapIngredientRow(data as unknown as Record<string, unknown>)
      : null;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function createIngredient(
  client: SupabaseClient,
  workspaceId: string,
  input: IngredientInput,
): Promise<Ingredient> {
  const payload = { ...buildIngredientPayload(input), workspace_id: workspaceId };
  try {
    const { data, error } = await client
      .from("ingredients")
      .insert(payload)
      .select(INGREDIENT_SELECT)
      .single();
    if (error) throw error;
    return mapIngredientRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function updateIngredient(
  client: SupabaseClient,
  id: string,
  input: IngredientInput,
): Promise<Ingredient> {
  const payload = buildIngredientPayload(input);
  try {
    const { data, error } = await client
      .from("ingredients")
      .update(payload)
      .eq("id", id)
      .select(INGREDIENT_SELECT)
      .single();
    if (error) throw error;
    return mapIngredientRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function setIngredientArchived(
  client: SupabaseClient,
  id: string,
  isArchived: boolean,
): Promise<Ingredient> {
  try {
    const { data, error } = await client
      .from("ingredients")
      .update({ is_archived: isArchived })
      .eq("id", id)
      .select(INGREDIENT_SELECT)
      .single();
    if (error) throw error;
    return mapIngredientRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteIngredient(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const { error } = await client.from("ingredients").delete().eq("id", id);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function isIngredientUsedInRecipes(
  client: SupabaseClient,
  ingredientId: string,
): Promise<boolean> {
  try {
    const { data, error } = await client
      .from("recipe_items")
      .select("id")
      .eq("ingredient_id", ingredientId)
      .limit(1);
    if (error) throw error;
    return (data ?? []).length > 0;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listIngredientPriceHistory(
  client: SupabaseClient,
  ingredientId: string,
): Promise<IngredientPriceEntry[]> {
  try {
    const { data, error } = await client
      .from("ingredient_price_history")
      .select(PRICE_HISTORY_SELECT)
      .eq("ingredient_id", ingredientId)
      .order("purchased_at", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapPriceHistoryRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listIngredientPurchasesForPeriod(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<IngredientPurchaseRecord[]> {
  try {
    const { data, error } = await client
      .from("ingredient_purchases")
      .select(PURCHASE_SELECT)
      .eq("workspace_id", workspaceId)
      .eq("period", formatPeriodSql(period))
      .order("purchased_at", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapPurchaseRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listIngredientPurchasesForItem(
  client: SupabaseClient,
  ingredientId: string,
): Promise<IngredientPurchaseRecord[]> {
  try {
    const { data, error } = await client
      .from("ingredient_purchases")
      .select(PURCHASE_SELECT)
      .eq("ingredient_id", ingredientId)
      .order("purchased_at", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapPurchaseRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getIngredientPurchaseSummary(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<IngredientPurchaseSummary> {
  try {
    const { data, error } = await client.rpc("ingredient_purchase_summary", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
      period: normalizePeriod(period),
      totalSpent: parseDecimal(raw.total_spent),
      purchaseCount: Number(raw.purchase_count ?? 0),
      distinctIngredients: Number(raw.distinct_ingredients ?? 0),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function recordIngredientPurchase(
  client: SupabaseClient,
  workspaceId: string,
  input: IngredientPurchaseInput,
): Promise<string> {
  if (input.qtyInput.lte(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Jumlah pembelian harus lebih dari nol.");
  }
  if (input.totalPrice.lt(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Total harga pembelian tidak valid.");
  }
  try {
    const note = input.sourceNote?.trim();
    const payload: Record<string, unknown> = {
      workspace_id: workspaceId,
      ingredient_id: input.ingredientId,
      qty_input: input.qtyInput.toString(),
      unit_input: input.unitInput,
      total_price: input.totalPrice.toString(),
      purchased_at: input.purchasedAt,
      is_estimate: input.isEstimate ?? false,
    };
    if (note) payload.source_note = note;

    const { data, error } = await client.rpc("record_ingredient_purchase", {
      p_payload: payload,
    });
    if (error) throw error;
    return String(data);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteIngredientPurchase(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const { error } = await client.rpc("delete_ingredient_purchase", {
      p_id: id,
    });
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

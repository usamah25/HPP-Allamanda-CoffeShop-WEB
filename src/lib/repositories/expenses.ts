import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildAllocationRpcItems,
  type AllocationDraftItem,
} from "@/lib/allocation-math";
import {
  DECIMAL_HUNDRED,
  DECIMAL_ZERO,
  parseDecimal,
  type DecimalValue,
} from "@/lib/decimal";
import { AppFailure, mapAppError } from "@/lib/errors";
import {
  formatPeriodIndonesian,
  formatPeriodSql,
  normalizePeriod,
  shiftPeriod,
  type PeriodDate,
} from "@/lib/formatters";
import { compressImageForUpload } from "@/lib/image-compressor";

export type RecordSourceType = "seed_simulation" | "user_entry";
export type ExpenseClassification =
  | "abc_labor"
  | "abc_overhead"
  | "direct_material"
  | "period_expense"
  | "unexpected_expense";
export type PaymentMethod =
  | "cash"
  | "bank_transfer"
  | "qris_ewallet"
  | "card"
  | "non_cash";
export type ExpenseAllocationMode = "category_pool" | "individual";

export interface ExpenseClassificationMeta {
  dbValue: ExpenseClassification;
  label: string;
  shortLabel: string;
  explanation: string;
  isAbcEligible: boolean;
  isDirect: boolean;
}

export const EXPENSE_CLASSIFICATIONS: ExpenseClassificationMeta[] = [
  {
    dbValue: "abc_labor",
    label: "Gaji & Tenaga Kerja (Masuk HPP)",
    shortLabel: "Tenaga Kerja",
    explanation:
      "Dihitung otomatis dalam HPP produk (mis. gaji pokok & lembur barista).",
    isAbcEligible: true,
    isDirect: false,
  },
  {
    dbValue: "abc_overhead",
    label: "Operasional Produksi (Masuk HPP)",
    shortLabel: "Operasional",
    explanation:
      "Dibagikan otomatis ke HPP produk (listrik, air, gas, sewa bar, perawatan, penyusutan).",
    isAbcEligible: true,
    isDirect: false,
  },
  {
    dbValue: "direct_material",
    label: "Belanja Bahan Baku & Kemasan",
    shortLabel: "Bahan Baku",
    explanation:
      "Tercatat di total belanja bulanan. Tidak dihitung ulang ke biaya operasional karena sudah masuk lewat resep menu.",
    isAbcEligible: false,
    isDirect: true,
  },
  {
    dbValue: "period_expense",
    label: "Biaya Usaha Lainnya (Non-HPP)",
    shortLabel: "Non-HPP",
    explanation:
      "Biaya rutin di luar pembuatan menu (Wi-Fi pelanggan, promosi, admin bank, sewa area duduk).",
    isAbcEligible: false,
    isDirect: false,
  },
  {
    dbValue: "unexpected_expense",
    label: "Biaya Tak Terduga",
    shortLabel: "Tak Terduga",
    explanation:
      "Pengeluaran darurat/mendadak (perbaikan alat rusak, denda) agar harga jual menu tetap stabil.",
    isAbcEligible: false,
    isDirect: false,
  },
];

export const CLASSIFICATION_BY_DB: Record<
  ExpenseClassification,
  ExpenseClassificationMeta
> = Object.fromEntries(
  EXPENSE_CLASSIFICATIONS.map((c) => [c.dbValue, c]),
) as Record<ExpenseClassification, ExpenseClassificationMeta>;

export const PAYMENT_METHODS: Array<{
  dbValue: PaymentMethod;
  label: string;
  isCash: boolean;
}> = [
  { dbValue: "cash", label: "Tunai", isCash: true },
  { dbValue: "bank_transfer", label: "Transfer Bank", isCash: true },
  { dbValue: "qris_ewallet", label: "QRIS / E-Wallet", isCash: true },
  { dbValue: "card", label: "Kartu Debit/Kredit", isCash: true },
  { dbValue: "non_cash", label: "Non-Kas (Penyusutan)", isCash: false },
];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Tunai",
  bank_transfer: "Transfer Bank",
  qris_ewallet: "QRIS / E-Wallet",
  card: "Kartu Debit/Kredit",
  non_cash: "Non-Kas (Penyusutan)",
};

export interface CategoryDefaultAllocation {
  categoryId: string;
  activityId: string;
  activityName: string | null;
  sharePct: DecimalValue;
}

export interface ExpenseCategory {
  id: string;
  workspaceId: string;
  name: string;
  defaultClassification: ExpenseClassification;
  description: string | null;
  isSystemPreset: boolean;
  isActive: boolean;
  sortOrder: number;
  defaultAllocations: CategoryDefaultAllocation[];
}

export interface ExpenseRecord {
  id: string;
  workspaceId: string;
  categoryId: string;
  categoryName: string | null;
  name: string;
  classification: ExpenseClassification;
  amount: DecimalValue;
  transactionDate: string; // YYYY-MM-DD
  period: string; // YYYY-MM-01
  paymentMethod: PaymentMethod;
  notes: string | null;
  receiptPath: string | null;
  isEstimate: boolean;
  sourceNote: string | null;
  allocationMode: ExpenseAllocationMode;
  resourceCostId: string | null;
  recurringTemplateId: string | null;
  sourceType: RecordSourceType;
  createdAt: string | null;
}

export interface ExpenseInput {
  id?: string;
  categoryId: string;
  name: string;
  classification: ExpenseClassification;
  amount: DecimalValue;
  transactionDate: string; // YYYY-MM-DD
  period: PeriodDate;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  receiptPath?: string | null;
  includeReceiptPath?: boolean;
  isEstimate: boolean;
  sourceNote: string;
  allocationMode?: ExpenseAllocationMode;
  inlineAllocations?: AllocationDraftItem[];
}

export interface RecurringExpenseTemplate {
  id: string;
  workspaceId: string;
  categoryId: string;
  categoryName: string | null;
  name: string;
  classification: ExpenseClassification;
  defaultAmount: DecimalValue;
  paymentMethod: PaymentMethod;
  dayOfMonth: number;
  allocationMode: ExpenseAllocationMode;
  isEstimateDefault: boolean;
  sourceNoteDefault: string;
  notes: string | null;
  isActive: boolean;
}

export interface CategoryExpenseBreakdown {
  categoryId: string;
  categoryName: string;
  classification: ExpenseClassification;
  transactionCount: number;
  totalAmount: DecimalValue;
  abcAmount: DecimalValue;
  cashAmount: DecimalValue;
}

export interface ExpensePeriodSummary {
  period: PeriodDate;
  previousPeriod: PeriodDate;
  transactionCount: number;
  estimateCount: number;
  totalAll: DecimalValue;
  totalCash: DecimalValue;
  totalNonCash: DecimalValue;
  directMaterialTotal: DecimalValue;
  abcLaborTotal: DecimalValue;
  abcOverheadTotal: DecimalValue;
  abcEligibleTotal: DecimalValue;
  periodExpenseTotal: DecimalValue;
  unexpectedExpenseTotal: DecimalValue;
  previousPeriodTotal: DecimalValue;
  deltaVsPrevious: DecimalValue;
  deltaPercentVsPrevious: DecimalValue | null;
  byCategory: CategoryExpenseBreakdown[];
}

export interface FullCostReconciliation {
  period: PeriodDate;
  expenseSummary: ExpensePeriodSummary;
  abcEligibleExpenseTotal: DecimalValue;
  syncedResourceCostTotal: DecimalValue;
  manualResourceCostTotal: DecimalValue;
  syncGap: DecimalValue;
  resourceTotal: DecimalValue;
  allocatedTotal: DecimalValue;
  unallocatedTotal: DecimalValue;
  absorbedTotal: DecimalValue;
  unusedTotal: DecimalValue;
  directMaterialInvoices: DecimalValue;
  theoreticalRecipeMaterial: DecimalValue;
  materialPurchaseVariance: DecimalValue;
}

export interface PeriodDataOrigin {
  period: PeriodDate;
  expenseSeedCount: number;
  expenseUserCount: number;
  calcSeedCount: number;
  calcUserCount: number;
  subtleNote: string | null;
}

const RECEIPT_BUCKET = "expense-receipts";

const CATEGORY_SELECT =
  "id, workspace_id, name, default_classification, description, " +
  "is_system_preset, is_active, sort_order, " +
  "expense_category_default_allocations(category_id, activity_id, share_pct, activities(name))";

const EXPENSE_SELECT =
  "id, workspace_id, category_id, name, classification, amount, " +
  "transaction_date, period, payment_method, notes, receipt_path, " +
  "is_estimate, source_note, allocation_mode, resource_cost_id, " +
  "recurring_template_id, source_type, created_at, expense_categories(name)";

const TEMPLATE_SELECT =
  "id, workspace_id, category_id, name, classification, default_amount, " +
  "payment_method, day_of_month, allocation_mode, is_estimate_default, " +
  "source_note_default, notes, is_active, expense_categories(name)";

function parseClassification(raw: unknown): ExpenseClassification {
  const s = String(raw ?? "");
  if (s in CLASSIFICATION_BY_DB) return s as ExpenseClassification;
  return "abc_overhead";
}

function parsePaymentMethod(raw: unknown): PaymentMethod {
  const s = String(raw ?? "");
  if (s in PAYMENT_METHOD_LABEL) return s as PaymentMethod;
  return "bank_transfer";
}

function mapCategoryRow(row: Record<string, unknown>): ExpenseCategory {
  const rawAllocs = Array.isArray(row.expense_category_default_allocations)
    ? row.expense_category_default_allocations
    : [];
  const defaultAllocations: CategoryDefaultAllocation[] = rawAllocs.map(
    (entry) => {
      const m = entry as Record<string, unknown>;
      const act = m.activities as Record<string, unknown> | null;
      return {
        categoryId: String(m.category_id ?? row.id),
        activityId: String(m.activity_id),
        activityName: act?.name ? String(act.name) : null,
        sharePct: parseDecimal(m.share_pct),
      };
    },
  );
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    defaultClassification: parseClassification(row.default_classification),
    description: row.description ? String(row.description) : null,
    isSystemPreset: Boolean(row.is_system_preset ?? false),
    isActive: Boolean(row.is_active ?? true),
    sortOrder: Number(row.sort_order ?? 100),
    defaultAllocations,
  };
}

function mapExpenseRow(row: Record<string, unknown>): ExpenseRecord {
  const cat = row.expense_categories as Record<string, unknown> | null;
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    categoryId: String(row.category_id),
    categoryName: cat?.name ? String(cat.name) : null,
    name: String(row.name),
    classification: parseClassification(row.classification),
    amount: parseDecimal(row.amount),
    transactionDate: String(row.transaction_date),
    period: String(row.period),
    paymentMethod: parsePaymentMethod(row.payment_method),
    notes: row.notes ? String(row.notes) : null,
    receiptPath: row.receipt_path ? String(row.receipt_path) : null,
    isEstimate: Boolean(row.is_estimate ?? true),
    sourceNote: row.source_note ? String(row.source_note) : null,
    allocationMode:
      row.allocation_mode === "individual" ? "individual" : "category_pool",
    resourceCostId: row.resource_cost_id ? String(row.resource_cost_id) : null,
    recurringTemplateId: row.recurring_template_id
      ? String(row.recurring_template_id)
      : null,
    sourceType:
      row.source_type === "seed_simulation" ? "seed_simulation" : "user_entry",
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapTemplateRow(row: Record<string, unknown>): RecurringExpenseTemplate {
  const cat = row.expense_categories as Record<string, unknown> | null;
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    categoryId: String(row.category_id),
    categoryName: cat?.name ? String(cat.name) : null,
    name: String(row.name),
    classification: parseClassification(row.classification),
    defaultAmount: parseDecimal(row.default_amount),
    paymentMethod: parsePaymentMethod(row.payment_method),
    dayOfMonth: Number(row.day_of_month ?? 1),
    allocationMode:
      row.allocation_mode === "individual" ? "individual" : "category_pool",
    isEstimateDefault: Boolean(row.is_estimate_default ?? true),
    sourceNoteDefault: String(
      row.source_note_default ?? "Perkiraan rutin bulanan",
    ),
    notes: row.notes ? String(row.notes) : null,
    isActive: Boolean(row.is_active ?? true),
  };
}

export function emptyExpenseSummary(period: PeriodDate): ExpensePeriodSummary {
  const norm = normalizePeriod(period);
  return {
    period: norm,
    previousPeriod: shiftPeriod(norm, -1),
    transactionCount: 0,
    estimateCount: 0,
    totalAll: DECIMAL_ZERO,
    totalCash: DECIMAL_ZERO,
    totalNonCash: DECIMAL_ZERO,
    directMaterialTotal: DECIMAL_ZERO,
    abcLaborTotal: DECIMAL_ZERO,
    abcOverheadTotal: DECIMAL_ZERO,
    abcEligibleTotal: DECIMAL_ZERO,
    periodExpenseTotal: DECIMAL_ZERO,
    unexpectedExpenseTotal: DECIMAL_ZERO,
    previousPeriodTotal: DECIMAL_ZERO,
    deltaVsPrevious: DECIMAL_ZERO,
    deltaPercentVsPrevious: null,
    byCategory: [],
  };
}

function mapSummaryJson(json: Record<string, unknown>): ExpensePeriodSummary {
  const rawCats = Array.isArray(json.by_category) ? json.by_category : [];
  const byCategory: CategoryExpenseBreakdown[] = rawCats.map((entry) => {
    const m = entry as Record<string, unknown>;
    return {
      categoryId: String(m.category_id),
      categoryName: String(m.category_name),
      classification: parseClassification(m.classification),
      transactionCount: Number(m.transaction_count ?? 0),
      totalAmount: parseDecimal(m.total_amount),
      abcAmount: parseDecimal(m.abc_amount),
      cashAmount: parseDecimal(m.cash_amount),
    };
  });
  const previousPeriodTotal = parseDecimal(json.previous_period_total);
  const deltaVsPrevious = parseDecimal(json.delta_vs_previous);
  const deltaPercentVsPrevious = previousPeriodTotal.gt(DECIMAL_ZERO)
    ? deltaVsPrevious.mul(DECIMAL_HUNDRED).div(previousPeriodTotal)
    : null;

  return {
    period: normalizePeriod(String(json.period)),
    previousPeriod: normalizePeriod(String(json.previous_period)),
    transactionCount: Number(json.transaction_count ?? 0),
    estimateCount: Number(json.estimate_count ?? 0),
    totalAll: parseDecimal(json.total_all),
    totalCash: parseDecimal(json.total_cash),
    totalNonCash: parseDecimal(json.total_non_cash),
    directMaterialTotal: parseDecimal(json.direct_material_total),
    abcLaborTotal: parseDecimal(json.abc_labor_total),
    abcOverheadTotal: parseDecimal(json.abc_overhead_total),
    abcEligibleTotal: parseDecimal(json.abc_eligible_total),
    periodExpenseTotal: parseDecimal(json.period_expense_total),
    unexpectedExpenseTotal: parseDecimal(json.unexpected_expense_total),
    previousPeriodTotal,
    deltaVsPrevious,
    deltaPercentVsPrevious,
    byCategory,
  };
}

export async function listExpenseCategories(
  client: SupabaseClient,
  workspaceId: string,
  includeInactive = true,
): Promise<ExpenseCategory[]> {
  try {
    let q = client
      .from("expense_categories")
      .select(CATEGORY_SELECT)
      .eq("workspace_id", workspaceId);
    if (!includeInactive) q = q.eq("is_active", true);
    const { data, error } = await q
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapCategoryRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function createExpenseCategory(
  client: SupabaseClient,
  workspaceId: string,
  input: {
    name: string;
    defaultClassification: ExpenseClassification;
    description?: string | null;
  },
): Promise<ExpenseCategory> {
  const name = input.name.trim();
  if (!name) throw new AppFailure("validation", "Nama kategori wajib diisi.");
  try {
    const { data, error } = await client
      .from("expense_categories")
      .insert({
        workspace_id: workspaceId,
        name,
        default_classification: input.defaultClassification,
        description: input.description?.trim() || null,
      })
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    const created = mapCategoryRow(data as unknown as Record<string, unknown>);
    if (CLASSIFICATION_BY_DB[created.defaultClassification].isAbcEligible) {
      try {
        await client.rpc("ensure_default_category_allocation", {
          p_workspace: created.workspaceId,
          p_category: created.id,
        });
      } catch {
        // Non-blocking if workspace has no activities yet
      }
    }
    return created;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function updateExpenseCategory(
  client: SupabaseClient,
  categoryId: string,
  input: {
    name: string;
    defaultClassification: ExpenseClassification;
    description?: string | null;
  },
): Promise<ExpenseCategory> {
  const name = input.name.trim();
  if (!name) throw new AppFailure("validation", "Nama kategori wajib diisi.");
  try {
    const { data, error } = await client
      .from("expense_categories")
      .update({
        name,
        default_classification: input.defaultClassification,
        description: input.description?.trim() || null,
      })
      .eq("id", categoryId)
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    const updated = mapCategoryRow(data as unknown as Record<string, unknown>);
    if (CLASSIFICATION_BY_DB[updated.defaultClassification].isAbcEligible) {
      try {
        await client.rpc("ensure_default_category_allocation", {
          p_workspace: updated.workspaceId,
          p_category: updated.id,
        });
      } catch {
        // Non-blocking
      }
    }
    return updated;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function setExpenseCategoryActive(
  client: SupabaseClient,
  categoryId: string,
  isActive: boolean,
): Promise<ExpenseCategory> {
  try {
    const { data, error } = await client
      .from("expense_categories")
      .update({ is_active: isActive })
      .eq("id", categoryId)
      .select(CATEGORY_SELECT)
      .single();
    if (error) throw error;
    return mapCategoryRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function saveCategoryDefaultAllocations(
  client: SupabaseClient,
  categoryId: string,
  items: AllocationDraftItem[],
): Promise<void> {
  const rpcItems = items.length === 0 ? [] : buildAllocationRpcItems(items);
  try {
    const { error } = await client.rpc("save_category_default_allocations", {
      p_category: categoryId,
      p_items: rpcItems,
    });
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listExpenses(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<ExpenseRecord[]> {
  try {
    const { data, error } = await client
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("workspace_id", workspaceId)
      .eq("period", formatPeriodSql(period))
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapExpenseRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listAllExpenses(
  client: SupabaseClient,
  workspaceId: string,
): Promise<ExpenseRecord[]> {
  try {
    const { data, error } = await client
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("workspace_id", workspaceId)
      .order("period", { ascending: false })
      .order("transaction_date", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapExpenseRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

/** Uses `.maybeSingle()` so missing or just-deleted records return `null` cleanly (never HTTP 406). */
export async function getExpense(
  client: SupabaseClient,
  id: string,
): Promise<ExpenseRecord | null> {
  try {
    const { data, error } = await client
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? mapExpenseRow(data as unknown as Record<string, unknown>)
      : null;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function saveExpense(
  client: SupabaseClient,
  workspaceId: string,
  input: ExpenseInput,
  newReceiptFile?: File | null,
): Promise<ExpenseRecord> {
  const name = input.name.trim();
  if (!name) {
    throw new AppFailure("validation", "Nama pengeluaran wajib diisi.");
  }
  if (!input.categoryId.trim()) {
    throw new AppFailure("validation", "Kategori pengeluaran wajib dipilih.");
  }
  if (input.amount.lte(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Nominal pengeluaran harus lebih dari 0.",
    );
  }
  const sourceNote = input.sourceNote.trim();
  if (!sourceNote) {
    throw new AppFailure(
      "validation",
      input.isEstimate
        ? "Catatan sumber wajib diisi meski berstatus Estimasi."
        : "Data berstatus Aktual wajib menyertakan catatan bukti/sumber.",
    );
  }

  let uploadedPath: string | null = null;
  let receiptPath = input.receiptPath ?? null;
  let includeReceiptPath = Boolean(input.includeReceiptPath);

  if (newReceiptFile) {
    const compressed = await compressImageForUpload(newReceiptFile);
    const path = `${workspaceId}/${Date.now()}_${crypto.randomUUID()}.${compressed.extension}`;
    const { error: upErr } = await client.storage
      .from(RECEIPT_BUCKET)
      .upload(path, compressed.file, {
        contentType: compressed.contentType,
        upsert: true,
      });
    if (upErr) throw mapAppError(upErr);
    uploadedPath = path;
    receiptPath = path;
    includeReceiptPath = true;
  }

  const isAbc = CLASSIFICATION_BY_DB[input.classification].isAbcEligible;
  const payload: Record<string, unknown> = {
    workspace_id: workspaceId,
    category_id: input.categoryId,
    name,
    classification: input.classification,
    amount: input.amount.toString(),
    transaction_date: input.transactionDate,
    period: formatPeriodSql(input.period),
    payment_method: input.paymentMethod,
    notes: input.notes?.trim() || null,
    is_estimate: input.isEstimate,
    source_note: sourceNote,
    allocation_mode: isAbc
      ? (input.allocationMode ?? "category_pool")
      : "category_pool",
  };
  if (input.id) payload.id = input.id;
  if (includeReceiptPath) payload.receipt_path = receiptPath;
  if (isAbc && input.inlineAllocations && input.inlineAllocations.length > 0) {
    payload.allocations = buildAllocationRpcItems(input.inlineAllocations);
  }

  try {
    if (isAbc) {
      try {
        await client.rpc("ensure_default_category_allocation", {
          p_workspace: workspaceId,
          p_category: input.categoryId,
        });
        await client.rpc("ensure_period_capacities", {
          p_workspace: workspaceId,
          p_period: formatPeriodSql(input.period),
        });
      } catch {
        // Non-blocking helper for custom categories / future periods
      }
    }
    const { data: expenseId, error } = await client.rpc("save_expense", {
      p_payload: payload,
    });
    if (error) throw error;
    const saved = await getExpense(client, String(expenseId));
    if (!saved) {
      throw new AppFailure(
        "validation",
        "Transaksi pengeluaran tidak ditemukan setelah disimpan.",
      );
    }
    return saved;
  } catch (error) {
    if (uploadedPath) {
      await client.storage
        .from(RECEIPT_BUCKET)
        .remove([uploadedPath])
        .catch(() => {});
    }
    throw mapAppError(error);
  }
}

export async function deleteExpense(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  let oldReceiptPath: string | null = null;
  try {
    const existing = await getExpense(client, id);
    oldReceiptPath = existing?.receiptPath ?? null;
  } catch {
    oldReceiptPath = null;
  }

  try {
    const { error } = await client.rpc("delete_expense", { p_expense: id });
    if (error) throw error;
    if (oldReceiptPath) {
      await client.storage
        .from(RECEIPT_BUCKET)
        .remove([oldReceiptPath])
        .catch(() => {});
    }
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function createReceiptSignedUrl(
  client: SupabaseClient,
  receiptPath: string,
): Promise<string | null> {
  if (!receiptPath.trim()) return null;
  try {
    const { data, error } = await client.storage
      .from(RECEIPT_BUCKET)
      .createSignedUrl(receiptPath, 3600);
    if (error) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function listRecurringTemplates(
  client: SupabaseClient,
  workspaceId: string,
): Promise<RecurringExpenseTemplate[]> {
  try {
    const { data, error } = await client
      .from("recurring_expense_templates")
      .select(TEMPLATE_SELECT)
      .eq("workspace_id", workspaceId)
      .order("day_of_month", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapTemplateRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function upsertRecurringTemplate(
  client: SupabaseClient,
  workspaceId: string,
  input: {
    id?: string;
    categoryId: string;
    name: string;
    classification: ExpenseClassification;
    defaultAmount: DecimalValue;
    paymentMethod: PaymentMethod;
    dayOfMonth: number;
    isEstimateDefault: boolean;
    sourceNoteDefault: string;
    notes?: string | null;
    isActive: boolean;
  },
): Promise<RecurringExpenseTemplate> {
  const name = input.name.trim();
  if (!name) throw new AppFailure("validation", "Nama pos rutin wajib diisi.");
  if (input.defaultAmount.lte(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Nominal pengeluaran harus lebih dari 0.",
    );
  }
  if (input.dayOfMonth < 1 || input.dayOfMonth > 28) {
    throw new AppFailure(
      "validation",
      "Tanggal jatuh tempo rutin harus antara 1 sampai 28.",
    );
  }
  const payload = {
    category_id: input.categoryId,
    name,
    classification: input.classification,
    default_amount: input.defaultAmount.toString(),
    payment_method: input.paymentMethod,
    day_of_month: input.dayOfMonth,
    allocation_mode: "category_pool",
    is_estimate_default: input.isEstimateDefault,
    source_note_default:
      input.sourceNoteDefault.trim() || "Perkiraan rutin bulanan",
    notes: input.notes?.trim() || null,
    is_active: input.isActive,
  };
  try {
    if (input.id) {
      const { data, error } = await client
        .from("recurring_expense_templates")
        .update(payload)
        .eq("id", input.id)
        .select(TEMPLATE_SELECT)
        .single();
      if (error) throw error;
      return mapTemplateRow(data as unknown as Record<string, unknown>);
    }
    const { data, error } = await client
      .from("recurring_expense_templates")
      .insert({ ...payload, workspace_id: workspaceId })
      .select(TEMPLATE_SELECT)
      .single();
    if (error) throw error;
    return mapTemplateRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteRecurringTemplate(
  client: SupabaseClient,
  templateId: string,
): Promise<void> {
  try {
    const { error } = await client
      .from("recurring_expense_templates")
      .delete()
      .eq("id", templateId);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function applyRecurringExpenses(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<number> {
  try {
    const { data, error } = await client.rpc("apply_recurring_expenses", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    return Number(data ?? 0);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getExpensePeriodSummary(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<ExpensePeriodSummary> {
  try {
    const { data, error } = await client.rpc("expense_period_summary", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    if (!data || typeof data !== "object") return emptyExpenseSummary(period);
    return mapSummaryJson(data as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getFullCostReconciliation(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<FullCostReconciliation> {
  try {
    const { data, error } = await client.rpc("full_cost_reconciliation", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    const json = (data ?? {}) as Record<string, unknown>;
    return {
      period: normalizePeriod(String(json.period)),
      expenseSummary: mapSummaryJson(
        (json.expense_summary ?? {}) as Record<string, unknown>,
      ),
      abcEligibleExpenseTotal: parseDecimal(json.abc_eligible_expense_total),
      syncedResourceCostTotal: parseDecimal(json.synced_resource_cost_total),
      manualResourceCostTotal: parseDecimal(json.manual_resource_cost_total),
      syncGap: parseDecimal(json.sync_gap),
      resourceTotal: parseDecimal(json.resource_total),
      allocatedTotal: parseDecimal(json.allocated_total),
      unallocatedTotal: parseDecimal(json.unallocated_total),
      absorbedTotal: parseDecimal(json.absorbed_total),
      unusedTotal: parseDecimal(json.unused_total),
      directMaterialInvoices: parseDecimal(json.direct_material_invoices),
      theoreticalRecipeMaterial: parseDecimal(json.theoretical_recipe_material),
      materialPurchaseVariance: parseDecimal(json.material_purchase_variance),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getPeriodDataOrigin(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<PeriodDataOrigin> {
  try {
    const { data, error } = await client.rpc("period_data_origin", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, unknown>;
    const p = normalizePeriod(raw.period ? String(raw.period) : period);
    const expenseSeedCount = Number(raw.expense_seed_count ?? 0);
    const expenseUserCount = Number(raw.expense_user_count ?? 0);
    const calcSeedCount = Number(raw.calc_seed_count ?? 0);
    const calcUserCount = Number(raw.calc_user_count ?? 0);
    const label = formatPeriodIndonesian(p);

    let subtleNote: string | null = null;
    if (expenseSeedCount > 0 && expenseUserCount === 0) {
      subtleNote = `Data ${label} merupakan simulasi awal untuk referensi presentasi dan dapat diubah atau dihapus kapan saja.`;
    } else if (expenseSeedCount > 0 && expenseUserCount > 0) {
      subtleNote = `Sebagian data ${label} berasal dari simulasi awal (${expenseSeedCount}) dan sebagian dicatat pengguna (${expenseUserCount}).`;
    }

    return {
      period: p,
      expenseSeedCount,
      expenseUserCount,
      calcSeedCount,
      calcUserCount,
      subtleNote,
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

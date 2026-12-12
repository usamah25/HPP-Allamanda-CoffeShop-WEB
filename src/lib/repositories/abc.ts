import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildAllocationRpcItems,
  type AllocationDraftItem,
} from "@/lib/allocation-math";
import {
  DECIMAL_HUNDRED,
  DECIMAL_ZERO,
  parseDecimal,
  parseOptionalDecimal,
  type DecimalValue,
} from "@/lib/decimal";
import { AppFailure, mapAppError } from "@/lib/errors";
import {
  formatPeriodSql,
  normalizePeriod,
  type PeriodDate,
} from "@/lib/formatters";
import type { CapacityMode } from "./workspace";

export type CostClass = "labor" | "overhead";

export interface Activity {
  id: string;
  workspaceId: string;
  name: string;
  costClass: CostClass;
  driverName: string;
}

export interface ResourceAllocation {
  resourceCostId: string;
  activityId: string;
  activityName: string | null;
  sharePct: DecimalValue;
}

export interface ResourceCost {
  id: string;
  workspaceId: string;
  period: string;
  name: string;
  amount: DecimalValue;
  isEstimate: boolean;
  sourceNote: string | null;
  sourceType: "manual" | "expense_ledger";
  expenseCategoryId: string | null;
  sourceExpenseId: string | null;
  allocations: ResourceAllocation[];
}

export interface ActivityCapacityEntry {
  workspaceId: string;
  activityId: string;
  period: string;
  capacityQty: DecimalValue;
  isEstimate: boolean;
  sourceNote: string | null;
}

export interface ProductActivityUsageEntry {
  workspaceId: string;
  productId: string;
  activityId: string;
  driverQtyPerBatch: DecimalValue;
  isEstimate: boolean;
  sourceNote: string | null;
}

export interface ProductionVolumeEntry {
  workspaceId: string;
  productId: string;
  period: string;
  unitsProduced: DecimalValue;
  isEstimate: boolean;
  sourceNote: string | null;
}

export interface ReadinessStep {
  key: string;
  label: string;
  required: boolean;
  status: "done" | "missing" | "warning";
  detail: string;
}

export interface DataReadiness {
  ready: boolean;
  period: PeriodDate;
  capacityMode: CapacityMode;
  steps: ReadinessStep[];
  estimateInputs: number;
  totalInputs: number;
  missingSourceNotes: number;
}

export interface ActivityReconciliationItem {
  activityId: string;
  activityName: string;
  costClass: string;
  driverName: string;
  pool: DecimalValue;
  capacityQty: DecimalValue | null;
  consumedQty: DecimalValue;
  rate: DecimalValue | null;
  absorbed: DecimalValue;
  unused: DecimalValue;
}

export interface PeriodReconciliation {
  period: PeriodDate;
  resourceTotal: DecimalValue;
  allocatedTotal: DecimalValue;
  unallocatedTotal: DecimalValue;
  absorbedTotal: DecimalValue;
  unusedTotal: DecimalValue;
  unusedPercentOfPool: DecimalValue;
  activities: ActivityReconciliationItem[];
}

const RC_SELECT =
  "id, workspace_id, period, name, amount, is_estimate, source_note, " +
  "source_type, expense_category_id, source_expense_id, " +
  "resource_allocations(resource_cost_id, activity_id, share_pct, activities(name))";

function mapResourceCostRow(row: Record<string, unknown>): ResourceCost {
  const rawAllocs = Array.isArray(row.resource_allocations)
    ? row.resource_allocations
    : [];
  const allocations: ResourceAllocation[] = rawAllocs.map((e) => {
    const m = e as Record<string, unknown>;
    const act = m.activities as Record<string, unknown> | null;
    return {
      resourceCostId: String(m.resource_cost_id ?? row.id),
      activityId: String(m.activity_id),
      activityName: act?.name ? String(act.name) : null,
      sharePct: parseDecimal(m.share_pct),
    };
  });
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    period: String(row.period),
    name: String(row.name),
    amount: parseDecimal(row.amount),
    isEstimate: Boolean(row.is_estimate ?? true),
    sourceNote: row.source_note ? String(row.source_note) : null,
    sourceType:
      row.source_type === "expense_ledger" ? "expense_ledger" : "manual",
    expenseCategoryId: row.expense_category_id
      ? String(row.expense_category_id)
      : null,
    sourceExpenseId: row.source_expense_id ? String(row.source_expense_id) : null,
    allocations,
  };
}

export async function listActivities(
  client: SupabaseClient,
  workspaceId: string,
): Promise<Activity[]> {
  try {
    const { data, error } = await client
      .from("activities")
      .select("id, workspace_id, name, cost_class, driver_name")
      .eq("workspace_id", workspaceId)
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      name: String(r.name),
      costClass: r.cost_class === "labor" ? "labor" : "overhead",
      driverName: String(r.driver_name),
    }));
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function saveActivity(
  client: SupabaseClient,
  workspaceId: string,
  input: { id?: string; name: string; costClass: CostClass; driverName: string },
): Promise<Activity> {
  const name = input.name.trim();
  const driverName = input.driverName.trim();
  if (!name) throw new AppFailure("validation", "Nama aktivitas wajib diisi.");
  if (!driverName) {
    throw new AppFailure("validation", "Nama pemicu biaya wajib diisi.");
  }
  const payload = {
    name,
    cost_class: input.costClass,
    driver_name: driverName,
  };
  try {
    const query = input.id
      ? client
          .from("activities")
          .update(payload)
          .eq("id", input.id)
          .select("id, workspace_id, name, cost_class, driver_name")
          .single()
      : client
          .from("activities")
          .insert({ ...payload, workspace_id: workspaceId })
          .select("id, workspace_id, name, cost_class, driver_name")
          .single();
    const { data, error } = await query;
    if (error) throw error;
    return {
      id: String(data.id),
      workspaceId: String(data.workspace_id),
      name: String(data.name),
      costClass: data.cost_class === "labor" ? "labor" : "overhead",
      driverName: String(data.driver_name),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteActivity(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const [a, u, c] = await Promise.all([
      client
        .from("resource_allocations")
        .select("resource_cost_id")
        .eq("activity_id", id)
        .limit(1),
      client
        .from("product_activity_usage")
        .select("product_id")
        .eq("activity_id", id)
        .limit(1),
      client
        .from("activity_capacity")
        .select("period")
        .eq("activity_id", id)
        .limit(1),
    ]);
    if (
      (a.data?.length ?? 0) > 0 ||
      (u.data?.length ?? 0) > 0 ||
      (c.data?.length ?? 0) > 0
    ) {
      throw new AppFailure(
        "validation",
        "Ubah atau hapus alokasi/pemakaian aktivitas ini terlebih dahulu.",
      );
    }
    const { error } = await client.from("activities").delete().eq("id", id);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listResourceCosts(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<ResourceCost[]> {
  try {
    const { data, error } = await client
      .from("resource_costs")
      .select(RC_SELECT)
      .eq("workspace_id", workspaceId)
      .eq("period", formatPeriodSql(period))
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapResourceCostRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getResourceCost(
  client: SupabaseClient,
  id: string,
): Promise<ResourceCost | null> {
  try {
    const { data, error } = await client
      .from("resource_costs")
      .select(RC_SELECT)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? mapResourceCostRow(data as unknown as Record<string, unknown>)
      : null;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function saveResourceCost(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
  input: {
    id?: string;
    name: string;
    amount: DecimalValue;
    isEstimate: boolean;
    sourceNote: string;
  },
): Promise<ResourceCost> {
  const name = input.name.trim();
  const note = input.sourceNote.trim();
  if (!name) {
    throw new AppFailure("validation", "Nama biaya sumber daya wajib diisi.");
  }
  if (input.amount.lt(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Nominal biaya tidak boleh negatif.");
  }
  if (!note) {
    throw new AppFailure("validation", "Catatan sumber wajib diisi.");
  }
  const payload = {
    name,
    amount: input.amount.toString(),
    is_estimate: input.isEstimate,
    source_note: note,
  };
  try {
    const query = input.id
      ? client
          .from("resource_costs")
          .update(payload)
          .eq("id", input.id)
          .select(RC_SELECT)
          .single()
      : client
          .from("resource_costs")
          .insert({
            ...payload,
            workspace_id: workspaceId,
            period: formatPeriodSql(period),
          })
          .select(RC_SELECT)
          .single();
    const { data, error } = await query;
    if (error) throw error;
    return mapResourceCostRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteResourceCost(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const { error } = await client.from("resource_costs").delete().eq("id", id);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function saveResourceAllocations(
  client: SupabaseClient,
  resourceCostId: string,
  items: AllocationDraftItem[],
): Promise<void> {
  const rpcItems = buildAllocationRpcItems(items);
  try {
    const { error } = await client.rpc("save_allocations", {
      p_resource_cost: resourceCostId,
      p_items: rpcItems,
    });
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listActivityCapacities(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<ActivityCapacityEntry[]> {
  try {
    const { data, error } = await client
      .from("activity_capacity")
      .select(
        "workspace_id, activity_id, period, capacity_qty, is_estimate, source_note",
      )
      .eq("workspace_id", workspaceId)
      .eq("period", formatPeriodSql(period));
    if (error) throw error;
    return (data ?? []).map((r) => ({
      workspaceId: String(r.workspace_id),
      activityId: String(r.activity_id),
      period: String(r.period),
      capacityQty: parseDecimal(r.capacity_qty),
      isEstimate: Boolean(r.is_estimate ?? true),
      sourceNote: r.source_note ? String(r.source_note) : null,
    }));
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function upsertActivityCapacity(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
  input: {
    activityId: string;
    capacityQty: DecimalValue;
    isEstimate: boolean;
    sourceNote: string;
  },
): Promise<void> {
  if (input.capacityQty.lte(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Kapasitas driver harus lebih dari 0.");
  }
  const note = input.sourceNote.trim();
  if (!note) throw new AppFailure("validation", "Catatan sumber wajib diisi.");
  try {
    const { error } = await client.from("activity_capacity").upsert(
      {
        workspace_id: workspaceId,
        activity_id: input.activityId,
        period: formatPeriodSql(period),
        capacity_qty: input.capacityQty.toString(),
        is_estimate: input.isEstimate,
        source_note: note,
      },
      { onConflict: "activity_id,period" },
    );
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listProductActivityUsages(
  client: SupabaseClient,
  productId: string,
): Promise<ProductActivityUsageEntry[]> {
  try {
    const { data, error } = await client
      .from("product_activity_usage")
      .select(
        "workspace_id, product_id, activity_id, driver_qty_per_batch, is_estimate, source_note",
      )
      .eq("product_id", productId);
    if (error) throw error;
    return (data ?? []).map((r) => ({
      workspaceId: String(r.workspace_id),
      productId: String(r.product_id),
      activityId: String(r.activity_id),
      driverQtyPerBatch: parseDecimal(r.driver_qty_per_batch),
      isEstimate: Boolean(r.is_estimate ?? true),
      sourceNote: r.source_note ? String(r.source_note) : null,
    }));
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function upsertProductActivityUsage(
  client: SupabaseClient,
  workspaceId: string,
  input: {
    productId: string;
    activityId: string;
    driverQtyPerBatch: DecimalValue;
    isEstimate: boolean;
    sourceNote: string;
  },
): Promise<void> {
  if (input.driverQtyPerBatch.lt(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Pemakaian driver tidak boleh negatif.",
    );
  }
  const note = input.sourceNote.trim();
  if (!note) throw new AppFailure("validation", "Catatan sumber wajib diisi.");
  try {
    const { error } = await client.from("product_activity_usage").upsert(
      {
        workspace_id: workspaceId,
        product_id: input.productId,
        activity_id: input.activityId,
        driver_qty_per_batch: input.driverQtyPerBatch.toString(),
        is_estimate: input.isEstimate,
        source_note: note,
      },
      { onConflict: "product_id,activity_id" },
    );
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function listProductionVolumes(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<ProductionVolumeEntry[]> {
  try {
    const { data, error } = await client
      .from("production_volumes")
      .select(
        "workspace_id, product_id, period, units_produced, is_estimate, source_note",
      )
      .eq("workspace_id", workspaceId)
      .eq("period", formatPeriodSql(period));
    if (error) throw error;
    return (data ?? []).map((r) => ({
      workspaceId: String(r.workspace_id),
      productId: String(r.product_id),
      period: String(r.period),
      unitsProduced: parseDecimal(r.units_produced),
      isEstimate: Boolean(r.is_estimate ?? true),
      sourceNote: r.source_note ? String(r.source_note) : null,
    }));
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function upsertProductionVolume(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
  input: {
    productId: string;
    unitsProduced: DecimalValue;
    isEstimate: boolean;
    sourceNote: string;
  },
): Promise<void> {
  if (input.unitsProduced.lt(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Volume produksi tidak boleh negatif.",
    );
  }
  const note = input.sourceNote.trim();
  if (!note) throw new AppFailure("validation", "Catatan sumber wajib diisi.");
  try {
    const { error } = await client.from("production_volumes").upsert(
      {
        workspace_id: workspaceId,
        product_id: input.productId,
        period: formatPeriodSql(period),
        units_produced: input.unitsProduced.toString(),
        is_estimate: input.isEstimate,
        source_note: note,
      },
      { onConflict: "product_id,period" },
    );
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getDataReadiness(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<DataReadiness> {
  try {
    const { data, error } = await client.rpc("data_readiness", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    const json = (data ?? {}) as Record<string, unknown>;
    const rawSteps = Array.isArray(json.steps) ? json.steps : [];
    return {
      ready: Boolean(json.ready ?? false),
      period: normalizePeriod(json.period ? String(json.period) : period),
      capacityMode:
        json.capacity_mode === "absorb_all" ? "absorb_all" : "capacity",
      steps: rawSteps.map((s) => {
        const m = s as Record<string, unknown>;
        return {
          key: String(m.key),
          label: String(m.label),
          required: Boolean(m.required),
          status:
            m.status === "done"
              ? "done"
              : m.status === "warning"
                ? "warning"
                : "missing",
          detail: String(m.detail ?? ""),
        };
      }),
      estimateInputs: Number(json.estimate_inputs ?? 0),
      totalInputs: Number(json.total_inputs ?? 0),
      missingSourceNotes: Number(json.missing_source_notes ?? 0),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getPeriodReconciliation(
  client: SupabaseClient,
  workspaceId: string,
  period: PeriodDate,
): Promise<PeriodReconciliation> {
  try {
    const { data, error } = await client.rpc("period_reconciliation", {
      p_workspace: workspaceId,
      p_period: formatPeriodSql(period),
    });
    if (error) throw error;
    const json = (data ?? {}) as Record<string, unknown>;
    const rawActs = Array.isArray(json.activities) ? json.activities : [];
    const allocatedTotal = parseDecimal(json.allocated_total);
    const unusedTotal = parseDecimal(json.unused_total);
    const unusedPercentOfPool = allocatedTotal.gt(DECIMAL_ZERO)
      ? unusedTotal.mul(DECIMAL_HUNDRED).div(allocatedTotal)
      : DECIMAL_ZERO;

    return {
      period: normalizePeriod(json.period ? String(json.period) : period),
      resourceTotal: parseDecimal(json.resource_total),
      allocatedTotal,
      unallocatedTotal: parseDecimal(json.unallocated_total),
      absorbedTotal: parseDecimal(json.absorbed_total),
      unusedTotal,
      unusedPercentOfPool,
      activities: rawActs.map((e) => {
        const a = e as Record<string, unknown>;
        return {
          activityId: String(a.activity_id),
          activityName: String(a.activity_name),
          costClass: String(a.cost_class),
          driverName: String(a.driver_name),
          pool: parseDecimal(a.pool),
          capacityQty: parseOptionalDecimal(a.capacity_qty),
          consumedQty: parseDecimal(a.consumed_qty),
          rate: parseOptionalDecimal(a.rate),
          absorbed: parseDecimal(a.absorbed),
          unused: parseDecimal(a.unused),
        };
      }),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

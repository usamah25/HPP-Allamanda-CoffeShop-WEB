import {
  Decimal,
  DECIMAL_HUNDRED,
  DECIMAL_ZERO,
  type DecimalValue,
} from "@/lib/decimal";
import {
  formatPeriodKey,
  normalizePeriod,
  type PeriodDate,
} from "@/lib/formatters";
import type { CalculationRecord } from "@/lib/repositories/calculation";
import type { ExpenseRecord } from "@/lib/repositories/expenses";

export interface CostCompositionItem {
  recordId: string;
  productGroupKey: string;
  productName: string;
  period: PeriodDate;
  calculatedAt: string;
  materialCost: DecimalValue;
  laborCost: DecimalValue;
  overheadCost: DecimalValue;
  totalCost: DecimalValue;
  unitCost: DecimalValue;
  suggestedPrice: DecimalValue;
  materialPct: DecimalValue;
  laborPct: DecimalValue;
  overheadPct: DecimalValue;
  revisionCount: number;
}

export interface MonthlyTrendPoint {
  recordId: string;
  period: PeriodDate;
  periodKey: string;
  unitCost: DecimalValue;
  suggestedPrice: DecimalValue;
  materialCost: DecimalValue;
  laborCost: DecimalValue;
  overheadCost: DecimalValue;
  revisionCount: number;
}

export interface ProductTrendSeries {
  productGroupKey: string;
  productName: string;
  points: MonthlyTrendPoint[];
  latestDelta: {
    previousPeriod: PeriodDate;
    currentPeriod: PeriodDate;
    previousUnitCost: DecimalValue;
    currentUnitCost: DecimalValue;
    deltaRupiah: DecimalValue;
    deltaPct: DecimalValue | null;
  } | null;
}

export interface MonthlyExpenseTrendPoint {
  period: PeriodDate;
  periodKey: string;
  totalAll: DecimalValue;
  abcEligibleTotal: DecimalValue;
  directMaterialTotal: DecimalValue;
  periodExpenseTotal: DecimalValue;
  unexpectedExpenseTotal: DecimalValue;
  transactionCount: number;
}

function pickLatest(group: CalculationRecord[]): CalculationRecord {
  let best = group[0];
  for (let i = 1; i < group.length; i += 1) {
    const candidate = group[i];
    if (
      candidate.calculatedAt > best.calculatedAt ||
      (candidate.calculatedAt === best.calculatedAt && candidate.id > best.id)
    ) {
      best = candidate;
    }
  }
  return best;
}

export function computeSharePct(
  part: DecimalValue,
  total: DecimalValue,
): DecimalValue {
  if (total.lte(DECIMAL_ZERO)) return DECIMAL_ZERO;
  return part
    .mul(DECIMAL_HUNDRED)
    .div(total)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function latestSnapshotsForPeriod(
  records: CalculationRecord[],
  period: PeriodDate,
): CalculationRecord[] {
  const key = formatPeriodKey(period);
  const byProduct = new Map<string, CalculationRecord[]>();
  for (const r of records) {
    if (r.periodKey !== key) continue;
    const arr = byProduct.get(r.productGroupKey) ?? [];
    arr.push(r);
    byProduct.set(r.productGroupKey, arr);
  }
  return Array.from(byProduct.values())
    .map(pickLatest)
    .sort((a, b) =>
      a.productName.toLowerCase().localeCompare(b.productName.toLowerCase()),
    );
}

export function buildCostComposition(
  records: CalculationRecord[],
  period: PeriodDate,
): CostCompositionItem[] {
  const key = formatPeriodKey(period);
  const byProduct = new Map<string, CalculationRecord[]>();
  for (const r of records) {
    if (r.periodKey !== key) continue;
    const arr = byProduct.get(r.productGroupKey) ?? [];
    arr.push(r);
    byProduct.set(r.productGroupKey, arr);
  }

  const items: CostCompositionItem[] = [];
  for (const [groupKey, group] of byProduct.entries()) {
    const latest = pickLatest(group);
    const total = latest.totalCost;
    items.push({
      recordId: latest.id,
      productGroupKey: groupKey,
      productName: latest.productName,
      period: latest.period,
      calculatedAt: latest.calculatedAt,
      materialCost: latest.materialCost,
      laborCost: latest.laborCost,
      overheadCost: latest.overheadCost,
      totalCost: total,
      unitCost: latest.unitCost,
      suggestedPrice: latest.suggestedPrice,
      materialPct: computeSharePct(latest.materialCost, total),
      laborPct: computeSharePct(latest.laborCost, total),
      overheadPct: computeSharePct(latest.overheadCost, total),
      revisionCount: group.length,
    });
  }
  return items.sort((a, b) =>
    a.productName.toLowerCase().localeCompare(b.productName.toLowerCase()),
  );
}

export function buildMonthlyHppTrends(
  allRecords: CalculationRecord[],
): ProductTrendSeries[] {
  const byProduct = new Map<string, CalculationRecord[]>();
  for (const r of allRecords) {
    const arr = byProduct.get(r.productGroupKey) ?? [];
    arr.push(r);
    byProduct.set(r.productGroupKey, arr);
  }

  const series: ProductTrendSeries[] = [];
  for (const [groupKey, group] of byProduct.entries()) {
    const byPeriod = new Map<string, CalculationRecord[]>();
    for (const r of group) {
      const arr = byPeriod.get(r.periodKey) ?? [];
      arr.push(r);
      byPeriod.set(r.periodKey, arr);
    }

    const points: MonthlyTrendPoint[] = Array.from(byPeriod.values())
      .map((pGroup) => {
        const latest = pickLatest(pGroup);
        return {
          recordId: latest.id,
          period: latest.period,
          periodKey: latest.periodKey,
          unitCost: latest.unitCost,
          suggestedPrice: latest.suggestedPrice,
          materialCost: latest.materialCost,
          laborCost: latest.laborCost,
          overheadCost: latest.overheadCost,
          revisionCount: pGroup.length,
        };
      })
      .sort((a, b) => a.periodKey.localeCompare(b.periodKey));

    const overallLatest = pickLatest(group);
    let latestDelta: ProductTrendSeries["latestDelta"] = null;
    if (points.length >= 2) {
      const prev = points[points.length - 2];
      const curr = points[points.length - 1];
      const diff = curr.unitCost.minus(prev.unitCost);
      const pct = prev.unitCost.gt(DECIMAL_ZERO)
        ? diff
            .mul(DECIMAL_HUNDRED)
            .div(prev.unitCost)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        : null;
      latestDelta = {
        previousPeriod: prev.period,
        currentPeriod: curr.period,
        previousUnitCost: prev.unitCost,
        currentUnitCost: curr.unitCost,
        deltaRupiah: diff,
        deltaPct: pct,
      };
    }

    series.push({
      productGroupKey: groupKey,
      productName: overallLatest.productName,
      points,
      latestDelta,
    });
  }

  return series.sort((a, b) =>
    a.productName.toLowerCase().localeCompare(b.productName.toLowerCase()),
  );
}

export function buildMonthlyExpenseTrends(
  records: ExpenseRecord[],
): MonthlyExpenseTrendPoint[] {
  const buckets = new Map<string, ExpenseRecord[]>();
  for (const r of records) {
    const key = formatPeriodKey(r.period);
    const arr = buckets.get(key) ?? [];
    arr.push(r);
    buckets.set(key, arr);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => {
      let totalAll = DECIMAL_ZERO;
      let abcEligibleTotal = DECIMAL_ZERO;
      let directMaterialTotal = DECIMAL_ZERO;
      let periodExpenseTotal = DECIMAL_ZERO;
      let unexpectedExpenseTotal = DECIMAL_ZERO;
      for (const e of list) {
        totalAll = totalAll.plus(e.amount);
        if (e.classification === "abc_labor" || e.classification === "abc_overhead") {
          abcEligibleTotal = abcEligibleTotal.plus(e.amount);
        } else if (e.classification === "direct_material") {
          directMaterialTotal = directMaterialTotal.plus(e.amount);
        } else if (e.classification === "period_expense") {
          periodExpenseTotal = periodExpenseTotal.plus(e.amount);
        } else {
          unexpectedExpenseTotal = unexpectedExpenseTotal.plus(e.amount);
        }
      }
      return {
        period: normalizePeriod(key),
        periodKey: key,
        totalAll,
        abcEligibleTotal,
        directMaterialTotal,
        periodExpenseTotal,
        unexpectedExpenseTotal,
        transactionCount: list.length,
      };
    });
}

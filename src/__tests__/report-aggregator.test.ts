import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import {
  buildCostComposition,
  buildMonthlyHppTrends,
  computeSharePct,
} from "@/lib/report-aggregator";
import { formatDecimal } from "@/lib/formatters";
import type { CalculationRecord } from "@/lib/repositories/calculation";

function makeRecord(overrides: Partial<CalculationRecord>): CalculationRecord {
  return {
    id: "rec-1",
    workspaceId: "ws-1",
    productId: "p-1",
    productName: "Es Kopi Gula Aren",
    productGroupKey: "p-1",
    period: { year: 2026, month: 11 },
    periodKey: "2026-11",
    calculatedAt: "2026-11-10T10:00:00Z",
    createdBy: null,
    yieldQty: new Decimal("1"),
    materialCost: new Decimal("11069"),
    laborCost: new Decimal("1864"),
    overheadCost: new Decimal("930"),
    totalCost: new Decimal("13863"),
    unitCost: new Decimal("13863"),
    capacityMode: "capacity",
    pricingMethod: "margin",
    pricingPercent: new Decimal("50"),
    suggestedPrice: new Decimal("28000"),
    profitPerUnit: new Decimal("14137"),
    actualMarginPct: new Decimal("50.4893"),
    roundingStep: 500,
    formulaVersion: 1,
    ingredients: [],
    activities: [],
    warnings: [],
    pricingSnapshot: null,
    ...overrides,
  };
}

describe("report-aggregator", () => {
  it("computes half-up expense shares matching Nov 2026 QA (46,1%, 49,7%, 4,3%)", () => {
    const total = new Decimal("19315000");
    expect(formatDecimal(computeSharePct(new Decimal("8900000"), total), 1)).toBe(
      "46,1",
    );
    expect(formatDecimal(computeSharePct(new Decimal("9590000"), total), 1)).toBe(
      "49,7",
    );
    expect(formatDecimal(computeSharePct(new Decimal("825000"), total), 1)).toBe(
      "4,3",
    );
  });

  it("picks latest revision per product and computes monthly delta", () => {
    const oct = makeRecord({
      id: "r-oct",
      period: { year: 2026, month: 10 },
      periodKey: "2026-10",
      calculatedAt: "2026-10-20T10:00:00Z",
      unitCost: new Decimal("13000"),
      totalCost: new Decimal("13000"),
    });
    const novOld = makeRecord({
      id: "r-nov-1",
      calculatedAt: "2026-11-05T10:00:00Z",
      unitCost: new Decimal("13500"),
      totalCost: new Decimal("13500"),
    });
    const novLatest = makeRecord({
      id: "r-nov-2",
      calculatedAt: "2026-11-15T10:00:00Z",
      unitCost: new Decimal("13863"),
      totalCost: new Decimal("13863"),
    });

    const comp = buildCostComposition([oct, novOld, novLatest], {
      year: 2026,
      month: 11,
    });
    expect(comp).toHaveLength(1);
    expect(comp[0].recordId).toBe("r-nov-2");
    expect(comp[0].revisionCount).toBe(2);

    const trends = buildMonthlyHppTrends([oct, novOld, novLatest]);
    expect(trends).toHaveLength(1);
    expect(trends[0].points).toHaveLength(2);
    expect(trends[0].latestDelta?.deltaRupiah.toString()).toBe("863");
  });
});

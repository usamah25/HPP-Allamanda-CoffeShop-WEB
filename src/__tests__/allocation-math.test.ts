import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import { buildAllocationRpcItems, sumAllocations } from "@/lib/allocation-math";

describe("allocation-math", () => {
  it("accepts exact 100% split and formats RPC payload as numeric strings", () => {
    const items = [
      { activityId: "a1", sharePct: new Decimal("60.5") },
      { activityId: "a2", sharePct: new Decimal("39.5") },
    ];
    expect(sumAllocations(items).toString()).toBe("100");
    expect(buildAllocationRpcItems(items)).toEqual([
      { activity_id: "a1", share_pct: "60.5" },
      { activity_id: "a2", share_pct: "39.5" },
    ]);
  });

  it("rejects sum != 100%, duplicates, and zero/negative shares", () => {
    expect(() =>
      buildAllocationRpcItems([
        { activityId: "a1", sharePct: new Decimal("50") },
        { activityId: "a2", sharePct: new Decimal("40") },
      ]),
    ).toThrow("tepat 100%");

    expect(() =>
      buildAllocationRpcItems([
        { activityId: "a1", sharePct: new Decimal("50") },
        { activityId: "a1", sharePct: new Decimal("50") },
      ]),
    ).toThrow("tidak boleh dobel");

    expect(() =>
      buildAllocationRpcItems([
        { activityId: "a1", sharePct: new Decimal("0") },
        { activityId: "a2", sharePct: new Decimal("100") },
      ]),
    ).toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import { suggestPrice } from "@/lib/pricing-math";

describe("suggestPrice (docs/02-CALCULATION-SPEC.md parity)", () => {
  it("matches Es Kopi Gula Aren Nov 2026: HPP 13.863, margin 50%, step 500 -> Rp28.000", () => {
    const res = suggestPrice({
      unitCost: new Decimal("13863"),
      method: "margin",
      percent: new Decimal("50"),
      roundingStep: 500,
    });
    expect(res.rawPrice.toString()).toBe("27726");
    expect(res.suggestedPrice.toString()).toBe("28000");
    expect(res.profitPerUnit.toString()).toBe("14137");
  });

  it("matches exact markup 25% = margin 20% identity without floating drift (D-10 1e-6)", () => {
    const mk = suggestPrice({
      unitCost: new Decimal("20000"),
      method: "markup",
      percent: new Decimal("25"),
      roundingStep: 500,
    });
    const mg = suggestPrice({
      unitCost: new Decimal("20000"),
      method: "margin",
      percent: new Decimal("20"),
      roundingStep: 500,
    });
    expect(mk.suggestedPrice.toString()).toBe("25000");
    expect(mg.suggestedPrice.toString()).toBe("25000");
  });

  it("handles repeating decimal margin cleanly matching Postgres NUMERIC", () => {
    // 10000 / (1 - 1/3) -> margin 33.333333%
    const res = suggestPrice({
      unitCost: new Decimal("12345"),
      method: "margin",
      percent: new Decimal("55"),
      roundingStep: 500,
    });
    // 12345 / 0.45 = 27433.333... -> ceil to 500 = 27500
    expect(res.suggestedPrice.toString()).toBe("27500");
  });

  it("fails loudly on invalid margin >= 100%, negative percent, or step < 1", () => {
    expect(() =>
      suggestPrice({
        unitCost: new Decimal("10000"),
        method: "margin",
        percent: new Decimal("100"),
      }),
    ).toThrow("Margin harus di bawah 100 persen");

    expect(() =>
      suggestPrice({
        unitCost: new Decimal("10000"),
        method: "markup",
        percent: new Decimal("-5"),
      }),
    ).toThrow("Persentase tidak boleh negatif");

    expect(() =>
      suggestPrice({
        unitCost: new Decimal("10000"),
        method: "markup",
        percent: new Decimal("20"),
        roundingStep: 0,
      }),
    ).toThrow("Langkah pembulatan minimal 1");
  });
});

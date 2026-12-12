import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import { convertToBaseUnit, unitsForBaseUnit } from "@/lib/units";

describe("convertToBaseUnit", () => {
  it("converts kg->g, L->ml, and preserves g/ml/pcs using Decimal", () => {
    const kg = convertToBaseUnit(new Decimal("1.5"), "kg");
    expect(kg.baseUnit).toBe("g");
    expect(kg.quantityBase.toString()).toBe("1500");

    const liter = convertToBaseUnit(new Decimal("2"), "L");
    expect(liter.baseUnit).toBe("ml");
    expect(liter.quantityBase.toString()).toBe("2000");

    const pcs = convertToBaseUnit(new Decimal("12"), "pcs");
    expect(pcs.baseUnit).toBe("pcs");
    expect(pcs.quantityBase.toString()).toBe("12");
  });

  it("rejects zero or negative quantities", () => {
    expect(() => convertToBaseUnit(new Decimal("0"), "g")).toThrow();
    expect(() => convertToBaseUnit(new Decimal("-5"), "ml")).toThrow();
  });

  it("filters compatible units by baseUnit", () => {
    expect(unitsForBaseUnit("g").map((u) => u.symbol)).toEqual(["g", "kg"]);
    expect(unitsForBaseUnit("ml").map((u) => u.symbol)).toEqual(["ml", "L"]);
    expect(unitsForBaseUnit("pcs").map((u) => u.symbol)).toEqual(["pcs"]);
  });
});

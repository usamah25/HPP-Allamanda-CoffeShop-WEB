import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import {
  formatDecimal,
  formatPeriodIndonesian,
  formatPeriodShortIndonesian,
  formatPeriodSql,
  formatRupiah,
  shiftPeriod,
  tryParseIndonesianNumber,
  tryParseWasteFraction,
  wasteFractionToPercent,
} from "@/lib/formatters";

describe("formatRupiah & formatDecimal", () => {
  it("formats Rupiah with dot thousands and half-up rounding", () => {
    expect(formatRupiah(new Decimal("13315"))).toBe("Rp13.315");
    expect(formatRupiah(new Decimal("13315.5"))).toBe("Rp13.316");
    expect(formatRupiah(new Decimal("13315.49"))).toBe("Rp13.315");
    expect(formatRupiah(new Decimal("-50000"))).toBe("-Rp50.000");
    expect(formatRupiah(new Decimal("23.5"), 2)).toBe("Rp23,50");
    expect(formatRupiah(new Decimal("19315000"))).toBe("Rp19.315.000");
  });

  it("formats decimals with comma and trims trailing zeros", () => {
    expect(formatDecimal(new Decimal("46.0782"), 1)).toBe("46,1");
    expect(formatDecimal(new Decimal("49.6505"), 1)).toBe("49,7");
    expect(formatDecimal(new Decimal("4.2713"), 1)).toBe("4,3");
    expect(formatDecimal(new Decimal("1000"), 2)).toBe("1.000");
    expect(formatDecimal(new Decimal("23.50"), 2)).toBe("23,5");
  });
});

describe("tryParseIndonesianNumber & waste fraction", () => {
  it("parses Indonesian grouped numbers, Rp prefix, comma and dot decimals", () => {
    expect(tryParseIndonesianNumber("Rp 300.000")?.toString()).toBe("300000");
    expect(tryParseIndonesianNumber("1.250,75")?.toString()).toBe("1250.75");
    expect(tryParseIndonesianNumber("0,5")?.toString()).toBe("0.5");
    expect(tryParseIndonesianNumber("18.25")?.toString()).toBe("18.25");
    expect(tryParseIndonesianNumber("abc")).toBeNull();
  });

  it("converts waste percentage <-> fraction safely", () => {
    expect(tryParseWasteFraction("2")?.toString()).toBe("0.02");
    expect(tryParseWasteFraction("0")?.toString()).toBe("0");
    expect(tryParseWasteFraction("100")).toBeNull();
    expect(tryParseWasteFraction("-1")).toBeNull();
    expect(wasteFractionToPercent(new Decimal("0.05")).toString()).toBe("5");
  });
});

describe("period helpers", () => {
  it("formats Indonesian period labels and shifts months across year boundary", () => {
    const nov = { year: 2026, month: 11 };
    expect(formatPeriodSql(nov)).toBe("2026-11-01");
    expect(formatPeriodIndonesian(nov)).toBe("November 2026");
    expect(formatPeriodShortIndonesian(nov)).toBe("Nov 26");
    expect(formatPeriodSql(shiftPeriod(nov, -1))).toBe("2026-10-01");
    expect(formatPeriodSql(shiftPeriod({ year: 2026, month: 12 }, 1))).toBe(
      "2027-01-01",
    );
  });
});

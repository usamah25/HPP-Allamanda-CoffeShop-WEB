import {
  Decimal,
  DECIMAL_HUNDRED,
  DECIMAL_ONE,
  DECIMAL_ZERO,
  type DecimalValue,
} from "./decimal";
import { AppFailure } from "./errors";

export type PricingMethod = "markup" | "margin";

export const PRESET_ROUNDING_STEPS = [1, 100, 500, 1000] as const;

export const PRICING_METHOD_META: Record<
  PricingMethod,
  { dbValue: PricingMethod; label: string; description: string }
> = {
  markup: {
    dbValue: "markup",
    label: "Markup",
    description:
      "Markup menambahkan persentase langsung di atas HPP (mis. markup 25% berarti harga = HPP × 1,25).",
  },
  margin: {
    dbValue: "margin",
    label: "Profit Margin",
    description:
      "Profit Margin adalah porsi laba dari harga jual (wajib di bawah 100%; margin 20% = markup 25%).",
  },
};

export interface PriceSuggestion {
  method: PricingMethod;
  percent: DecimalValue;
  unitCost: DecimalValue;
  rawPrice: DecimalValue;
  roundingStep: number;
  suggestedPrice: DecimalValue;
  profitPerUnit: DecimalValue;
  actualMarginPct: DecimalValue;
  actualMarkupPct: DecimalValue;
}

/**
 * Pure exact-Decimal mirror of `public.price_suggest` (`0001_init.sql:366-383`,
 * `docs/02-CALCULATION-SPEC.md` §2 & §4) used exclusively for interactive slider preview.
 * Authoritative persisted pricing is always recomputed server-side inside `save_calculation`.
 */
export function suggestPrice(params: {
  unitCost: DecimalValue;
  method: PricingMethod;
  percent: DecimalValue;
  roundingStep?: number;
}): PriceSuggestion {
  const { unitCost, method, percent, roundingStep = 1 } = params;

  if (unitCost.lt(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "HPP tidak valid");
  }
  if (roundingStep < 1 || !Number.isInteger(roundingStep)) {
    throw new AppFailure("validation", "Langkah pembulatan minimal 1");
  }
  if (percent.lt(DECIMAL_ZERO)) {
    throw new AppFailure("validation", "Persentase tidak boleh negatif", {
      actionHint: "Masukkan persentase 0% atau lebih besar.",
    });
  }

  const stepDec = new Decimal(roundingStep);
  let rawPrice: DecimalValue;
  let ratio: DecimalValue;

  if (method === "markup") {
    const factor = DECIMAL_ONE.plus(percent.div(DECIMAL_HUNDRED));
    rawPrice = unitCost.mul(factor);
    ratio = rawPrice.div(stepDec);
  } else {
    if (percent.gte(DECIMAL_HUNDRED)) {
      throw new AppFailure("validation", "Margin harus di bawah 100 persen", {
        actionHint:
          "Gunakan target profit margin di bawah 100% (mis. 20% hingga 60%).",
      });
    }
    const denom = DECIMAL_ONE.minus(percent.div(DECIMAL_HUNDRED));
    rawPrice = unitCost.div(denom);
    ratio = rawPrice.div(stepDec);
  }

  // Mirrors Postgres `ceil(round(v_raw / p_step, 6)) * p_step` (D-10: 1e-6 tolerance).
  const roundedRatio = ratio.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  const suggestedPrice = roundedRatio.ceil().mul(stepDec);
  const profitPerUnit = suggestedPrice.minus(unitCost);
  const actualMarginPct = suggestedPrice.gt(DECIMAL_ZERO)
    ? profitPerUnit
        .mul(DECIMAL_HUNDRED)
        .div(suggestedPrice)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    : DECIMAL_ZERO;
  const actualMarkupPct = unitCost.gt(DECIMAL_ZERO)
    ? profitPerUnit
        .mul(DECIMAL_HUNDRED)
        .div(unitCost)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    : DECIMAL_ZERO;

  return {
    method,
    percent,
    unitCost,
    rawPrice,
    roundingStep,
    suggestedPrice,
    profitPerUnit,
    actualMarginPct,
    actualMarkupPct,
  };
}

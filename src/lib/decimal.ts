import DecimalBase from "decimal.js";

/**
 * Configured high-precision Decimal constructor matching PostgreSQL NUMERIC
 * semantics with half-up rounding (`AGENTS.md` §3.2, `docs/02-CALCULATION-SPEC.md`).
 *
 * NEVER use native JS `number` for financial calculations.
 */
export const Decimal = DecimalBase.clone({
  precision: 40,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -20,
  toExpPos: 30,
});

export type DecimalValue = InstanceType<typeof Decimal>;

export const DECIMAL_ZERO = new Decimal(0);
export const DECIMAL_ONE = new Decimal(1);
export const DECIMAL_HUNDRED = new Decimal(100);

export function parseDecimal(raw: unknown, fallback: DecimalValue = DECIMAL_ZERO): DecimalValue {
  if (raw === null || raw === undefined) return fallback;
  if (raw instanceof DecimalBase) return new Decimal(raw);
  const s = String(raw).trim();
  if (!s) return fallback;
  return new Decimal(s);
}

export function parseStrictDecimal(raw: unknown, fieldName: string): DecimalValue {
  if (raw === null || raw === undefined) {
    throw new Error(`Format angka dari server tidak valid (${fieldName}).`);
  }
  const s = String(raw).trim();
  if (!s) {
    throw new Error(`Format angka dari server tidak valid (${fieldName}).`);
  }
  try {
    return new Decimal(s);
  } catch {
    throw new Error(`Format angka dari server tidak valid (${fieldName}).`);
  }
}

export function parseOptionalDecimal(raw: unknown): DecimalValue | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  return new Decimal(s);
}

export function computeDisplayUnitCost(
  price: DecimalValue,
  qtyBase: DecimalValue,
): DecimalValue {
  if (qtyBase.lte(DECIMAL_ZERO)) return DECIMAL_ZERO;
  return price.div(qtyBase).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

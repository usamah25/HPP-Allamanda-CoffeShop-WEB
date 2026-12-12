import { Decimal, DECIMAL_ZERO, type DecimalValue } from "./decimal";

export type BaseUnit = "g" | "ml" | "pcs";
export type InputUnit = "g" | "kg" | "ml" | "L" | "pcs";

export interface BaseUnitMeta {
  dbValue: BaseUnit;
  label: string;
}

export interface InputUnitMeta {
  symbol: InputUnit;
  label: string;
  baseUnit: BaseUnit;
  multiplierToBase: number;
}

export const BASE_UNITS: Record<BaseUnit, BaseUnitMeta> = {
  g: { dbValue: "g", label: "Gram" },
  ml: { dbValue: "ml", label: "Mililiter" },
  pcs: { dbValue: "pcs", label: "Buah / Pcs" },
};

export const INPUT_UNITS: InputUnitMeta[] = [
  { symbol: "g", label: "Gram (g)", baseUnit: "g", multiplierToBase: 1 },
  { symbol: "kg", label: "Kilogram (kg)", baseUnit: "g", multiplierToBase: 1000 },
  { symbol: "ml", label: "Mililiter (ml)", baseUnit: "ml", multiplierToBase: 1 },
  { symbol: "L", label: "Liter (L)", baseUnit: "ml", multiplierToBase: 1000 },
  { symbol: "pcs", label: "Buah / Pcs", baseUnit: "pcs", multiplierToBase: 1 },
];

export const INPUT_UNIT_BY_SYMBOL: Record<InputUnit, InputUnitMeta> = {
  g: INPUT_UNITS[0],
  kg: INPUT_UNITS[1],
  ml: INPUT_UNITS[2],
  L: INPUT_UNITS[3],
  pcs: INPUT_UNITS[4],
};

export function parseBaseUnit(raw: string): BaseUnit {
  if (raw === "g" || raw === "ml" || raw === "pcs") return raw;
  throw new Error(`Satuan dasar tidak dikenali: ${raw}`);
}

export function unitsForBaseUnit(baseUnit: BaseUnit): InputUnitMeta[] {
  return INPUT_UNITS.filter((u) => u.baseUnit === baseUnit);
}

export function resolveEffectiveInputUnit(
  baseUnit: BaseUnit,
  purchaseUnitInput: string | null | undefined,
): InputUnit {
  if (purchaseUnitInput) {
    const match = INPUT_UNITS.find(
      (u) => u.symbol === purchaseUnitInput && u.baseUnit === baseUnit,
    );
    if (match) return match.symbol;
  }
  return baseUnit;
}

export interface UnitConversionResult {
  quantityBase: DecimalValue;
  baseUnit: BaseUnit;
}

/**
 * Single authoritative unit converter (`kg -> g`, `L -> ml`, `g/ml/pcs`) using Decimal.
 */
export function convertToBaseUnit(
  quantity: DecimalValue,
  fromUnit: InputUnit,
): UnitConversionResult {
  if (quantity.lte(DECIMAL_ZERO)) {
    throw new Error("Jumlah harus lebih besar dari nol");
  }
  const meta = INPUT_UNIT_BY_SYMBOL[fromUnit];
  return {
    quantityBase: quantity.mul(new Decimal(meta.multiplierToBase)),
    baseUnit: meta.baseUnit,
  };
}

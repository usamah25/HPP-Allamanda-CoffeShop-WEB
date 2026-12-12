import { Decimal, DECIMAL_ZERO, type DecimalValue } from "./decimal";

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const INDONESIAN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const RUPIAH_PREFIX = /^rp\.?\s*/i;
const GROUPED_INDONESIAN = /^\d{1,3}(\.\d{3})+(,\d+)?$/;
const COMMA_DECIMAL = /^\d+,\d+$/;
const DOT_DECIMAL = /^\d+(\.\d+)?$/;

function groupThousands(digits: string): string {
  let out = "";
  const len = digits.length;
  for (let i = 0; i < len; i += 1) {
    if (i > 0 && (len - i) % 3 === 0) out += ".";
    out += digits[i];
  }
  return out;
}

function formatUnsignedDecimal(
  value: DecimalValue,
  opts: { fixedFractionDigits?: number; trimTrailingZeros?: boolean },
): string {
  const raw =
    opts.fixedFractionDigits !== undefined
      ? value.toFixed(opts.fixedFractionDigits, Decimal.ROUND_HALF_UP)
      : value.toFixed();
  const [intRaw, fracInitial = ""] = raw.split(".");
  const intPart = groupThousands(intRaw);
  let fracPart = fracInitial;

  if (opts.fixedFractionDigits !== undefined) {
    if (opts.fixedFractionDigits === 0) return intPart;
    return `${intPart},${fracPart}`;
  }

  if (opts.trimTrailingZeros && fracPart.length > 0) {
    fracPart = fracPart.replace(/0+$/, "");
  }
  return fracPart.length === 0 ? intPart : `${intPart},${fracPart}`;
}

/**
 * Formats an exact Decimal as Indonesian Rupiah (`Rp13.315`, `.` thousands, `,` decimal).
 * Uses half-up rounding only at display time.
 */
export function formatRupiah(amount: DecimalValue, decimalDigits = 0): string {
  if (decimalDigits < 0) {
    throw new RangeError("decimalDigits must be >= 0");
  }
  const rounded = amount.toDecimalPlaces(decimalDigits, Decimal.ROUND_HALF_UP);
  const isNegative = rounded.lt(DECIMAL_ZERO);
  const absValue = rounded.abs();
  const formatted = formatUnsignedDecimal(absValue, {
    fixedFractionDigits: decimalDigits,
  });
  return isNegative ? `-Rp${formatted}` : `Rp${formatted}`;
}

/**
 * Formats an exact Decimal quantity or percentage using Indonesian separators
 * without trailing decimal zeros.
 */
export function formatDecimal(
  value: DecimalValue,
  maxFractionDigits = 2,
): string {
  if (maxFractionDigits < 0) {
    throw new RangeError("maxFractionDigits must be >= 0");
  }
  const rounded = value.toDecimalPlaces(
    maxFractionDigits,
    Decimal.ROUND_HALF_UP,
  );
  const isNegative = rounded.lt(DECIMAL_ZERO);
  const absValue = rounded.abs();
  const formatted = formatUnsignedDecimal(absValue, {
    trimTrailingZeros: true,
  });
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Strict Indonesian monetary/quantity parser returning exact Decimal (never float).
 */
export function tryParseIndonesianNumber(raw: string): DecimalValue | null {
  const cleaned = raw.trim().replace(RUPIAH_PREFIX, "").replace(/\s+/g, "");
  if (!cleaned) return null;

  let negative = false;
  let body = cleaned;
  if (body.startsWith("-")) {
    negative = true;
    body = body.slice(1);
  } else if (body.startsWith("+")) {
    body = body.slice(1);
  }
  if (!body) return null;

  let normalized: string | null = null;
  if (GROUPED_INDONESIAN.test(body)) {
    normalized = body.replaceAll(".", "").replace(",", ".");
  } else if (COMMA_DECIMAL.test(body)) {
    normalized = body.replace(",", ".");
  } else if (DOT_DECIMAL.test(body)) {
    normalized = body;
  }

  if (normalized === null) return null;
  try {
    return new Decimal(negative ? `-${normalized}` : normalized);
  } catch {
    return null;
  }
}

export function tryParseWasteFraction(rawPercent: string): DecimalValue | null {
  const percent = tryParseIndonesianNumber(rawPercent);
  if (!percent) return null;
  if (percent.lt(DECIMAL_ZERO) || percent.gte(100)) return null;
  return percent.div(100);
}

export function wasteFractionToPercent(fraction: DecimalValue): DecimalValue {
  return fraction.mul(100);
}

/** Year-month value normalized to the 1st of the month (`YYYY-MM-01`). */
export interface PeriodDate {
  year: number;
  month: number; // 1..12
}

export function normalizePeriod(date: Date | PeriodDate | string): PeriodDate {
  if (typeof date === "string") {
    const match = /^(\d{4})-(\d{2})/.exec(date.trim());
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) };
    }
    const parsed = new Date(date);
    return { year: parsed.getFullYear(), month: parsed.getMonth() + 1 };
  }
  if (date instanceof Date) {
    return { year: date.getFullYear(), month: date.getMonth() + 1 };
  }
  const d = new Date(date.year, date.month - 1, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function currentPeriod(): PeriodDate {
  return normalizePeriod(new Date());
}

export function shiftPeriod(period: PeriodDate, deltaMonths: number): PeriodDate {
  const d = new Date(period.year, period.month - 1 + deltaMonths, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function formatPeriodSql(period: Date | PeriodDate | string): string {
  const p = normalizePeriod(period);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-01`;
}

export function formatPeriodKey(period: Date | PeriodDate | string): string {
  const p = normalizePeriod(period);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}`;
}

export function formatPeriodIndonesian(period: Date | PeriodDate | string): string {
  const p = normalizePeriod(period);
  return `${INDONESIAN_MONTHS[p.month - 1]} ${p.year}`;
}

export function formatPeriodShortIndonesian(
  period: Date | PeriodDate | string,
): string {
  const p = normalizePeriod(period);
  const yr = String(p.year % 100).padStart(2, "0");
  return `${INDONESIAN_MONTHS_SHORT[p.month - 1]} ${yr}`;
}

export function formatDateSql(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseSqlDateLocal(sqlDate: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(sqlDate.trim());
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return new Date(sqlDate);
}

export function formatDateIndonesian(date: Date | string): string {
  const d = typeof date === "string" ? parseSqlDateLocal(date) : date;
  return `${d.getDate()} ${INDONESIAN_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatTimestampIndonesian(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${INDONESIAN_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

export function todaySql(): string {
  return formatDateSql(new Date());
}

import {
  DECIMAL_HUNDRED,
  DECIMAL_ZERO,
  type DecimalValue,
} from "./decimal";
import { AppFailure } from "./errors";

export interface AllocationDraftItem {
  activityId: string;
  sharePct: DecimalValue;
}

export function sumAllocations(items: AllocationDraftItem[]): DecimalValue {
  return items.reduce((acc, item) => acc.plus(item.sharePct), DECIMAL_ZERO);
}

export function buildAllocationRpcItems(
  items: AllocationDraftItem[],
): Array<{ activity_id: string; share_pct: string }> {
  if (items.length === 0) {
    throw new AppFailure("validation", "Alokasi biaya wajib memiliki minimal 1 aktivitas.");
  }

  const seen = new Set<string>();
  let total = DECIMAL_ZERO;

  for (const item of items) {
    const id = item.activityId.trim();
    if (!id) {
      throw new AppFailure("validation", "Aktivitas alokasi wajib dipilih.");
    }
    if (seen.has(id)) {
      throw new AppFailure("validation", "Aktivitas tidak boleh dobel.", {
        actionHint: "Pilih aktivitas yang berbeda pada setiap baris alokasi.",
      });
    }
    seen.add(id);

    if (item.sharePct.lte(DECIMAL_ZERO)) {
      throw new AppFailure(
        "validation",
        "Persentase setiap baris alokasi harus lebih besar dari 0%.",
      );
    }
    total = total.plus(item.sharePct);
  }

  if (!total.eq(DECIMAL_HUNDRED)) {
    throw new AppFailure(
      "validation",
      `Total alokasi harus tepat 100% (saat ini ${total.toString()}%).`,
    );
  }

  return items.map((item) => ({
    activity_id: item.activityId.trim(),
    share_pct: item.sharePct.toString(),
  }));
}

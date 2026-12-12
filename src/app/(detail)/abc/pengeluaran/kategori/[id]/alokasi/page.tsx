"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_HUNDRED, DECIMAL_ZERO } from "@/lib/decimal";
import { formatDecimal, tryParseIndonesianNumber } from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { listActivities } from "@/lib/repositories/abc";
import {
  listExpenseCategories,
  saveCategoryDefaultAllocations,
} from "@/lib/repositories/expenses";
import { useToast, useWorkspace } from "@/components/providers";
import {
  AppLoadingView,
  PrimaryButton,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function CategoryDefaultAllocationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [editsById, setEditsById] = useState<
    Record<string, Record<string, string>>
  >({});
  const [saving, setSaving] = useState(false);

  const activitiesQ = useQuery({
    queryKey: ["activities", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listActivities(createClient(), wsId),
  });

  const categoriesQ = useQuery({
    queryKey: ["expense-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listExpenseCategories(createClient(), wsId, true),
  });

  const category = (categoriesQ.data ?? []).find((c) => c.id === id);

  const drafts = useMemo(() => {
    const map: Record<string, string> = {};
    if (category && activitiesQ.data) {
      for (const act of activitiesQ.data) {
        const found = category.defaultAllocations.find(
          (a) => a.activityId === act.id,
        );
        map[act.id] = found ? formatDecimal(found.sharePct, 2) : "0";
      }
    }
    return { ...map, ...(editsById[id] ?? {}) };
  }, [category, activitiesQ.data, editsById, id]);

  const totalPct = (activitiesQ.data ?? []).reduce((sum, act) => {
    const val = tryParseIndonesianNumber(drafts[act.id] ?? "0");
    return val ? sum.plus(val) : sum;
  }, DECIMAL_ZERO);

  const isValid = totalPct.eq(DECIMAL_HUNDRED) || totalPct.eq(DECIMAL_ZERO);

  async function handleSave() {
    if (!activitiesQ.data) return;
    setSaving(true);
    try {
      const items = activitiesQ.data
        .map((act) => ({
          activityId: act.id,
          sharePct: tryParseIndonesianNumber(drafts[act.id] ?? "0") ?? DECIMAL_ZERO,
        }))
        .filter((i) => i.sharePct.gt(DECIMAL_ZERO));
      await saveCategoryDefaultAllocations(createClient(), id, items);
      await queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
      showToast("Alokasi default kategori disimpan.", "success");
      router.back();
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title={`Alokasi Default: ${category?.name ?? ""}`}
        fallbackHref={AppRoutes.expenseCategories}
      />
      <main className="mx-auto max-w-2xl space-y-4 px-5 py-5">
        {activitiesQ.isLoading || categoriesQ.isLoading ? (
          <AppLoadingView />
        ) : (
          <>
            <div className="flex items-center justify-between rounded-[10px] border border-line bg-surface p-3.5">
              <span className="text-[13px] font-medium text-ink">
                Total Alokasi
              </span>
              <StatusBadge tone={totalPct.eq(DECIMAL_HUNDRED) ? "success" : "danger"}>
                {formatDecimal(totalPct, 2)}% (Wajib tepat 100%)
              </StatusBadge>
            </div>

            <div className="divide-y divide-line rounded-[10px] border border-line px-4">
              {(activitiesQ.data ?? []).map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="text-[14px] font-medium text-ink">
                      {act.name}
                    </div>
                    <div className="text-[12px] text-muted">
                      Driver: {act.driverName}
                    </div>
                  </div>
                  <div className="flex w-28 items-center gap-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={drafts[act.id] ?? "0"}
                      onChange={(e) =>
                        setEditsById((prev) => ({
                          ...prev,
                          [id]: { ...(prev[id] ?? {}), [act.id]: e.target.value },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-[6px] border border-line px-2.5 text-right text-[14px]"
                    />
                    <span className="text-[13px] text-muted">%</span>
                  </div>
                </div>
              ))}
            </div>

            <PrimaryButton
              disabled={!isValid}
              loading={saving}
              onClick={() => void handleSave()}
            >
              Simpan Alokasi Kategori
            </PrimaryButton>
          </>
        )}
      </main>
    </div>
  );
}

"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_HUNDRED, DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  tryParseIndonesianNumber,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  getResourceCost,
  listActivities,
  saveResourceAllocations,
} from "@/lib/repositories/abc";
import { useToast, useWorkspace } from "@/components/providers";
import {
  AppLoadingView,
  PrimaryButton,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function ResourceAllocationPage({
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

  const rcQ = useQuery({
    queryKey: ["resource-cost", id],
    queryFn: () => getResourceCost(createClient(), id),
  });

  const activitiesQ = useQuery({
    queryKey: ["activities", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listActivities(createClient(), wsId),
  });

  const drafts = useMemo(() => {
    const map: Record<string, string> = {};
    if (rcQ.data && activitiesQ.data) {
      for (const act of activitiesQ.data) {
        const found = rcQ.data.allocations.find((a) => a.activityId === act.id);
        map[act.id] = found ? formatDecimal(found.sharePct, 2) : "0";
      }
    }
    return { ...map, ...(editsById[id] ?? {}) };
  }, [rcQ.data, activitiesQ.data, editsById, id]);

  const totalPct = (activitiesQ.data ?? []).reduce((sum, act) => {
    const val = tryParseIndonesianNumber(drafts[act.id] ?? "0");
    return val ? sum.plus(val) : sum;
  }, DECIMAL_ZERO);

  async function handleSave() {
    if (!activitiesQ.data) return;
    setSaving(true);
    try {
      const items = activitiesQ.data
        .map((act) => ({
          activityId: act.id,
          sharePct:
            tryParseIndonesianNumber(drafts[act.id] ?? "0") ?? DECIMAL_ZERO,
        }))
        .filter((i) => i.sharePct.gt(DECIMAL_ZERO));
      await saveResourceAllocations(createClient(), id, items);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["resource-costs"] }),
        queryClient.invalidateQueries({ queryKey: ["resource-cost", id] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
      ]);
      showToast("Alokasi biaya 100% disimpan.", "success");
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
        title={`Alokasi: ${rcQ.data?.name ?? ""}`}
        fallbackHref={AppRoutes.resourceCosts}
      />
      <main className="mx-auto max-w-2xl space-y-4 px-5 py-5">
        {rcQ.isLoading || activitiesQ.isLoading ? (
          <AppLoadingView />
        ) : (
          <>
            {rcQ.data ? (
              <div className="flex items-center justify-between rounded-[10px] border border-line bg-surface p-3.5">
                <div>
                  <div className="text-[14px] font-medium text-ink">
                    {rcQ.data.name}
                  </div>
                  <div className="text-[12px] text-accent">
                    {formatRupiah(rcQ.data.amount)}
                  </div>
                </div>
                <StatusBadge
                  tone={totalPct.eq(DECIMAL_HUNDRED) ? "success" : "danger"}
                >
                  Total {formatDecimal(totalPct, 2)}%
                </StatusBadge>
              </div>
            ) : null}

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
              disabled={!totalPct.eq(DECIMAL_HUNDRED)}
              loading={saving}
              onClick={() => void handleSave()}
            >
              Simpan Alokasi (Tepat 100%)
            </PrimaryButton>
          </>
        )}
      </main>
    </div>
  );
}

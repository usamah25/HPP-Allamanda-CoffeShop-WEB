"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import { formatDecimal, tryParseIndonesianNumber } from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  listActivities,
  listActivityCapacities,
  upsertActivityCapacity,
} from "@/lib/repositories/abc";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import {
  AppLoadingView,
  PeriodSelectorBar,
  PrimaryButton,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function ActivityCapacityPage() {
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [editsByPeriod, setEditsByPeriod] = useState<
    Record<string, Record<string, string>>
  >({});
  const [saving, setSaving] = useState(false);

  const activitiesQ = useQuery({
    queryKey: ["activities", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listActivities(createClient(), wsId),
  });

  const capacitiesQ = useQuery({
    queryKey: ["activity-capacities", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listActivityCapacities(createClient(), wsId, period),
  });

  const drafts = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of capacitiesQ.data ?? []) {
      map[c.activityId] = formatDecimal(c.capacityQty, 2);
    }
    return { ...map, ...(editsByPeriod[periodKey] ?? {}) };
  }, [capacitiesQ.data, editsByPeriod, periodKey]);

  async function handleSave() {
    if (!wsId || !activitiesQ.data) return;
    setSaving(true);
    const supabase = createClient();
    try {
      const prevMap = new Map(
        (capacitiesQ.data ?? []).map((c) => [c.activityId, c]),
      );
      for (const act of activitiesQ.data) {
        const raw = drafts[act.id];
        if (!raw?.trim()) continue;
        const val = tryParseIndonesianNumber(raw);
        if (!val || val.lte(DECIMAL_ZERO)) {
          throw new Error(`Kapasitas ${act.name} harus lebih dari 0.`);
        }
        const prev = prevMap.get(act.id);
        await upsertActivityCapacity(supabase, wsId, period, {
          activityId: act.id,
          capacityQty: val,
          isEstimate: prev?.isEstimate ?? true,
          sourceNote: prev?.sourceNote ?? "Kapasitas bulanan",
        });
      }
      setEditsByPeriod((prev) => {
        const next = { ...prev };
        delete next[periodKey];
        return next;
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["activity-capacities"] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
      ]);
      showToast("Kapasitas bulanan disimpan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Kapasitas Bulanan" fallbackHref={AppRoutes.abc} />
      <main className="mx-auto max-w-3xl space-y-4 px-5 py-5">
        <PeriodSelectorBar />
        {activitiesQ.isLoading || capacitiesQ.isLoading ? (
          <AppLoadingView />
        ) : (
          <>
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
                      Satuan: {act.driverName} / bulan
                    </div>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={drafts[act.id] ?? ""}
                    onChange={(e) =>
                      setEditsByPeriod((prev) => ({
                        ...prev,
                        [periodKey]: {
                          ...(prev[periodKey] ?? {}),
                          [act.id]: e.target.value,
                        },
                      }))
                    }
                    placeholder="0"
                    className="min-h-[40px] w-32 rounded-[6px] border border-line px-2.5 text-right text-[14px]"
                  />
                </div>
              ))}
            </div>
            <PrimaryButton
              loading={saving}
              icon={<Save className="h-4 w-4" />}
              onClick={() => void handleSave()}
            >
              Simpan Kapasitas Bulanan
            </PrimaryButton>
          </>
        )}
      </main>
    </div>
  );
}

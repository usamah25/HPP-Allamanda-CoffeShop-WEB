"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, UtensilsCrossed } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import { formatDecimal, tryParseIndonesianNumber } from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  listActivities,
  listProductActivityUsages,
  upsertProductActivityUsage,
} from "@/lib/repositories/abc";
import { listProducts } from "@/lib/repositories/products";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppLoadingView,
  PrimaryButton,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function ProductActivityUsagePage() {
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [productId, setProductId] = useState("");
  const [editsByProduct, setEditsByProduct] = useState<
    Record<string, Record<string, string>>
  >({});
  const [saving, setSaving] = useState(false);

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const activitiesQ = useQuery({
    queryKey: ["activities", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listActivities(createClient(), wsId),
  });

  const activeProducts = (productsQ.data ?? []).filter((p) => p.isActive);
  const selectedId = productId || activeProducts[0]?.id || "";

  const usagesQ = useQuery({
    queryKey: ["product-usages", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => listProductActivityUsages(createClient(), selectedId),
  });

  const baseDrafts: Record<string, string> = {};
  for (const u of usagesQ.data ?? []) {
    baseDrafts[u.activityId] = formatDecimal(u.driverQtyPerBatch, 2);
  }
  const drafts: Record<string, string> = {
    ...baseDrafts,
    ...(editsByProduct[selectedId] ?? {}),
  };

  async function handleSave() {
    if (!wsId || !selectedId || !activitiesQ.data) return;
    setSaving(true);
    const supabase = createClient();
    try {
      const prevMap = new Map(
        (usagesQ.data ?? []).map((u) => [u.activityId, u]),
      );
      for (const act of activitiesQ.data) {
        const val = tryParseIndonesianNumber(drafts[act.id] ?? "0");
        if (!val || val.lt(DECIMAL_ZERO)) {
          throw new Error(`Pemakaian ${act.name} tidak valid.`);
        }
        const prev = prevMap.get(act.id);
        await upsertProductActivityUsage(supabase, wsId, {
          productId: selectedId,
          activityId: act.id,
          driverQtyPerBatch: val,
          isEstimate: prev?.isEstimate ?? true,
          sourceNote: prev?.sourceNote ?? "Pemakaian per batch",
        });
      }
      setEditsByProduct((prev) => {
        const next = { ...prev };
        delete next[selectedId];
        return next;
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["product-usages"] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
      ]);
      showToast("Pemakaian aktivitas menu disimpan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Pemakaian per Menu" fallbackHref={AppRoutes.abc} />
      <main className="mx-auto max-w-3xl space-y-4 px-5 py-5">
        <EditorialSelector
          label="Menu"
          sheetTitle="Pilih Menu"
          value={selectedId || null}
          leadingIcon={<UtensilsCrossed className="h-4 w-4" />}
          options={activeProducts.map((p) => ({
            value: p.id,
            label: p.name,
            badge: p.category ?? undefined,
          }))}
          onChange={setProductId}
        />

        {activitiesQ.isLoading || usagesQ.isLoading ? (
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
                      {act.driverName} per batch
                    </div>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={drafts[act.id] ?? "0"}
                    onChange={(e) =>
                      setEditsByProduct((prev) => ({
                        ...prev,
                        [selectedId]: {
                          ...(prev[selectedId] ?? {}),
                          [act.id]: e.target.value,
                        },
                      }))
                    }
                    className="min-h-[40px] w-28 rounded-[6px] border border-line px-2.5 text-right text-[14px]"
                  />
                </div>
              ))}
            </div>
            <PrimaryButton
              loading={saving}
              icon={<Save className="h-4 w-4" />}
              onClick={() => void handleSave()}
            >
              Simpan Pemakaian Menu
            </PrimaryButton>
          </>
        )}
      </main>
    </div>
  );
}

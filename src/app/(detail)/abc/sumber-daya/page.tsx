"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Sliders } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_HUNDRED } from "@/lib/decimal";
import { formatDecimal, formatRupiah } from "@/lib/formatters";
import { sumAllocations } from "@/lib/allocation-math";
import { AppRoutes } from "@/lib/routes";
import { listResourceCosts } from "@/lib/repositories/abc";
import { usePeriod, useWorkspace } from "@/components/providers";
import {
  AppEmptyView,
  AppLoadingView,
  PeriodSelectorBar,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function ResourceCostsPage() {
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const wsId = activeWorkspace?.id ?? "";

  const costsQ = useQuery({
    queryKey: ["resource-costs", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listResourceCosts(createClient(), wsId, period),
  });

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Rincian Pool Biaya" fallbackHref={AppRoutes.abc} />
      <main className="mx-auto max-w-3xl space-y-4 px-5 py-5">
        <PeriodSelectorBar />
        {costsQ.isLoading ? (
          <AppLoadingView />
        ) : (costsQ.data ?? []).length === 0 ? (
          <AppEmptyView
            title="Belum ada pool biaya pada periode ini"
            description="Catat pengeluaran operasional (Gas, Listrik, Sewa, Gaji, Air) di tab Biaya."
          />
        ) : (
          <div className="divide-y divide-line rounded-[10px] border border-line px-4">
            {(costsQ.data ?? []).map((rc) => {
              const totalPct = sumAllocations(
                rc.allocations.map((a) => ({
                  activityId: a.activityId,
                  sharePct: a.sharePct,
                })),
              );
              return (
                <div
                  key={rc.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-ink">
                      {rc.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-medium text-accent">
                        {formatRupiah(rc.amount)}
                      </span>
                      <StatusBadge
                        tone={totalPct.eq(DECIMAL_HUNDRED) ? "success" : "danger"}
                      >
                        Alokasi {formatDecimal(totalPct, 0)}%
                      </StatusBadge>
                      <StatusBadge>
                        {rc.sourceType === "expense_ledger"
                          ? "Sinkron Pengeluaran"
                          : "Manual"}
                      </StatusBadge>
                    </div>
                  </div>
                  <Link
                    href={AppRoutes.resourceCostAllocate(rc.id)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border border-line px-3 text-[12.5px] font-medium text-ink hover:bg-surface"
                  >
                    <Sliders className="h-3.5 w-3.5 text-accent" />
                    Alokasi
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

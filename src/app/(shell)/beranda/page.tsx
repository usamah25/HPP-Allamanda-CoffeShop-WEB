"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Coffee, Download, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatPeriodIndonesian,
  formatPeriodShortIndonesian,
  formatRupiah,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  getExpensePeriodSummary,
  getPeriodDataOrigin,
} from "@/lib/repositories/expenses";
import {
  getDataReadiness,
  listProductionVolumes,
} from "@/lib/repositories/abc";
import { listProducts } from "@/lib/repositories/products";
import { listCalculations } from "@/lib/repositories/calculation";
import { latestSnapshotsForPeriod } from "@/lib/report-aggregator";
import { usePeriod, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AccentTitle,
  AppErrorView,
  AppLoadingView,
  KeyValueLine,
  PeriodSelectorBar,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
} from "@/components/ui/primitives";

export default function BerandaPage() {
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const wsId = activeWorkspace?.id ?? "";

  const summaryQ = useQuery({
    queryKey: ["expense-summary", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getExpensePeriodSummary(createClient(), wsId, period),
  });

  const originQ = useQuery({
    queryKey: ["period-origin", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getPeriodDataOrigin(createClient(), wsId, period),
  });

  const volumesQ = useQuery({
    queryKey: ["production-volumes", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listProductionVolumes(createClient(), wsId, period),
  });

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const calcsQ = useQuery({
    queryKey: ["calculations-period", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listCalculations(createClient(), wsId, { period }),
  });

  const readinessQ = useQuery({
    queryKey: ["data-readiness", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getDataReadiness(createClient(), wsId, period),
  });

  const activeProducts = useMemo(
    () => (productsQ.data ?? []).filter((p) => p.isActive),
    [productsQ.data],
  );

  const totalUnits = useMemo(
    () =>
      (volumesQ.data ?? []).reduce(
        (acc, v) => acc.plus(v.unitsProduced),
        DECIMAL_ZERO,
      ),
    [volumesQ.data],
  );

  const menuSnapshots = useMemo(
    () => latestSnapshotsForPeriod(calcsQ.data ?? [], period),
    [calcsQ.data, period],
  );

  const summary = summaryQ.data;
  const origin = originQ.data;
  const canCalculate =
    (readinessQ.data?.ready ?? false) || activeProducts.length > 0;

  return (
    <div className="space-y-4">
      <div>
        <AccentTitle prefix="Ringkasan " accentWord="Usaha" />
        <p className="mt-1 text-[12.5px] text-muted">
          Pantau pengeluaran bulanan, jumlah produksi, serta HPP dan margin
          menu.
        </p>
      </div>

      <PeriodSelectorBar />

      {summaryQ.isLoading ? (
        <AppLoadingView message="Memuat ringkasan bulan ini..." />
      ) : summaryQ.isError ? (
        <AppErrorView
          message={mapAppError(summaryQ.error).message}
          actionHint={mapAppError(summaryQ.error).actionHint}
          onRetry={() => void summaryQ.refetch()}
        />
      ) : summary ? (
        <>
          <BracketCard>
            <div className="flex items-center justify-between gap-2">
              <SectionMicroLabel>
                PENGELUARAN {formatPeriodShortIndonesian(period)}
              </SectionMicroLabel>
              {summary.previousPeriodTotal.gt(DECIMAL_ZERO) &&
              summary.deltaPercentVsPrevious &&
              summary.totalAll.gt(DECIMAL_ZERO) ? (
                <StatusBadge
                  tone={
                    summary.deltaVsPrevious.gt(DECIMAL_ZERO)
                      ? "warning"
                      : "success"
                  }
                >
                  {summary.deltaVsPrevious.gte(DECIMAL_ZERO) ? "+" : ""}
                  {formatDecimal(summary.deltaPercentVsPrevious, 1)}% MoM
                </StatusBadge>
              ) : null}
            </div>

            <div
              data-testid="dashboard-total-expense"
              className="mt-1.5 text-[34px] font-light leading-[1.08] tracking-[-1px] text-accent"
            >
              {formatRupiah(summary.totalAll)}
            </div>

            <p className="mt-1 text-[12px] text-muted">
              {summary.transactionCount === 0
                ? "Belum ada pengeluaran dicatat pada bulan ini."
                : `${summary.transactionCount} transaksi · Operasional HPP ${formatRupiah(summary.abcEligibleTotal)}`}
            </p>

            <hr className="my-3 border-line" />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-muted">Produksi Bulanan</div>
                <div className="mt-0.5 text-[14.5px] font-medium text-ink">
                  {totalUnits.gt(DECIMAL_ZERO)
                    ? `${formatDecimal(totalUnits, 0)} unit`
                    : "Belum diisi"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted">Menu Aktif</div>
                <div className="mt-0.5 text-[14.5px] font-medium text-ink">
                  {activeProducts.length} menu
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <PrimaryButton
                data-testid="dashboard-add-expense"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => router.push(AppRoutes.expenseCreate)}
              >
                Catat Pengeluaran
              </PrimaryButton>
              <SecondaryButton
                data-testid="dashboard-calculate-hpp"
                disabled={!canCalculate}
                onClick={() => router.push(AppRoutes.hppCalculation())}
              >
                Hitung HPP &amp; Harga Jual
              </SecondaryButton>
            </div>
          </BracketCard>

          {summary.transactionCount === 0 ? (
            <div className="rounded-[10px] border border-line bg-surface p-3.5 text-[12px] text-muted">
              Belum ada pengeluaran untuk {formatPeriodIndonesian(period)}.
              Catat pengeluaran aktual bulan ini melalui tombol Catat
              Pengeluaran di atas.
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href={`${AppRoutes.abc}?tab=produksi`}
              className="rounded-[10px] border border-line bg-surface p-3 transition-colors hover:border-ink/30"
            >
              <Coffee className="h-[19px] w-[19px] text-accent" strokeWidth={1.7} />
              <div className="mt-1.5 truncate text-[13.5px] font-medium text-ink">
                Produksi Bulanan
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted">
                Atur jumlah gelas/porsi
              </div>
            </Link>

            <Link
              href={AppRoutes.laporan}
              className="rounded-[10px] border border-line bg-surface p-3 transition-colors hover:border-ink/30"
            >
              <Download
                className="h-[19px] w-[19px] text-accent"
                strokeWidth={1.7}
              />
              <div className="mt-1.5 truncate text-[13.5px] font-medium text-ink">
                Laporan &amp; Unduh
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted">
                PDF &amp; Excel bulanan
              </div>
            </Link>
          </div>

          <section className="pt-2">
            <div className="mb-1.5 flex items-center justify-between">
              <SectionMicroLabel>
                HPP &amp; MARGIN MENU ({menuSnapshots.length})
              </SectionMicroLabel>
              {menuSnapshots.length > 0 ? (
                <Link
                  href={AppRoutes.laporan}
                  className="text-[12px] font-medium text-accent hover:underline"
                >
                  Semua →
                </Link>
              ) : null}
            </div>

            {menuSnapshots.length === 0 ? (
              <div className="rounded-[10px] border border-line bg-surface p-3.5 text-[12px] text-muted">
                Belum ada riwayat HPP tersimpan untuk{" "}
                {formatPeriodIndonesian(period)}. Tekan &ldquo;Hitung HPP &amp;
                Harga Jual&rdquo; untuk menghitung menu.
              </div>
            ) : (
              <div>
                {menuSnapshots.map((rec, idx) => (
                  <KeyValueLine
                    key={rec.id}
                    label={rec.productName}
                    subtitle={`HPP ${formatRupiah(rec.unitCost)} · Margin ${formatDecimal(rec.actualMarginPct, 1)}%`}
                    value={formatRupiah(rec.suggestedPrice)}
                    trailingDetail={`Laba ${formatRupiah(rec.profitPerUnit)}`}
                    showDivider={idx < menuSnapshots.length - 1}
                    onClick={() =>
                      router.push(AppRoutes.calculationDetail(rec.id))
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {origin?.subtleNote ? (
            <p className="pt-2 text-[11.5px] text-muted">{origin.subtleNote}</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FileSpreadsheet, FileText, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Decimal, DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatPeriodIndonesian,
  formatPeriodShortIndonesian,
  formatRupiah,
  formatTimestampIndonesian,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  getExpensePeriodSummary,
  getFullCostReconciliation,
  getPeriodDataOrigin,
  listExpenses,
} from "@/lib/repositories/expenses";
import {
  getDataReadiness,
  getPeriodReconciliation,
} from "@/lib/repositories/abc";
import { listCalculations } from "@/lib/repositories/calculation";
import {
  buildCostComposition,
  buildMonthlyHppTrends,
  computeSharePct,
  latestSnapshotsForPeriod,
} from "@/lib/report-aggregator";
import { buildPeriodReportPdfBlob } from "@/lib/exports/pdf-report";
import { buildPeriodReportExcelBlob } from "@/lib/exports/excel-report";
import {
  buildPeriodReportFilename,
  triggerBlobDownload,
} from "@/lib/exports/filename";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  KeyValueLine,
  PeriodSelectorBar,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
} from "@/components/ui/primitives";

type ReportTab = "expenses" | "history" | "analysis";

function formatAxisRp(val: number): string {
  if (val >= 1000) return `${Math.round(val / 1000)}rb`;
  return String(val);
}

export default function LaporanPage() {
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const { showToast } = useToast();
  const wsId = activeWorkspace?.id ?? "";

  const [tab, setTab] = useState<ReportTab>("expenses");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [selectedTrendKey, setSelectedTrendKey] = useState<string>("");

  const summaryQ = useQuery({
    queryKey: ["expense-summary", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getExpensePeriodSummary(createClient(), wsId, period),
  });

  const expensesQ = useQuery({
    queryKey: ["expenses", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listExpenses(createClient(), wsId, period),
  });

  const originQ = useQuery({
    queryKey: ["period-origin", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getPeriodDataOrigin(createClient(), wsId, period),
  });

  const calcsPeriodQ = useQuery({
    queryKey: ["calculations-period", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listCalculations(createClient(), wsId, { period }),
  });

  const calcsAllQ = useQuery({
    queryKey: ["calculations-all", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listCalculations(createClient(), wsId, { limit: 400 }),
  });

  const readinessQ = useQuery({
    queryKey: ["data-readiness", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getDataReadiness(createClient(), wsId, period),
  });

  const reconQ = useQuery({
    queryKey: ["reconciliation", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getPeriodReconciliation(createClient(), wsId, period),
  });

  const fullReconQ = useQuery({
    queryKey: ["full-reconciliation", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getFullCostReconciliation(createClient(), wsId, period),
  });

  const latestSnapshots = useMemo(
    () => latestSnapshotsForPeriod(calcsPeriodQ.data ?? [], period),
    [calcsPeriodQ.data, period],
  );

  const composition = useMemo(
    () => buildCostComposition(calcsPeriodQ.data ?? [], period),
    [calcsPeriodQ.data, period],
  );

  const hppTrends = useMemo(
    () => buildMonthlyHppTrends(calcsAllQ.data ?? []),
    [calcsAllQ.data],
  );

  const activeTrendSeries =
    hppTrends.find((s) => s.productGroupKey === selectedTrendKey) ??
    hppTrends[0] ??
    null;

  const compositionChartData = useMemo(
    () =>
      composition.map((item) => ({
        name:
          item.productName.length > 13
            ? `${item.productName.slice(0, 12)}…`
            : item.productName,
        fullName: item.productName,
        bahan: Number(item.materialCost.toFixed(0)),
        tenagaKerja: Number(item.laborCost.toFixed(0)),
        overhead: Number(item.overheadCost.toFixed(0)),
      })),
    [composition],
  );

  const trendChartData = useMemo(
    () =>
      (activeTrendSeries?.points ?? []).map((p) => ({
        period: formatPeriodShortIndonesian(p.period),
        hpp: Number(p.unitCost.toFixed(0)),
        hargaJual: Number(p.suggestedPrice.toFixed(0)),
      })),
    [activeTrendSeries],
  );

  const dataStatusLabel =
    readinessQ.data && readinessQ.data.estimateInputs > 0
      ? `${readinessQ.data.estimateInputs}/${readinessQ.data.totalInputs} estimasi`
      : "Data Aktual";

  async function handleExportPdf() {
    if (!activeWorkspace) return;
    setExportingPdf(true);
    try {
      const blob = await buildPeriodReportPdfBlob({
        workspaceName: activeWorkspace.name,
        period,
        snapshots: latestSnapshots,
        reconciliation: reconQ.data,
        expenseSummary: summaryQ.data,
        expenses: expensesQ.data ?? [],
        dataStatusLabel,
      });
      triggerBlobDownload(
        blob,
        buildPeriodReportFilename(activeWorkspace.name, period, "pdf"),
      );
      showToast("Laporan PDF berhasil diunduh.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportExcel() {
    if (!activeWorkspace) return;
    setExportingExcel(true);
    try {
      const blob = await buildPeriodReportExcelBlob({
        workspaceName: activeWorkspace.name,
        period,
        snapshots: latestSnapshots,
        reconciliation: reconQ.data,
        expenseSummary: summaryQ.data,
        expenses: expensesQ.data ?? [],
        fullReconciliation: fullReconQ.data,
        dataStatusLabel,
      });
      triggerBlobDownload(
        blob,
        buildPeriodReportFilename(activeWorkspace.name, period, "xlsx"),
      );
      showToast("Laporan Excel (.xlsx) berhasil diunduh.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setExportingExcel(false);
    }
  }

  const exportCard = (
    <div className="rounded-[10px] border border-line bg-surface/60 p-4">
      <SectionMicroLabel>EKSPOR LAPORAN PERIODE</SectionMicroLabel>
      <p className="mt-1 text-[12.5px] text-muted">
        Unduh ringkasan pengeluaran operasional &amp; HPP menu{" "}
        {formatPeriodIndonesian(period)} dalam format PDF atau Excel (.xlsx).
      </p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <PrimaryButton
          data-testid="export-pdf-button"
          loading={exportingPdf}
          icon={<FileText className="h-4 w-4" />}
          onClick={() => void handleExportPdf()}
        >
          Ekspor PDF
        </PrimaryButton>
        <SecondaryButton
          data-testid="export-excel-button"
          loading={exportingExcel}
          icon={<FileSpreadsheet className="h-4 w-4" />}
          onClick={() => void handleExportExcel()}
        >
          Ekspor Excel
        </SecondaryButton>
      </div>
    </div>
  );

  const summary = summaryQ.data;
  const otherExpenseTotal = summary
    ? summary.periodExpenseTotal.plus(summary.unexpectedExpenseTotal)
    : DECIMAL_ZERO;

  return (
    <div className="space-y-4">
      <div>
        {tab === "expenses" ? (
          <AccentTitle prefix="Laporan " accentWord="Pengeluaran" />
        ) : tab === "history" ? (
          <AccentTitle prefix="Riwayat " accentWord="HPP" />
        ) : (
          <AccentTitle prefix="Laporan " accentWord="Analisis" />
        )}
        <p className="mt-1 text-[12.5px] text-muted">
          {tab === "analysis"
            ? "Komposisi biaya per menu, tren HPP bulanan, serta ekspor PDF dan Excel."
            : "Ringkasan biaya bulanan, perbandingan antarbulan, HPP menu, serta unduh PDF dan Excel."}
        </p>
      </div>

      {/* 3-segment switcher matching 12 & 14 png */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["expenses", "Pengeluaran"],
            ["history", "Riwayat HPP"],
            ["analysis", "Analisis"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-testid={`laporan-tab-${key}`}
            onClick={() => setTab(key)}
            className={`min-h-[42px] rounded-[6px] border px-2 text-[13px] font-medium transition-colors ${
              tab === key
                ? "border-ink bg-ink text-background"
                : "border-line bg-background text-ink hover:bg-surface"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <PeriodSelectorBar />

      {tab === "expenses" ? (
        <div className="space-y-4">
          {originQ.data?.subtleNote ? (
            <div className="rounded-[8px] border border-line bg-surface px-3.5 py-2.5 text-[12px] text-muted">
              Catatan: {originQ.data.subtleNote}
            </div>
          ) : null}

          {summaryQ.isLoading ? (
            <AppLoadingView message="Memuat laporan pengeluaran..." />
          ) : summaryQ.isError ? (
            <AppErrorView message={mapAppError(summaryQ.error).message} />
          ) : summary ? (
            <>
              <BracketCard>
                <div className="flex items-center justify-between gap-2">
                  <SectionMicroLabel>
                    TOTAL PENGELUARAN {formatPeriodIndonesian(period)}
                  </SectionMicroLabel>
                  {summary.previousPeriodTotal.gt(DECIMAL_ZERO) &&
                  summary.deltaPercentVsPrevious ? (
                    <StatusBadge
                      tone={
                        summary.deltaVsPrevious.gt(DECIMAL_ZERO)
                          ? "warning"
                          : "success"
                      }
                    >
                      {summary.deltaVsPrevious.gte(DECIMAL_ZERO) ? "+" : ""}
                      {formatDecimal(summary.deltaPercentVsPrevious, 1)}%
                    </StatusBadge>
                  ) : null}
                </div>

                <div className="mt-1.5 text-[34px] font-light tracking-[-1px] text-accent">
                  {formatRupiah(summary.totalAll)}
                </div>
                <p className="mt-1 text-[12px] text-muted">
                  {summary.transactionCount} transaksi · Kas keluar{" "}
                  {formatRupiah(summary.totalCash)}
                </p>
                {summary.previousPeriodTotal.gt(DECIMAL_ZERO) ? (
                  <p className="mt-0.5 text-[12px] text-muted">
                    Dibanding {formatPeriodShortIndonesian(summary.previousPeriod)}{" "}
                    ({formatRupiah(summary.previousPeriodTotal)}):{" "}
                    {summary.deltaVsPrevious.gte(DECIMAL_ZERO) ? "+" : ""}
                    {formatRupiah(summary.deltaVsPrevious)}
                  </p>
                ) : null}

                <hr className="my-3 border-line" />

                <KeyValueLine
                  label="Belanja bahan baku & kemasan"
                  value={formatRupiah(summary.directMaterialTotal)}
                  trailingDetail={`${formatDecimal(computeSharePct(summary.directMaterialTotal, summary.totalAll), 1)}%`}
                />
                <KeyValueLine
                  label="Gaji & tenaga kerja (masuk HPP)"
                  value={formatRupiah(summary.abcLaborTotal)}
                  valueAccent
                  trailingDetail={`${formatDecimal(computeSharePct(summary.abcLaborTotal, summary.totalAll), 1)}%`}
                />
                <KeyValueLine
                  label="Operasional produksi (masuk HPP)"
                  value={formatRupiah(summary.abcOverheadTotal)}
                  valueAccent
                  trailingDetail={`${formatDecimal(computeSharePct(summary.abcOverheadTotal, summary.totalAll), 1)}%`}
                />
                <KeyValueLine
                  label="Biaya usaha lainnya & tak terduga"
                  value={formatRupiah(otherExpenseTotal)}
                  trailingDetail={`${formatDecimal(computeSharePct(otherExpenseTotal, summary.totalAll), 1)}%`}
                  showDivider={false}
                />
              </BracketCard>

              {summary.byCategory.length > 0 ? (
                <section>
                  <SectionMicroLabel>RINCIAN PER KATEGORI</SectionMicroLabel>
                  <div className="mt-1.5 divide-y divide-line rounded-[10px] border border-line px-4">
                    {summary.byCategory.map((cat) => (
                      <KeyValueLine
                        key={cat.categoryId}
                        label={cat.categoryName}
                        subtitle={`${cat.transactionCount} transaksi`}
                        value={formatRupiah(cat.totalAmount)}
                        trailingDetail={`${formatDecimal(computeSharePct(cat.totalAmount, summary.totalAll), 1)}%`}
                        showDivider={false}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {exportCard}
            </>
          ) : null}
        </div>
      ) : tab === "history" ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[8px] border border-line bg-surface px-3.5 py-3 text-[12px] text-muted">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>
              Riwayat HPP bersifat permanen dan terkunci. Perubahan harga bahan
              atau biaya operasional di masa depan tidak mengubah angka snapshot
              yang sudah disimpan.
            </span>
          </div>

          {calcsPeriodQ.isLoading ? (
            <AppLoadingView message="Memuat riwayat HPP..." />
          ) : (calcsPeriodQ.data ?? []).length === 0 ? (
            <AppEmptyView
              title={`Belum ada riwayat HPP pada ${formatPeriodIndonesian(period)}`}
              description="Buka Hitung HPP & Harga Jual lalu klik Simpan ke Riwayat HPP."
            />
          ) : (
            <div className="divide-y divide-line rounded-[10px] border border-line px-4">
              {(calcsPeriodQ.data ?? []).map((rec) => (
                <Link
                  key={rec.id}
                  href={AppRoutes.calculationDetail(rec.id)}
                  className="flex items-center justify-between gap-3 py-3.5 transition-colors hover:bg-surface/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-muted" />
                      <span className="truncate text-[14.5px] font-medium text-ink">
                        {rec.productName}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[12px] text-muted">
                      {formatTimestampIndonesian(rec.calculatedAt)} · HPP{" "}
                      {formatRupiah(rec.unitCost)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[14px] font-medium text-accent">
                      {formatRupiah(rec.suggestedPrice)}
                    </div>
                    <div className="text-[11.5px] text-muted">
                      Margin {formatDecimal(rec.actualMarginPct, 1)}%
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Analisis Tab matching 14-laporan-analisis-ekspor.png */
        <div className="space-y-4">
          {readinessQ.data && readinessQ.data.estimateInputs > 0 ? (
            <div className="rounded-[8px] border border-warning-border bg-warning-surface px-4 py-3 text-[12.5px] text-warning-text">
              Status data periode ini: {readinessQ.data.estimateInputs} dari{" "}
              {readinessQ.data.totalInputs} masukan masih berstatus estimasi.
            </div>
          ) : null}

          {exportCard}

          <section className="space-y-2">
            <SectionMicroLabel>KOMPOSISI BIAYA PER MENU</SectionMicroLabel>
            <p className="text-[12px] text-muted">
              Proporsi Bahan Baku, Tenaga Kerja, dan Overhead dari snapshot
              terakhir setiap menu pada {formatPeriodIndonesian(period)}.
            </p>
            <div className="flex flex-wrap items-center gap-4 text-[12px] text-ink">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-ink" />
                Bahan baku
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-accent" />
                Tenaga kerja
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-nav-inactive" />
                Overhead
              </span>
            </div>

            {compositionChartData.length === 0 ? (
              <AppEmptyView title="Belum ada data snapshot pada bulan ini" />
            ) : (
              <div className="h-72 w-full rounded-[10px] border border-line bg-background p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={compositionChartData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EBEBEB" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#555555" }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={45}
                    />
                    <YAxis
                      tickFormatter={formatAxisRp}
                      tick={{ fontSize: 11, fill: "#777777" }}
                      width={44}
                    />
                    <Tooltip
                      formatter={(val, name) => [
                        formatRupiah(new Decimal(String(val ?? 0))),
                        name === "bahan"
                          ? "Bahan baku"
                          : name === "tenagaKerja"
                            ? "Tenaga kerja"
                            : "Overhead",
                      ]}
                      labelFormatter={(_label, payload) =>
                        (payload?.[0]?.payload as { fullName?: string } | undefined)
                          ?.fullName ?? ""
                      }
                    />
                    <Bar dataKey="bahan" stackId="hpp" fill="#111111" maxBarSize={26} />
                    <Bar dataKey="tenagaKerja" stackId="hpp" fill="#F26A1B" maxBarSize={26} />
                    <Bar
                      dataKey="overhead"
                      stackId="hpp"
                      fill="#9A9A9A"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={26}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {hppTrends.length > 0 ? (
            <section className="space-y-2.5 pt-2">
              <SectionMicroLabel>TREN HPP BULANAN</SectionMicroLabel>
              <div className="flex flex-wrap gap-1.5">
                {hppTrends.map((s) => (
                  <button
                    key={s.productGroupKey}
                    type="button"
                    onClick={() => setSelectedTrendKey(s.productGroupKey)}
                    className={`min-h-[34px] rounded-[6px] border px-3 text-[12px] font-medium transition-colors ${
                      activeTrendSeries?.productGroupKey === s.productGroupKey
                        ? "border-ink bg-ink text-background"
                        : "border-line bg-surface text-ink hover:border-ink/40"
                    }`}
                  >
                    {s.productName}
                  </button>
                ))}
              </div>

              {activeTrendSeries && trendChartData.length > 0 ? (
                <div className="rounded-[10px] border border-line bg-background p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[14px] font-medium text-ink">
                      {activeTrendSeries.productName}
                    </span>
                    {activeTrendSeries.latestDelta ? (
                      <StatusBadge
                        tone={
                          activeTrendSeries.latestDelta.deltaRupiah.gt(DECIMAL_ZERO)
                            ? "warning"
                            : "success"
                        }
                      >
                        {activeTrendSeries.latestDelta.deltaRupiah.gte(DECIMAL_ZERO)
                          ? "+"
                          : ""}
                        {formatRupiah(activeTrendSeries.latestDelta.deltaRupiah)}
                        {activeTrendSeries.latestDelta.deltaPct
                          ? ` (${formatDecimal(activeTrendSeries.latestDelta.deltaPct, 1)}%)`
                          : ""}
                      </StatusBadge>
                    ) : null}
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={trendChartData}
                        margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EBEBEB" />
                        <XAxis
                          dataKey="period"
                          tick={{ fontSize: 11, fill: "#555555" }}
                        />
                        <YAxis
                          tickFormatter={formatAxisRp}
                          tick={{ fontSize: 11, fill: "#777777" }}
                          width={48}
                        />
                        <Tooltip
                          formatter={(val, name) => [
                            formatRupiah(new Decimal(String(val ?? 0))),
                            name === "hpp" ? "HPP / Unit" : "Harga Jual",
                          ]}
                        />
                        <Line
                          type="monotone"
                          dataKey="hpp"
                          stroke="#F26A1B"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: "#F26A1B" }}
                        />
                        <Line
                          type="monotone"
                          dataKey="hargaJual"
                          stroke="#111111"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          dot={{ r: 3, fill: "#111111" }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {reconQ.data ? (
            <section className="space-y-2 pt-2">
              <SectionMicroLabel>RINGKASAN PENYERAPAN BIAYA</SectionMicroLabel>
              <div className="rounded-[10px] border border-line px-4">
                <KeyValueLine
                  label="Total biaya operasional HPP"
                  value={formatRupiah(reconQ.data.resourceTotal)}
                />
                <KeyValueLine
                  label="Terserap oleh produksi menu"
                  value={formatRupiah(reconQ.data.absorbedTotal)}
                  valueAccent
                />
                <KeyValueLine
                  label="Kapasitas belum terpakai"
                  value={formatRupiah(reconQ.data.unusedTotal)}
                  trailingDetail={`${formatDecimal(reconQ.data.unusedPercentOfPool, 1)}%`}
                  showDivider={false}
                />
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

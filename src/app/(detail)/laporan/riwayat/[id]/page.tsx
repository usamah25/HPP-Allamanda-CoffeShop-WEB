"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatPeriodIndonesian,
  formatRupiah,
  formatTimestampIndonesian,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { getCalculation } from "@/lib/repositories/calculation";
import { CAPACITY_MODE_LABEL } from "@/lib/repositories/workspace";
import { PRICING_METHOD_META } from "@/lib/pricing-math";
import { buildSnapshotPdfBlob } from "@/lib/exports/pdf-report";
import { buildSnapshotExcelBlob } from "@/lib/exports/excel-report";
import {
  buildSnapshotFilename,
  triggerBlobDownload,
} from "@/lib/exports/filename";
import { useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  KeyValueLine,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function CalculationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);

  const calcQ = useQuery({
    queryKey: ["calculation", id],
    queryFn: () => getCalculation(createClient(), id),
  });

  const rec = calcQ.data;

  async function handleExport(kind: "pdf" | "xlsx") {
    if (!rec || !activeWorkspace) return;
    setExporting(true);
    try {
      const blob =
        kind === "pdf"
          ? await buildSnapshotPdfBlob({
              workspaceName: activeWorkspace.name,
              record: rec,
            })
          : await buildSnapshotExcelBlob({
              workspaceName: activeWorkspace.name,
              record: rec,
            });
      triggerBlobDownload(
        blob,
        buildSnapshotFilename(rec.productName, rec.period, kind),
      );
      showToast(
        kind === "pdf"
          ? "Snapshot PDF berhasil diunduh."
          : "Snapshot Excel berhasil diunduh.",
        "success",
      );
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Detail Riwayat HPP" fallbackHref={AppRoutes.laporan} />

      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5 pb-12">
        {calcQ.isLoading ? (
          <AppLoadingView message="Memuat snapshot perhitungan..." />
        ) : calcQ.isError ? (
          <AppErrorView message={mapAppError(calcQ.error).message} />
        ) : !rec ? (
          <AppEmptyView
            title="Riwayat perhitungan tidak ditemukan"
            action={
              <SecondaryButton onClick={() => router.push(AppRoutes.laporan)}>
                Kembali ke Laporan
              </SecondaryButton>
            }
          />
        ) : (
          <>
            <BracketCard>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone="ink">
                  <Lock className="mr-1 h-3 w-3" />
                  Terkunci (Permanen)
                </StatusBadge>
                <StatusBadge>{formatPeriodIndonesian(rec.period)}</StatusBadge>
                <StatusBadge>{CAPACITY_MODE_LABEL[rec.capacityMode]}</StatusBadge>
                <StatusBadge>Versi rumus {rec.formulaVersion}</StatusBadge>
              </div>

              <h1 className="mt-2.5 text-[22px] font-medium text-ink">
                {rec.productName}
              </h1>
              <p className="text-[12px] text-muted">
                Disimpan {formatTimestampIndonesian(rec.calculatedAt)}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-3">
                <div>
                  <SectionMicroLabel>HPP PER UNIT</SectionMicroLabel>
                  <div className="mt-0.5 text-[26px] font-light text-ink">
                    {formatRupiah(rec.unitCost)}
                  </div>
                </div>
                <div>
                  <SectionMicroLabel>HARGA JUAL</SectionMicroLabel>
                  <div className="mt-0.5 text-[26px] font-light text-accent">
                    {formatRupiah(rec.suggestedPrice)}
                  </div>
                  <div className="text-[12px] text-muted">
                    Laba {formatRupiah(rec.profitPerUnit)} · Margin{" "}
                    {formatDecimal(rec.actualMarginPct, 1)}%
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <PrimaryButton
                  loading={exporting}
                  icon={<FileText className="h-4 w-4" />}
                  onClick={() => void handleExport("pdf")}
                >
                  Unduh PDF
                </PrimaryButton>
                <SecondaryButton
                  loading={exporting}
                  icon={<FileSpreadsheet className="h-4 w-4" />}
                  onClick={() => void handleExport("xlsx")}
                >
                  Unduh Excel
                </SecondaryButton>
              </div>
            </BracketCard>

            <section>
              <SectionMicroLabel>RINGKASAN KOMPONEN</SectionMicroLabel>
              <div className="mt-1 rounded-[10px] border border-line px-4">
                <KeyValueLine
                  label="Bahan baku"
                  value={formatRupiah(rec.materialCost)}
                />
                <KeyValueLine
                  label="Tenaga kerja"
                  value={formatRupiah(rec.laborCost)}
                />
                <KeyValueLine
                  label="Overhead"
                  value={formatRupiah(rec.overheadCost)}
                />
                <KeyValueLine
                  label="Metode harga"
                  value={`${PRICING_METHOD_META[rec.pricingMethod].label} ${formatDecimal(rec.pricingPercent, 1)}%`}
                  showDivider={false}
                />
              </div>
            </section>

            {rec.ingredients.length > 0 ? (
              <section>
                <SectionMicroLabel>RINCIAN BAHAN BAKU (FROZEN)</SectionMicroLabel>
                <div className="mt-1 rounded-[10px] border border-line px-4">
                  {rec.ingredients.map((i, idx) => (
                    <KeyValueLine
                      key={`${i.ingredient}-${idx}`}
                      label={i.ingredient}
                      subtitle={`${formatDecimal(i.qtyBase, 2)} ${i.unit}${
                        i.wastePct.gt(DECIMAL_ZERO)
                          ? ` · susut ${formatDecimal(wasteFractionToPercent(i.wastePct), 1)}%`
                          : ""
                      } · ${formatRupiah(i.unitCost, 2)}/${i.unit}`}
                      value={formatRupiah(i.cost)}
                      showDivider={idx < rec.ingredients.length - 1}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {rec.activities.length > 0 ? (
              <section>
                <SectionMicroLabel>
                  RINCIAN TENAGA KERJA &amp; OPERASIONAL (FROZEN)
                </SectionMicroLabel>
                <div className="mt-1 rounded-[10px] border border-line px-4">
                  {rec.activities.map((a, idx) => (
                    <KeyValueLine
                      key={`${a.activity}-${idx}`}
                      label={a.activity}
                      subtitle={`${formatRupiah(a.rate, 2)}/${a.driver} × ${formatDecimal(a.usagePerBatch, 2)} ${a.driver}`}
                      value={formatRupiah(a.cost)}
                      showDivider={idx < rec.activities.length - 1}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

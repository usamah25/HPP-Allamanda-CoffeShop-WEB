"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Tag, UtensilsCrossed } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { CAPACITY_MODE_LABEL } from "@/lib/repositories/workspace";
import { listProducts } from "@/lib/repositories/products";
import { calculateHpp } from "@/lib/repositories/calculation";
import { getDataReadiness } from "@/lib/repositories/abc";
import { computeSharePct } from "@/lib/report-aggregator";
import { usePeriod, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  KeyValueLine,
  PeriodSelectorBar,
  PrimaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

function HitungHppContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get("productId");
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const wsId = activeWorkspace?.id ?? "";

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const activeProducts = useMemo(
    () => (productsQ.data ?? []).filter((p) => p.isActive),
    [productsQ.data],
  );

  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProductId ?? "",
  );

  const effectiveProductId = selectedProductId || activeProducts[0]?.id || "";
  const selectedProduct = activeProducts.find(
    (p) => p.id === effectiveProductId,
  );

  const hppQ = useQuery({
    queryKey: ["hpp-calculate", effectiveProductId, periodKey],
    enabled: Boolean(effectiveProductId),
    queryFn: () => calculateHpp(createClient(), effectiveProductId, period),
  });

  const readinessQ = useQuery({
    queryKey: ["data-readiness", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getDataReadiness(createClient(), wsId, period),
  });

  const result = hppQ.data;
  const readiness = readinessQ.data;
  const yieldLabel = selectedProduct?.yieldLabel ?? "unit";

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Hitung HPP" fallbackHref={AppRoutes.beranda} />

      <main className="mx-auto max-w-4xl space-y-4 px-5 py-5 pb-12">
        <div>
          <AccentTitle prefix="Hasil " accentWord="HPP" />
          <p className="mt-1 text-[12.5px] text-muted">
            Pilih menu dan bulan untuk melihat rincian biaya bahan, tenaga
            kerja, dan operasional per produk.
          </p>
        </div>

        <PeriodSelectorBar />

        <EditorialSelector
          label="Menu"
          sheetTitle="Pilih Menu"
          placeholder="Pilih menu..."
          value={effectiveProductId || null}
          leadingIcon={<UtensilsCrossed className="h-4 w-4" />}
          options={activeProducts.map((p) => ({
            value: p.id,
            label: p.name,
            badge: p.category ?? undefined,
          }))}
          onChange={(id) => setSelectedProductId(id)}
          testId="hpp-product-selector"
        />

        {selectedProduct ? (
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone="ink">
              {CAPACITY_MODE_LABEL[result?.capacityMode ?? activeWorkspace?.capacityMode ?? "capacity"]}
            </StatusBadge>
            <StatusBadge>
              Hasil per batch: {formatDecimal(selectedProduct.yieldQty)}{" "}
              {yieldLabel}
            </StatusBadge>
          </div>
        ) : null}

        {productsQ.isLoading || hppQ.isLoading ? (
          <AppLoadingView message="Menghitung HPP dari server..." />
        ) : activeProducts.length === 0 ? (
          <AppEmptyView
            title="Belum ada menu aktif"
            description="Tambahkan menu beserta resep di tab Resep terlebih dahulu."
          />
        ) : hppQ.isError ? (
          <AppErrorView
            message={mapAppError(hppQ.error).message}
            actionHint={mapAppError(hppQ.error).actionHint}
            onRetry={() => void hppQ.refetch()}
          />
        ) : result ? (
          <>
            <BracketCard>
              <SectionMicroLabel>
                HPP PER {yieldLabel.toUpperCase()}
              </SectionMicroLabel>
              <div
                data-testid="hpp-unit-cost"
                className="mt-1 text-[38px] font-light leading-[1.06] tracking-[-1.2px] text-accent"
              >
                {formatRupiah(result.unitCost)}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {readiness && readiness.totalInputs > 0 ? (
                  <StatusBadge
                    tone={readiness.estimateInputs > 0 ? "warning" : "success"}
                  >
                    {readiness.estimateInputs}/{readiness.totalInputs} estimasi
                  </StatusBadge>
                ) : null}
                <StatusBadge>Versi rumus {result.formulaVersion}</StatusBadge>
              </div>
            </BracketCard>

            {readiness && readiness.estimateInputs > 0 ? (
              <div className="rounded-[8px] border border-warning-border bg-warning-surface px-4 py-3 text-[12.5px] text-warning-text">
                {readiness.estimateInputs} dari {readiness.totalInputs} masukan
                masih berstatus estimasi, sehingga HPP ini juga bersifat
                perkiraan.
              </div>
            ) : null}

            {result.warnings.length > 0 ? (
              <div className="space-y-1.5 rounded-[8px] border border-warning-border bg-warning-surface px-4 py-3 text-[12.5px] text-warning-text">
                {result.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            ) : null}

            <section className="pt-1">
              <SectionMicroLabel>KOMPONEN BIAYA PER BATCH</SectionMicroLabel>
              <div className="mt-1">
                <KeyValueLine
                  label="Bahan baku"
                  value={formatRupiah(result.materialCost)}
                  trailingDetail={`${formatDecimal(computeSharePct(result.materialCost, result.batchCost), 1)}%`}
                />
                <KeyValueLine
                  label="Tenaga kerja"
                  value={formatRupiah(result.laborCost)}
                  trailingDetail={`${formatDecimal(computeSharePct(result.laborCost, result.batchCost), 1)}%`}
                />
                <KeyValueLine
                  label="Overhead"
                  value={formatRupiah(result.overheadCost)}
                  trailingDetail={`${formatDecimal(computeSharePct(result.overheadCost, result.batchCost), 1)}%`}
                  showDivider={false}
                />
              </div>
            </section>

            <section className="pt-2">
              <SectionMicroLabel>RINCIAN BAHAN BAKU</SectionMicroLabel>
              <div className="mt-1">
                {result.ingredients.map((item, idx) => {
                  const wastePct = wasteFractionToPercent(item.wastePct);
                  const subtitle = item.wastePct.gt(DECIMAL_ZERO)
                    ? `${formatDecimal(item.qtyBase, 2)} ${item.unit} ÷ (100% − ${formatDecimal(wastePct, 1)}%) × ${formatRupiah(item.unitCost, item.unitCost.isInteger() ? 0 : 2)}/${item.unit}`
                    : `${formatDecimal(item.qtyBase, 2)} ${item.unit} × ${formatRupiah(item.unitCost, item.unitCost.isInteger() ? 0 : 2)}/${item.unit}`;
                  return (
                    <KeyValueLine
                      key={`${item.ingredient}-${idx}`}
                      label={item.ingredient}
                      subtitle={subtitle}
                      value={formatRupiah(item.cost)}
                      showDivider={idx < result.ingredients.length - 1}
                    />
                  );
                })}
              </div>
            </section>

            {result.activities.length > 0 ? (
              <section className="pt-2">
                <SectionMicroLabel>
                  RINCIAN TENAGA KERJA &amp; OPERASIONAL
                </SectionMicroLabel>
                <div className="mt-1">
                  {result.activities.map((act, idx) => (
                    <KeyValueLine
                      key={`${act.activity}-${idx}`}
                      label={act.activity}
                      subtitle={`${formatRupiah(act.rate, act.rate.isInteger() ? 0 : 2)}/${act.driver} × ${formatDecimal(act.usagePerBatch, 2)} ${act.driver}`}
                      value={formatRupiah(act.cost)}
                      showDivider={idx < result.activities.length - 1}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <div className="pt-3">
              <PrimaryButton
                data-testid="hpp-to-pricing-button"
                icon={<Tag className="h-4 w-4" />}
                onClick={() =>
                  router.push(AppRoutes.pricing(effectiveProductId))
                }
              >
                Tentukan Harga Jual &amp; Simpan Riwayat
              </PrimaryButton>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default function HitungHppPage() {
  return (
    <Suspense fallback={<AppLoadingView message="Memuat kalkulator HPP..." />}>
      <HitungHppContent />
    </Suspense>
  );
}

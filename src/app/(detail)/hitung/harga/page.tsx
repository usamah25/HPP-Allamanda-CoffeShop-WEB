"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkCheck, Tag } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Decimal } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  tryParseIndonesianNumber,
} from "@/lib/formatters";
import {
  PRESET_ROUNDING_STEPS,
  PRICING_METHOD_META,
  suggestPrice,
  type PricingMethod,
} from "@/lib/pricing-math";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { listProducts } from "@/lib/repositories/products";
import {
  calculateHpp,
  saveCalculation,
} from "@/lib/repositories/calculation";
import { updateWorkspaceSettings } from "@/lib/repositories/workspace";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import { StatRing } from "@/components/ui/stat-ring";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AccentTitle,
  AppErrorView,
  AppLoadingView,
  PeriodSelectorBar,
  PrimaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

function PricingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get("productId");
  const { activeWorkspace, refreshWorkspaces } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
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
  const [method, setMethod] = useState<PricingMethod>("margin");
  const [percentText, setPercentText] = useState("50");
  const [customRoundingStep, setCustomRoundingStep] = useState<number | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  const roundingStep = customRoundingStep ?? activeWorkspace?.roundingStep ?? 500;
  const effectiveProductId = selectedProductId || activeProducts[0]?.id || "";
  const selectedProduct = activeProducts.find(
    (p) => p.id === effectiveProductId,
  );
  const yieldLabel = selectedProduct?.yieldLabel ?? "unit";

  const hppQ = useQuery({
    queryKey: ["hpp-calculate", effectiveProductId, periodKey],
    enabled: Boolean(effectiveProductId),
    queryFn: () => calculateHpp(createClient(), effectiveProductId, period),
  });

  const parsedPercent = tryParseIndonesianNumber(percentText);
  const maxSlider = method === "margin" ? 90 : 200;

  const suggestion = useMemo(() => {
    if (!hppQ.data || !parsedPercent) return null;
    try {
      return suggestPrice({
        unitCost: hppQ.data.unitCost,
        method,
        percent: parsedPercent,
        roundingStep,
      });
    } catch {
      return null;
    }
  }, [hppQ.data, parsedPercent, method, roundingStep]);

  const sliderNumeric = parsedPercent
    ? Math.max(0, Math.min(maxSlider, Number(parsedPercent.toFixed(1))))
    : 0;
  const sliderPctFill = (sliderNumeric / maxSlider) * 100;

  async function handleSelectStep(step: number) {
    setCustomRoundingStep(step);
    if (activeWorkspace?.role === "owner" && step !== activeWorkspace.roundingStep) {
      try {
        await updateWorkspaceSettings(createClient(), activeWorkspace.id, {
          roundingStep: step,
        });
        await refreshWorkspaces();
      } catch {
        // Preview still uses chosen step cleanly even if user is admin
      }
    }
  }

  async function handleSaveSnapshot() {
    if (!effectiveProductId || !parsedPercent || !suggestion) return;
    setSaving(true);
    try {
      const calcId = await saveCalculation(createClient(), {
        productId: effectiveProductId,
        period,
        method,
        percent: parsedPercent,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["calculations-period"] }),
        queryClient.invalidateQueries({ queryKey: ["calculations-all"] }),
      ]);
      showToast("Perhitungan HPP & harga jual disimpan ke riwayat.", "success");
      router.push(AppRoutes.calculationDetail(calcId));
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Harga Jual" fallbackHref={AppRoutes.hppCalculation(effectiveProductId)} />

      <main className="mx-auto max-w-4xl space-y-4 px-5 py-5 pb-12">
        <div>
          <AccentTitle prefix="Rekomendasi " accentWord="Harga" />
          <p className="mt-1 text-[12.5px] text-muted">
            Simulasikan harga jual berdasarkan Markup atau Target Profit Margin.
            Pembulatan mengikuti pengaturan workspace.
          </p>
        </div>

        <PeriodSelectorBar />

        <EditorialSelector
          label="Menu"
          sheetTitle="Pilih Menu"
          value={effectiveProductId || null}
          leadingIcon={<Tag className="h-4 w-4" />}
          options={activeProducts.map((p) => ({
            value: p.id,
            label: p.name,
            badge: p.category ?? undefined,
          }))}
          onChange={(id) => setSelectedProductId(id)}
        />

        {hppQ.isLoading ? (
          <AppLoadingView message="Memuat HPP menu..." />
        ) : hppQ.isError ? (
          <AppErrorView
            message={mapAppError(hppQ.error).message}
            actionHint={mapAppError(hppQ.error).actionHint}
            onRetry={() => void hppQ.refetch()}
          />
        ) : hppQ.data ? (
          <>
            <BracketCard>
              <div className="flex items-center gap-4">
                <StatRing
                  size={86}
                  showStar={false}
                  labelInside
                  label="margin"
                  valueText={
                    suggestion
                      ? `${formatDecimal(suggestion.actualMarginPct, 1)}%`
                      : "—"
                  }
                  progress={
                    suggestion
                      ? Number(suggestion.actualMarginPct.div(100).toFixed(4))
                      : 0
                  }
                />
                <div className="min-w-0 flex-1">
                  <SectionMicroLabel>
                    HARGA JUAL / {yieldLabel.toUpperCase()}
                  </SectionMicroLabel>
                  <div
                    data-testid="pricing-suggested-price"
                    className="mt-0.5 text-[34px] font-light leading-[1.08] tracking-[-1px] text-accent"
                  >
                    {suggestion ? formatRupiah(suggestion.suggestedPrice) : "—"}
                  </div>
                  <p className="mt-0.5 text-[13px] text-ink">
                    {suggestion
                      ? `Laba ${formatRupiah(suggestion.profitPerUnit)} / ${yieldLabel}`
                      : "Masukkan persentase yang valid"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StatusBadge tone="ink">
                      {PRICING_METHOD_META[method].label}
                    </StatusBadge>
                    <StatusBadge>
                      Kelipatan {formatRupiah(new Decimal(roundingStep))}
                    </StatusBadge>
                    <StatusBadge>
                      HPP {formatRupiah(hppQ.data.unitCost)}
                    </StatusBadge>
                  </div>
                </div>
              </div>
            </BracketCard>

            <section className="space-y-2.5">
              <SectionMicroLabel>METODE PENETAPAN HARGA</SectionMicroLabel>
              <div className="grid grid-cols-2 gap-2">
                {(["markup", "margin"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMethod(m);
                      if (m === "margin" && parsedPercent && parsedPercent.gte(95)) {
                        setPercentText("50");
                      }
                    }}
                    className={`min-h-[44px] rounded-[6px] border px-3 text-[13.5px] font-medium transition-colors ${
                      method === m
                        ? "border-ink bg-ink text-background"
                        : "border-line bg-background text-ink hover:bg-surface"
                    }`}
                  >
                    {PRICING_METHOD_META[m].label}
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-muted">
                {PRICING_METHOD_META[method].description}
              </p>
            </section>

            <div className="space-y-3">
              <TextField
                label={
                  method === "margin"
                    ? "Target Profit Margin (%)"
                    : "Target Markup (%)"
                }
                value={percentText}
                onChange={(e) => setPercentText(e.target.value)}
                suffix="%"
                inputMode="decimal"
              />
              <input
                type="range"
                min={0}
                max={maxSlider}
                step={1}
                value={sliderNumeric}
                onChange={(e) => setPercentText(e.target.value)}
                className="allamanda-slider"
                style={{
                  background: `linear-gradient(to right, #F26A1B 0%, #F26A1B ${sliderPctFill}%, #E5E5E5 ${sliderPctFill}%, #E5E5E5 100%)`,
                }}
              />
            </div>

            <section className="space-y-2">
              <SectionMicroLabel>KELIPATAN PEMBULATAN KE ATAS</SectionMicroLabel>
              <div className="space-y-2">
                {PRESET_ROUNDING_STEPS.map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => void handleSelectStep(step)}
                    className={`flex min-h-[44px] w-full items-center justify-center rounded-[6px] border text-[13.5px] font-medium transition-colors ${
                      roundingStep === step
                        ? "border-ink bg-ink text-background"
                        : "border-line bg-background text-ink hover:bg-surface"
                    }`}
                  >
                    {formatRupiah(new Decimal(step))}
                  </button>
                ))}
              </div>
              {activeWorkspace?.role !== "owner" &&
              roundingStep !== activeWorkspace?.roundingStep ? (
                <p className="text-[11.5px] text-muted">
                  Catatan: saat disimpan ke riwayat, server memakai kelipatan
                  workspace (
                  {formatRupiah(
                    new Decimal(activeWorkspace?.roundingStep ?? 1),
                  )}
                  ). Hanya Pemilik yang dapat mengubah pengaturan workspace.
                </p>
              ) : null}
            </section>

            <div className="pt-2">
              <PrimaryButton
                data-testid="pricing-save-snapshot"
                disabled={!suggestion}
                loading={saving}
                icon={<BookmarkCheck className="h-4 w-4" />}
                onClick={() => void handleSaveSnapshot()}
              >
                Simpan ke Riwayat HPP
              </PrimaryButton>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense fallback={<AppLoadingView message="Memuat rekomendasi harga..." />}>
      <PricingContent />
    </Suspense>
  );
}

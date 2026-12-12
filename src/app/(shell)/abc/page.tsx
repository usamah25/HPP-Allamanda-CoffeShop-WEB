"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Save, Search, Settings2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDateIndonesian,
  formatDecimal,
  formatPeriodIndonesian,
  formatRupiah,
  tryParseIndonesianNumber,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  CLASSIFICATION_BY_DB,
  EXPENSE_CLASSIFICATIONS,
  getExpensePeriodSummary,
  getPeriodDataOrigin,
  listExpenseCategories,
  listExpenses,
  type ExpenseClassification,
} from "@/lib/repositories/expenses";
import {
  listProductionVolumes,
  upsertProductionVolume,
} from "@/lib/repositories/abc";
import { listProducts } from "@/lib/repositories/products";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  CollapsibleOptions,
  PeriodSelectorBar,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
} from "@/components/ui/primitives";

function AbcHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const segment: "expenses" | "production" =
    searchParams.get("tab") === "produksi" ? "production" : "expenses";
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<ExpenseClassification | null>(
    null,
  );
  const [volumeEdits, setVolumeEdits] = useState<
    Record<string, Record<string, string>>
  >({});
  const [savingVolumes, setSavingVolumes] = useState(false);

  function switchSegment(next: "expenses" | "production") {
    router.replace(
      next === "production" ? `${AppRoutes.abc}?tab=produksi` : AppRoutes.abc,
      { scroll: false },
    );
  }

  const categoriesQ = useQuery({
    queryKey: ["expense-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listExpenseCategories(createClient(), wsId, true),
  });

  const expensesQ = useQuery({
    queryKey: ["expenses", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listExpenses(createClient(), wsId, period),
  });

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

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const volumesQ = useQuery({
    queryKey: ["production-volumes", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listProductionVolumes(createClient(), wsId, period),
  });

  const volumeDrafts = useMemo(() => {
    const map: Record<string, string> = {};
    for (const v of volumesQ.data ?? []) {
      map[v.productId] = formatDecimal(v.unitsProduced, 0);
    }
    return { ...map, ...(volumeEdits[periodKey] ?? {}) };
  }, [volumesQ.data, volumeEdits, periodKey]);

  const activeCategoryCount = useMemo(
    () => (categoriesQ.data ?? []).filter((c) => c.isActive).length,
    [categoriesQ.data],
  );

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (expensesQ.data ?? []).filter((rec) => {
      if (classFilter && rec.classification !== classFilter) return false;
      if (
        q &&
        !rec.name.toLowerCase().includes(q) &&
        !(rec.categoryName?.toLowerCase().includes(q) ?? false) &&
        !(rec.notes?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [expensesQ.data, search, classFilter]);

  const activeProducts = useMemo(
    () => (productsQ.data ?? []).filter((p) => p.isActive),
    [productsQ.data],
  );

  const totalVolumeUnits = useMemo(
    () =>
      (volumesQ.data ?? []).reduce(
        (acc, v) => acc.plus(v.unitsProduced),
        DECIMAL_ZERO,
      ),
    [volumesQ.data],
  );

  async function handleSaveAllVolumes() {
    if (!wsId) return;
    setSavingVolumes(true);
    const supabase = createClient();
    try {
      let savedCount = 0;
      const existingByProduct = new Map(
        (volumesQ.data ?? []).map((v) => [v.productId, v]),
      );
      for (const product of activeProducts) {
        const raw = volumeDrafts[product.id];
        if (raw === undefined || raw.trim() === "") continue;
        const parsed = tryParseIndonesianNumber(raw);
        if (!parsed || parsed.lt(DECIMAL_ZERO)) {
          throw new Error(`Volume tidak valid untuk ${product.name}`);
        }
        const prev = existingByProduct.get(product.id);
        await upsertProductionVolume(supabase, wsId, period, {
          productId: product.id,
          unitsProduced: parsed,
          isEstimate: prev?.isEstimate ?? false,
          sourceNote: prev?.sourceNote ?? "Catatan produksi bulanan",
        });
        savedCount += 1;
      }
      setVolumeEdits((prev) => {
        const next = { ...prev };
        delete next[periodKey];
        return next;
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["production-volumes"] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);
      showToast(
        `${savedCount} volume produksi bulan ${formatPeriodIndonesian(period)} disimpan.`,
        "success",
      );
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSavingVolumes(false);
    }
  }

  const summary = summaryQ.data;
  const otherTotal = summary
    ? summary.periodExpenseTotal.plus(summary.unexpectedExpenseTotal)
    : DECIMAL_ZERO;

  return (
    <div className="space-y-4">
      {/* Top 2-segment bar matching 08-biaya-operasional.png */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => switchSegment("expenses")}
          className={`min-h-[44px] rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
            segment === "expenses"
              ? "border-ink bg-ink text-background"
              : "border-line bg-background text-ink hover:bg-surface"
          }`}
        >
          Pengeluaran
        </button>
        <button
          type="button"
          onClick={() => switchSegment("production")}
          className={`min-h-[44px] rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
            segment === "production"
              ? "border-ink bg-ink text-background"
              : "border-line bg-background text-ink hover:bg-surface"
          }`}
        >
          Produksi Bulanan
        </button>
      </div>

      {segment === "expenses" ? (
        <>
          <div>
            <AccentTitle prefix="Biaya " accentWord="Operasional" />
            <p className="mt-1 text-[12.5px] text-muted">
              Catat pengeluaran bulanan kedai dengan cepat. Biaya gaji &amp;
              operasional otomatis masuk ke perhitungan HPP produk.
            </p>
          </div>

          <PeriodSelectorBar />

          <div className="space-y-2">
            <PrimaryButton
              data-testid="expenses-add-button"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => router.push(AppRoutes.expenseCreate)}
            >
              Catat Pengeluaran
            </PrimaryButton>
            <SecondaryButton
              onClick={() => router.push(AppRoutes.expenseCategories)}
            >
              Kelola Kategori ({activeCategoryCount})
            </SecondaryButton>
          </div>

          {summaryQ.isLoading ? (
            <AppLoadingView message="Memuat ringkasan pengeluaran..." />
          ) : summaryQ.isError ? (
            <AppErrorView
              message={mapAppError(summaryQ.error).message}
              onRetry={() => void summaryQ.refetch()}
            />
          ) : summary ? (
            <BracketCard>
              <div className="flex items-center justify-between gap-2">
                <SectionMicroLabel>TOTAL PENGELUARAN BULAN INI</SectionMicroLabel>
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
                data-testid="expenses-total-amount"
                className="mt-1.5 text-[34px] font-light leading-[1.08] tracking-[-1px] text-accent"
              >
                {formatRupiah(summary.totalAll)}
              </div>

              <p className="mt-1 text-[12px] text-muted">
                {summary.transactionCount} transaksi · Kas:{" "}
                {formatRupiah(summary.totalCash)}
              </p>

              <hr className="my-3 border-line" />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-[8px] border border-accent/40 bg-accent-surface/50 px-3 py-2.5">
                  <div className="text-[11px] text-muted">Operasional HPP</div>
                  <div className="mt-0.5 text-[14px] font-medium text-accent">
                    {formatRupiah(summary.abcEligibleTotal)}
                  </div>
                </div>
                <div className="rounded-[8px] border border-line bg-surface px-3 py-2.5">
                  <div className="text-[11px] text-muted">Belanja Bahan</div>
                  <div className="mt-0.5 text-[14px] font-medium text-ink">
                    {formatRupiah(summary.directMaterialTotal)}
                  </div>
                </div>
                <div className="rounded-[8px] border border-line bg-surface px-3 py-2.5">
                  <div className="text-[11px] text-muted">Lainnya</div>
                  <div className="mt-0.5 text-[14px] font-medium text-ink">
                    {formatRupiah(otherTotal)}
                  </div>
                </div>
              </div>
            </BracketCard>
          ) : null}

          {originQ.data?.subtleNote ? (
            <p className="text-[12px] text-muted">{originQ.data.subtleNote}</p>
          ) : null}

          <section className="space-y-3 pt-1">
            <SectionMicroLabel>DAFTAR TRANSAKSI</SectionMicroLabel>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari pengeluaran atau kategori..."
                className="min-h-[44px] w-full rounded-[8px] border border-line bg-background pl-10 pr-4 text-[13.5px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setClassFilter(null)}
                className={`min-h-[34px] rounded-[6px] border px-3 text-[12px] font-medium transition-colors ${
                  classFilter === null
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-surface text-ink hover:border-ink/40"
                }`}
              >
                Semua
              </button>
              {EXPENSE_CLASSIFICATIONS.map((c) => (
                <button
                  key={c.dbValue}
                  type="button"
                  onClick={() =>
                    setClassFilter(
                      classFilter === c.dbValue ? null : c.dbValue,
                    )
                  }
                  className={`min-h-[34px] rounded-[6px] border px-3 text-[12px] font-medium transition-colors ${
                    classFilter === c.dbValue
                      ? "border-ink bg-ink text-background"
                      : "border-line bg-surface text-ink hover:border-ink/40"
                  }`}
                >
                  {c.shortLabel}
                </button>
              ))}
            </div>

            {expensesQ.isLoading ? (
              <AppLoadingView message="Memuat daftar transaksi..." />
            ) : filteredExpenses.length === 0 ? (
              <AppEmptyView
                title="Belum ada transaksi pengeluaran"
                description={`Catat pengeluaran untuk ${formatPeriodIndonesian(period)} melalui tombol Catat Pengeluaran di atas.`}
              />
            ) : (
              <div className="divide-y divide-line rounded-[10px] border border-line px-4">
                {filteredExpenses.map((rec) => (
                  <Link
                    key={rec.id}
                    href={AppRoutes.expenseDetail(rec.id)}
                    className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-surface/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-ink">
                        {rec.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                        <span>{rec.categoryName ?? "Kategori"}</span>
                        <span>·</span>
                        <span>{formatDateIndonesian(rec.transactionDate)}</span>
                        <StatusBadge
                          tone={
                            CLASSIFICATION_BY_DB[rec.classification].isAbcEligible
                              ? "accent"
                              : "neutral"
                          }
                        >
                          {CLASSIFICATION_BY_DB[rec.classification].shortLabel}
                        </StatusBadge>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[14px] font-medium text-ink">
                        {formatRupiah(rec.amount)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Advanced settings tucked neatly so main UI stays jargon-free */}
          <CollapsibleOptions
            title="Pengaturan lanjutan"
            subtitle="Pos rutin bulanan, pembagian biaya, dan kapasitas produksi"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                {
                  href: AppRoutes.expenseRecurring,
                  label: "Pos Pengeluaran Rutin",
                  desc: "Template biaya bulanan berulang",
                },
                {
                  href: AppRoutes.activities,
                  label: "Daftar Aktivitas Produksi",
                  desc: "Barista, mesin espresso, dapur",
                },
                {
                  href: AppRoutes.activityCapacity,
                  label: "Kapasitas Bulanan",
                  desc: "Kapasitas normal per aktivitas",
                },
                {
                  href: AppRoutes.productActivityUsage,
                  label: "Pemakaian per Menu",
                  desc: "Kebutuhan waktu/driver per batch",
                },
                {
                  href: AppRoutes.resourceCosts,
                  label: "Rincian Pool Biaya",
                  desc: "Alokasi manual & sinkronisasi",
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between rounded-[8px] border border-line bg-surface/60 px-3 py-2.5 hover:border-ink/40"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                      <Settings2 className="h-3.5 w-3.5 text-accent" />
                      {item.label}
                    </div>
                    <div className="text-[11.5px] text-muted">{item.desc}</div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </Link>
              ))}
            </div>
          </CollapsibleOptions>
        </>
      ) : (
        /* Produksi Bulanan Segment */
        <div className="space-y-4">
          <div>
            <AccentTitle prefix="Produksi " accentWord="Bulanan" />
            <p className="mt-1 text-[12.5px] text-muted">
              Isi jumlah gelas atau porsi yang diproduksi setiap menu pada bulan
              terpilih.
            </p>
          </div>

          <PeriodSelectorBar />

          <BracketCard>
            <SectionMicroLabel>
              TOTAL PRODUKSI {formatPeriodIndonesian(period)}
            </SectionMicroLabel>
            <div className="mt-1 text-[30px] font-light tracking-[-0.8px] text-accent">
              {formatDecimal(totalVolumeUnits, 0)} unit
            </div>
            <p className="mt-0.5 text-[12px] text-muted">
              Dari {activeProducts.length} menu aktif
            </p>
          </BracketCard>

          {volumesQ.isLoading || productsQ.isLoading ? (
            <AppLoadingView message="Memuat data produksi..." />
          ) : activeProducts.length === 0 ? (
            <AppEmptyView
              title="Belum ada menu aktif"
              description="Tambahkan menu di tab Resep terlebih dahulu."
            />
          ) : (
            <>
              <div className="divide-y divide-line rounded-[10px] border border-line px-4">
                {activeProducts.map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-ink">
                        {product.name}
                      </div>
                      <div className="text-[12px] text-muted">
                        {product.category ?? "Menu"} · satuan{" "}
                        {product.yieldLabel}
                      </div>
                    </div>
                    <div className="flex w-32 shrink-0 items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={volumeDrafts[product.id] ?? ""}
                        onChange={(e) =>
                          setVolumeEdits((prev) => ({
                            ...prev,
                            [periodKey]: {
                              ...(prev[periodKey] ?? {}),
                              [product.id]: e.target.value,
                            },
                          }))
                        }
                        placeholder="0"
                        className="min-h-[40px] w-full rounded-[6px] border border-line bg-background px-2.5 text-right text-[14px] text-ink focus:border-ink focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <PrimaryButton
                loading={savingVolumes}
                icon={<Save className="h-4 w-4" />}
                onClick={() => void handleSaveAllVolumes()}
              >
                Simpan Produksi Bulanan
              </PrimaryButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function AbcPage() {
  return (
    <Suspense fallback={<AppLoadingView message="Memuat halaman biaya..." />}>
      <AbcHubContent />
    </Suspense>
  );
}

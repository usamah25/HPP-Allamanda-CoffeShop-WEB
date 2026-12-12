"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDateIndonesian,
  formatDecimal,
  formatPeriodIndonesian,
  formatRupiah,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  deleteIngredientPurchase,
  getIngredientPurchaseSummary,
  isIngredientPriceStale,
  listIngredientCategories,
  listIngredientPurchasesForPeriod,
  listIngredients,
  type IngredientPurchaseRecord,
} from "@/lib/repositories/ingredients";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import { RecordPurchaseModal } from "@/components/features/record-purchase-modal";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
  PeriodSelectorBar,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
} from "@/components/ui/primitives";

export default function BahanPage() {
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { period, periodKey } = usePeriod();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [tab, setTab] = useState<"catalog" | "purchases">("catalog");
  const [search, setSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );
  const [showArchived, setShowArchived] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [deletingPurchase, setDeletingPurchase] =
    useState<IngredientPurchaseRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const categoriesQ = useQuery({
    queryKey: ["ingredient-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredientCategories(createClient(), wsId),
  });

  const ingredientsQ = useQuery({
    queryKey: ["ingredients", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredients(createClient(), wsId, true),
  });

  const purchasesQ = useQuery({
    queryKey: ["ingredient-purchases", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => listIngredientPurchasesForPeriod(createClient(), wsId, period),
  });

  const purchaseSummaryQ = useQuery({
    queryKey: ["ingredient-purchase-summary", wsId, periodKey],
    enabled: Boolean(wsId),
    queryFn: () => getIngredientPurchaseSummary(createClient(), wsId, period),
  });

  const allIngredients = useMemo(
    () => ingredientsQ.data ?? [],
    [ingredientsQ.data],
  );
  const activeCount = useMemo(
    () => allIngredients.filter((i) => !i.isArchived).length,
    [allIngredients],
  );

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allIngredients.filter((ing) => {
      if (!showArchived && ing.isArchived) return false;
      if (selectedCategoryId && ing.categoryId !== selectedCategoryId) {
        return false;
      }
      if (
        q &&
        !ing.name.toLowerCase().includes(q) &&
        !(ing.categoryName?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [allIngredients, search, selectedCategoryId, showArchived]);

  const purchases = purchasesQ.data ?? [];

  async function handleConfirmDeletePurchase() {
    if (!deletingPurchase) return;
    setIsDeleting(true);
    try {
      await deleteIngredientPurchase(createClient(), deletingPurchase.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient-price-history"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient-purchases"] }),
        queryClient.invalidateQueries({
          queryKey: ["ingredient-purchase-summary"],
        }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
      ]);
      showToast(
        "Pembelian bahan dihapus dan harga bahan dipulihkan.",
        "success",
      );
      setDeletingPurchase(null);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <AccentTitle prefix="Daftar " accentWord="Bahan" />
        <Link
          href={AppRoutes.ingredientCategories}
          className="inline-flex min-h-[38px] items-center rounded-[5px] border border-ink bg-background px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface"
        >
          Kategori
        </Link>
      </div>

      {/* Two-segment toggle matching 02-daftar-bahan.png */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setTab("catalog")}
          className={`min-h-[44px] rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
            tab === "catalog"
              ? "border-ink bg-ink text-background"
              : "border-line bg-background text-ink hover:bg-surface"
          }`}
        >
          Daftar Bahan ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setTab("purchases")}
          className={`min-h-[44px] rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
            tab === "purchases"
              ? "border-ink bg-ink text-background"
              : "border-line bg-background text-ink hover:bg-surface"
          }`}
        >
          Riwayat Belanja ({purchases.length})
        </button>
      </div>

      <div className="space-y-2">
        <PrimaryButton
          icon={<Plus className="h-4 w-4" />}
          onClick={() => router.push(AppRoutes.ingredientCreate)}
        >
          Tambah Bahan Baku
        </PrimaryButton>
        <SecondaryButton
          disabled={activeCount === 0}
          onClick={() => setPurchaseModalOpen(true)}
        >
          Catat Pembelian (Restock)
        </SecondaryButton>
      </div>

      {tab === "catalog" ? (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama bahan..."
              className="min-h-[44px] w-full rounded-[8px] border border-line bg-background pl-10 pr-4 text-[13.5px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategoryId(null)}
              className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
                selectedCategoryId === null
                  ? "border-ink bg-ink text-background"
                  : "border-line bg-surface text-ink hover:border-ink/40"
              }`}
            >
              Semua
            </button>
            {(categoriesQ.data ?? []).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  setSelectedCategoryId(
                    selectedCategoryId === cat.id ? null : cat.id,
                  )
                }
                className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
                  selectedCategoryId === cat.id
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-surface text-ink hover:border-ink/40"
                }`}
              >
                {cat.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
                showArchived
                  ? "border-accent bg-accent-surface text-accent"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              Tampilkan Arsip
            </button>
          </div>

          {ingredientsQ.isLoading ? (
            <AppLoadingView message="Memuat daftar bahan..." />
          ) : ingredientsQ.isError ? (
            <AppErrorView
              message={mapAppError(ingredientsQ.error).message}
              onRetry={() => void ingredientsQ.refetch()}
            />
          ) : filteredIngredients.length === 0 ? (
            <AppEmptyView
              title="Belum ada bahan baku"
              description="Tambahkan bahan baku pertama seperti Biji Kopi, Susu, Gula Aren, atau Adonan Cireng."
            />
          ) : (
            <div className="divide-y divide-line">
              {filteredIngredients.map((ing) => {
                const stale = isIngredientPriceStale(ing.purchasedAt);
                const wastePercent = wasteFractionToPercent(ing.wastePct);
                return (
                  <Link
                    key={ing.id}
                    href={AppRoutes.ingredientDetail(ing.id)}
                    className="flex items-center justify-between gap-3 py-3.5 transition-colors hover:bg-surface/60 rounded-[6px] px-1 -mx-1"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-medium text-ink">
                        {ing.name}
                      </div>
                      {ing.categoryName ? (
                        <div className="mt-0.5 text-[12px] text-muted">
                          {ing.categoryName}
                        </div>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <StatusBadge tone={ing.isEstimate ? "warning" : "success"}>
                          {ing.isEstimate ? "Estimasi" : "Aktual"}
                        </StatusBadge>
                        {ing.wastePct.gt(DECIMAL_ZERO) ? (
                          <StatusBadge tone="neutral">
                            Susut {formatDecimal(wastePercent, 1)}%
                          </StatusBadge>
                        ) : null}
                        {stale ? (
                          <StatusBadge tone="warning">
                            Harga &gt; 30 hari
                          </StatusBadge>
                        ) : null}
                        {ing.isArchived ? (
                          <StatusBadge tone="danger">Diarsipkan</StatusBadge>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 text-right">
                      <div>
                        <div className="text-[14.5px] font-medium text-accent">
                          {formatRupiah(
                            ing.unitCostPerBase,
                            ing.unitCostPerBase.isInteger() ? 0 : 2,
                          )}{" "}
                          / {ing.baseUnit}
                        </div>
                        <div className="mt-0.5 text-[12px] text-muted">
                          {formatRupiah(ing.purchasePrice)} /{" "}
                          {formatDecimal(ing.purchaseQtyBase, 0)} {ing.baseUnit}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <PeriodSelectorBar />

          <BracketCard>
            <SectionMicroLabel>
              TOTAL BELANJA BAHAN ({formatPeriodIndonesian(period)})
            </SectionMicroLabel>
            <div className="mt-1.5 text-[30px] font-light tracking-[-0.8px] text-accent">
              {formatRupiah(purchaseSummaryQ.data?.totalSpent ?? DECIMAL_ZERO)}
            </div>
            <p className="mt-1 text-[12px] text-muted">
              {purchaseSummaryQ.data?.purchaseCount ?? 0} pembelian ·{" "}
              {purchaseSummaryQ.data?.distinctIngredients ?? 0} bahan baku.
              Pembelian bahan terpisah dari biaya operasional di tab Biaya agar
              tidak terhitung ganda dalam HPP.
            </p>
          </BracketCard>

          {purchasesQ.isLoading ? (
            <AppLoadingView message="Memuat riwayat pembelian..." />
          ) : purchases.length === 0 ? (
            <AppEmptyView
              title={`Belum ada pembelian bahan pada ${formatPeriodIndonesian(period)}`}
              description="Catat pembelian ulang bahan lewat tombol Catat Pembelian (Restock) di atas."
            />
          ) : (
            <div className="divide-y divide-line">
              {purchases.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={AppRoutes.ingredientDetail(p.ingredientId)}
                      className="block truncate text-[14px] font-medium text-ink hover:text-accent"
                    >
                      {p.ingredientName ?? "Bahan Baku"}
                    </Link>
                    <div className="mt-0.5 text-[12px] text-muted">
                      {formatDecimal(p.qtyInput)} {p.unitInput} ·{" "}
                      {formatDateIndonesian(p.purchasedAt)}
                      {p.sourceNote ? ` · ${p.sourceNote}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div className="text-[14px] font-medium text-ink">
                        {formatRupiah(p.totalPrice)}
                      </div>
                      <div className="text-[11.5px] text-accent">
                        {formatRupiah(
                          p.unitCostPerBase,
                          p.unitCostPerBase.isInteger() ? 0 : 2,
                        )}{" "}
                        / {p.baseUnit}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Hapus pembelian"
                      onClick={() => setDeletingPurchase(p)}
                      className="flex h-9 w-9 items-center justify-center rounded-[6px] text-muted hover:bg-danger-surface hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <RecordPurchaseModal
        open={purchaseModalOpen}
        ingredients={allIngredients}
        onClose={() => setPurchaseModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingPurchase)}
        title="Hapus catatan pembelian?"
        description={
          deletingPurchase
            ? `Hapus pembelian ${deletingPurchase.ingredientName ?? "bahan"} senilai ${formatRupiah(deletingPurchase.totalPrice)}? Harga bahan aktif akan otomatis dikembalikan ke harga sebelumnya yang masih berlaku.`
            : ""
        }
        confirmLabel="Hapus"
        danger
        loading={isDeleting}
        onCancel={() => setDeletingPurchase(null)}
        onConfirm={() => void handleConfirmDeletePurchase()}
      />
    </div>
  );
}

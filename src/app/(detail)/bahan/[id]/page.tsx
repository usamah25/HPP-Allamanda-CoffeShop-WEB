"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDateIndonesian,
  formatDecimal,
  formatRupiah,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  deleteIngredient,
  deleteIngredientPurchase,
  getIngredient,
  listIngredientPriceHistory,
  listIngredientPurchasesForItem,
  listIngredients,
  setIngredientArchived,
  type IngredientPurchaseRecord,
} from "@/lib/repositories/ingredients";
import { useToast, useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import { RecordPurchaseModal } from "@/components/features/record-purchase-modal";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
  DangerButton,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function IngredientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [confirmDeleteIng, setConfirmDeleteIng] = useState(false);
  const [deletingPurchase, setDeletingPurchase] =
    useState<IngredientPurchaseRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const ingredientQ = useQuery({
    queryKey: ["ingredient", id],
    queryFn: () => getIngredient(createClient(), id),
  });

  const allIngredientsQ = useQuery({
    queryKey: ["ingredients", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredients(createClient(), wsId, true),
  });

  const purchasesQ = useQuery({
    queryKey: ["ingredient-purchases", "item", id],
    queryFn: () => listIngredientPurchasesForItem(createClient(), id),
  });

  const priceHistoryQ = useQuery({
    queryKey: ["ingredient-price-history", id],
    queryFn: () => listIngredientPriceHistory(createClient(), id),
  });

  const ing = ingredientQ.data;

  async function handleToggleArchive() {
    if (!ing) return;
    setBusy(true);
    try {
      await setIngredientArchived(createClient(), ing.id, !ing.isArchived);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient", id] }),
      ]);
      showToast(
        ing.isArchived ? "Bahan diaktifkan kembali." : "Bahan diarsipkan.",
        "success",
      );
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteIngredient() {
    if (!ing) return;
    setBusy(true);
    try {
      await deleteIngredient(createClient(), ing.id);
      await queryClient.invalidateQueries({ queryKey: ["ingredients"] });
      showToast("Bahan dihapus.", "success");
      router.replace(AppRoutes.bahan);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
      setConfirmDeleteIng(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePurchase() {
    if (!deletingPurchase) return;
    setBusy(true);
    try {
      await deleteIngredientPurchase(createClient(), deletingPurchase.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient", id] }),
        queryClient.invalidateQueries({
          queryKey: ["ingredient-price-history", id],
        }),
        queryClient.invalidateQueries({ queryKey: ["ingredient-purchases"] }),
        queryClient.invalidateQueries({
          queryKey: ["ingredient-purchase-summary"],
        }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
      ]);
      showToast(
        "Pembelian dihapus dan harga aktif dipulihkan ke harga sebelumnya.",
        "success",
      );
      setDeletingPurchase(null);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title="Detail Bahan Baku"
        fallbackHref={AppRoutes.bahan}
        rightAction={
          ing ? (
            <Link
              href={AppRoutes.ingredientEdit(ing.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line px-3 text-[13px] font-medium text-ink hover:bg-surface"
            >
              <Pencil className="h-3.5 w-3.5" />
              Ubah
            </Link>
          ) : null
        }
      />

      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5">
        {ingredientQ.isLoading ? (
          <AppLoadingView message="Memuat detail bahan..." />
        ) : ingredientQ.isError ? (
          <AppErrorView
            message={mapAppError(ingredientQ.error).message}
            onRetry={() => void ingredientQ.refetch()}
          />
        ) : !ing ? (
          <AppEmptyView
            title="Bahan baku tidak ditemukan"
            action={
              <SecondaryButton onClick={() => router.push(AppRoutes.bahan)}>
                Kembali ke Daftar Bahan
              </SecondaryButton>
            }
          />
        ) : (
          <>
            <BracketCard>
              <div className="flex flex-wrap items-center gap-1.5">
                {ing.categoryName ? (
                  <StatusBadge>{ing.categoryName}</StatusBadge>
                ) : null}
                <StatusBadge tone={ing.isEstimate ? "warning" : "success"}>
                  {ing.isEstimate ? "Estimasi" : "Aktual"}
                </StatusBadge>
                {ing.wastePct.gt(DECIMAL_ZERO) ? (
                  <StatusBadge>
                    Susut {formatDecimal(wasteFractionToPercent(ing.wastePct), 1)}%
                  </StatusBadge>
                ) : null}
                {ing.isArchived ? (
                  <StatusBadge tone="danger">Diarsipkan</StatusBadge>
                ) : null}
              </div>

              <h1 className="mt-2 text-[22px] font-medium text-ink">
                {ing.name}
              </h1>

              <div className="mt-2 text-[30px] font-light tracking-[-0.8px] text-accent">
                {formatRupiah(
                  ing.unitCostPerBase,
                  ing.unitCostPerBase.isInteger() ? 0 : 2,
                )}{" "}
                <span className="text-[16px] text-muted">/ {ing.baseUnit}</span>
              </div>

              <p className="mt-1 text-[13px] text-muted">
                Kemasan aktif: {formatRupiah(ing.purchasePrice)} /{" "}
                {ing.purchaseQtyInput && ing.purchaseUnitInput
                  ? `${formatDecimal(ing.purchaseQtyInput)} ${ing.purchaseUnitInput}`
                  : `${formatDecimal(ing.purchaseQtyBase, 0)} ${ing.baseUnit}`}
                {ing.purchasedAt
                  ? ` · Diperbarui ${formatDateIndonesian(ing.purchasedAt)}`
                  : ""}
              </p>
              {ing.sourceNote ? (
                <p className="mt-1 text-[12px] text-muted">
                  Sumber: {ing.sourceNote}
                </p>
              ) : null}

              <div className="mt-4 space-y-2">
                <PrimaryButton
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => setPurchaseModalOpen(true)}
                >
                  Catat Pembelian Baru
                </PrimaryButton>
                <div className="grid grid-cols-2 gap-2">
                  <SecondaryButton
                    icon={<Archive className="h-4 w-4" />}
                    disabled={busy}
                    onClick={() => void handleToggleArchive()}
                  >
                    {ing.isArchived ? "Aktifkan" : "Arsipkan"}
                  </SecondaryButton>
                  <DangerButton
                    icon={<Trash2 className="h-4 w-4" />}
                    disabled={busy}
                    onClick={() => setConfirmDeleteIng(true)}
                  >
                    Hapus
                  </DangerButton>
                </div>
              </div>
            </BracketCard>

            <section>
              <SectionMicroLabel>
                RIWAYAT PEMBELIAN ({purchasesQ.data?.length ?? 0})
              </SectionMicroLabel>
              <div className="mt-2">
                {(purchasesQ.data ?? []).length === 0 ? (
                  <p className="rounded-[10px] border border-line bg-surface p-3.5 text-[12.5px] text-muted">
                    Belum ada catatan pembelian berulang untuk bahan ini.
                  </p>
                ) : (
                  <div className="divide-y divide-line rounded-[10px] border border-line px-4">
                    {(purchasesQ.data ?? []).map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-ink">
                            {formatRupiah(p.totalPrice)} ·{" "}
                            {formatDecimal(p.qtyInput)} {p.unitInput}
                          </div>
                          <div className="text-[12px] text-muted">
                            {formatDateIndonesian(p.purchasedAt)}
                            {p.sourceNote ? ` · ${p.sourceNote}` : ""}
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
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section>
              <SectionMicroLabel>
                RIWAYAT HARGA ({priceHistoryQ.data?.length ?? 0})
              </SectionMicroLabel>
              <div className="mt-2 divide-y divide-line rounded-[10px] border border-line px-4">
                {(priceHistoryQ.data ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-ink">
                        {formatRupiah(entry.purchasePrice)} /{" "}
                        {formatDecimal(entry.purchaseQtyBase, 0)} {ing.baseUnit}
                      </div>
                      <div className="text-[12px] text-muted">
                        {formatDateIndonesian(entry.purchasedAt)}
                        {entry.sourceNote ? ` · ${entry.sourceNote}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[13.5px] font-medium text-accent">
                        {formatRupiah(
                          entry.unitCostPerBase,
                          entry.unitCostPerBase.isInteger() ? 0 : 2,
                        )}{" "}
                        / {ing.baseUnit}
                      </div>
                      <StatusBadge
                        tone={entry.isEstimate ? "warning" : "success"}
                        className="mt-1"
                      >
                        {entry.isEstimate ? "Estimasi" : "Aktual"}
                      </StatusBadge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      <RecordPurchaseModal
        open={purchaseModalOpen}
        ingredients={allIngredientsQ.data ?? (ing ? [ing] : [])}
        initialIngredientId={ing?.id}
        onClose={() => setPurchaseModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteIng}
        title="Hapus bahan baku?"
        description="Bahan yang sudah dipakai di resep atau memiliki riwayat harga dilindungi dan tidak dapat dihapus permanen. Gunakan Arsipkan jika tidak lagi digunakan."
        confirmLabel="Hapus"
        danger
        loading={busy}
        onCancel={() => setConfirmDeleteIng(false)}
        onConfirm={() => void handleDeleteIngredient()}
      />

      <ConfirmDialog
        open={Boolean(deletingPurchase)}
        title="Hapus pembelian bahan?"
        description="Harga aktif bahan ini akan otomatis dikembalikan ke pembelian sebelumnya atau harga dasar yang masih berlaku."
        confirmLabel="Hapus"
        danger
        loading={busy}
        onCancel={() => setDeletingPurchase(null)}
        onConfirm={() => void handleDeletePurchase()}
      />
    </div>
  );
}

"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Calculator, Pencil, Power, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  deleteProduct,
  getProduct,
  getProductSignedPhotoUrl,
  getRecipeMaterialBreakdown,
  setProductActive,
} from "@/lib/repositories/products";
import { useToast } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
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

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const productQ = useQuery({
    queryKey: ["product", id],
    queryFn: () => getProduct(createClient(), id),
  });

  const breakdownQ = useQuery({
    queryKey: ["recipe-breakdown", id],
    queryFn: () => getRecipeMaterialBreakdown(createClient(), id),
  });

  const product = productQ.data;
  const breakdown = breakdownQ.data;

  const photoQ = useQuery({
    queryKey: ["product-photo-url", product?.photoPath],
    enabled: Boolean(product?.photoPath),
    staleTime: 1800_000,
    queryFn: () =>
      getProductSignedPhotoUrl(createClient(), product!.photoPath!),
  });
  const photoUrl = photoQ.data ?? null;

  async function handleToggleActive() {
    if (!product) return;
    setBusy(true);
    try {
      await setProductActive(createClient(), product.id, !product.isActive);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["product", id] }),
      ]);
      showToast(
        product.isActive ? "Menu dinonaktifkan." : "Menu diaktifkan kembali.",
        "success",
      );
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!product) return;
    setBusy(true);
    try {
      await deleteProduct(createClient(), product.id);
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      showToast("Menu dihapus.", "success");
      router.replace(AppRoutes.resep);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title="Detail Menu"
        fallbackHref={AppRoutes.resep}
        rightAction={
          product ? (
            <Link
              href={AppRoutes.productEdit(product.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line px-3 text-[13px] font-medium text-ink hover:bg-surface"
            >
              <Pencil className="h-3.5 w-3.5" />
              Ubah
            </Link>
          ) : null
        }
      />

      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5">
        {productQ.isLoading ? (
          <AppLoadingView message="Memuat detail menu..." />
        ) : productQ.isError ? (
          <AppErrorView message={mapAppError(productQ.error).message} />
        ) : !product ? (
          <AppEmptyView
            title="Menu tidak ditemukan"
            action={
              <SecondaryButton onClick={() => router.push(AppRoutes.resep)}>
                Kembali ke Daftar Menu
              </SecondaryButton>
            }
          />
        ) : (
          <>
            <BracketCard>
              <div className="flex items-start gap-4">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt={product.name}
                    className="h-20 w-20 shrink-0 rounded-[10px] border border-line object-cover"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap gap-1.5">
                    {product.category ? (
                      <StatusBadge>{product.category}</StatusBadge>
                    ) : null}
                    <StatusBadge tone={product.isActive ? "success" : "danger"}>
                      {product.isActive ? "Aktif" : "Nonaktif"}
                    </StatusBadge>
                  </div>
                  <h1 className="mt-2 text-[22px] font-medium text-ink">
                    {product.name}
                  </h1>
                  <p className="mt-1 text-[13px] text-muted">
                    Hasil per batch: {formatDecimal(product.yieldQty)}{" "}
                    {product.yieldLabel}
                  </p>
                  {product.description ? (
                    <p className="mt-1 text-[12.5px] text-muted">
                      {product.description}
                    </p>
                  ) : null}
                </div>
              </div>

              {breakdown ? (
                <div className="mt-4 border-t border-line pt-3">
                  <SectionMicroLabel>
                    BIAYA BAHAN / {product.yieldLabel}
                  </SectionMicroLabel>
                  <div className="mt-1 text-[28px] font-light tracking-[-0.6px] text-accent">
                    {formatRupiah(breakdown.materialPerUnit)}
                  </div>
                  <p className="text-[12px] text-muted">
                    Pratinjau bahan baku saja (belum termasuk tenaga kerja &amp;
                    biaya operasional).
                  </p>
                </div>
              ) : null}

              <div className="mt-4 space-y-2">
                <PrimaryButton
                  icon={<Calculator className="h-4 w-4" />}
                  onClick={() =>
                    router.push(AppRoutes.hppCalculation(product.id))
                  }
                >
                  Hitung HPP &amp; Harga Jual
                </PrimaryButton>
                <div className="grid grid-cols-2 gap-2">
                  <SecondaryButton
                    icon={<BookOpen className="h-4 w-4" />}
                    onClick={() =>
                      router.push(AppRoutes.productRecipe(product.id))
                    }
                  >
                    Atur Resep
                  </SecondaryButton>
                  <SecondaryButton
                    icon={<Power className="h-4 w-4" />}
                    disabled={busy}
                    onClick={() => void handleToggleActive()}
                  >
                    {product.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </SecondaryButton>
                </div>
                <DangerButton
                  icon={<Trash2 className="h-4 w-4" />}
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Hapus Menu
                </DangerButton>
              </div>
            </BracketCard>

            <section>
              <div className="flex items-center justify-between">
                <SectionMicroLabel>
                  KOMPOSISI BAHAN ({breakdown?.items.length ?? 0})
                </SectionMicroLabel>
                <Link
                  href={AppRoutes.productRecipe(product.id)}
                  className="text-[12px] font-medium text-accent hover:underline"
                >
                  Ubah Resep →
                </Link>
              </div>

              <div className="mt-2">
                {breakdownQ.isLoading ? (
                  <AppLoadingView message="Memuat resep..." />
                ) : !breakdown || breakdown.items.length === 0 ? (
                  <AppEmptyView
                    title="Belum ada bahan di resep"
                    description="Tambahkan minimal 1 bahan baku agar HPP menu ini dapat dihitung."
                    action={
                      <PrimaryButton
                        onClick={() =>
                          router.push(AppRoutes.productRecipe(product.id))
                        }
                      >
                        Tambah Bahan Resep
                      </PrimaryButton>
                    }
                  />
                ) : (
                  <div className="divide-y divide-line rounded-[10px] border border-line px-4">
                    {breakdown.items.map((line) => {
                      const wastePct = wasteFractionToPercent(line.wastePct);
                      return (
                        <div
                          key={line.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-ink">
                              {line.ingredientName}
                            </div>
                            <div className="text-[12px] text-muted">
                              {formatDecimal(line.qtyBase, 2)} {line.baseUnit}
                              {wastePct.gt(DECIMAL_ZERO)
                                ? ` · susut ${formatDecimal(wastePct, 1)}%`
                                : ""}
                              {" · "}
                              {formatRupiah(
                                line.unitCost,
                                line.unitCost.isInteger() ? 0 : 2,
                              )}
                              /{line.baseUnit}
                            </div>
                          </div>
                          <div className="shrink-0 text-[14px] font-medium text-ink">
                            {formatRupiah(line.lineCost)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      <ConfirmDialog
        open={confirmDelete}
        title="Hapus menu ini?"
        description="Menu yang sudah memiliki riwayat perhitungan HPP tidak dapat dihapus permanen demi menjaga keutuhan riwayat. Gunakan tombol Nonaktifkan jika menu tidak dijual lagi."
        confirmLabel="Hapus"
        danger
        loading={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

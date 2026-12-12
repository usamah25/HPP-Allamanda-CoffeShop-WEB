"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatDateIndonesian,
  formatPeriodIndonesian,
  formatRupiah,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  CLASSIFICATION_BY_DB,
  createReceiptSignedUrl,
  deleteExpense,
  getExpense,
  PAYMENT_METHOD_LABEL,
} from "@/lib/repositories/expenses";
import { useToast } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
  DangerButton,
  KeyValueLine,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
} from "@/components/ui/primitives";

export default function ExpenseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const expenseQ = useQuery({
    queryKey: ["expense", id],
    queryFn: () => getExpense(createClient(), id),
  });

  const rec = expenseQ.data;

  const receiptQ = useQuery({
    queryKey: ["receipt-url", rec?.receiptPath],
    enabled: Boolean(rec?.receiptPath),
    staleTime: 1800_000,
    queryFn: () => createReceiptSignedUrl(createClient(), rec!.receiptPath!),
  });
  const receiptUrl = receiptQ.data ?? null;

  async function handleDelete() {
    if (!rec) return;
    setDeleting(true);
    try {
      await deleteExpense(createClient(), rec.id);
      // Remove detail query without refetching the deleted ID (prevents any post-delete 406/404)
      queryClient.removeQueries({ queryKey: ["expense", rec.id], exact: true });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["all-expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["expense-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["period-origin"] }),
        queryClient.invalidateQueries({ queryKey: ["resource-costs"] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
      ]);
      showToast("Transaksi pengeluaran dihapus.", "success");
      router.replace(AppRoutes.abc);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title="Detail Pengeluaran"
        fallbackHref={AppRoutes.abc}
        rightAction={
          rec ? (
            <Link
              href={AppRoutes.expenseEdit(rec.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line px-3 text-[13px] font-medium text-ink hover:bg-surface"
            >
              <Pencil className="h-3.5 w-3.5" />
              Ubah
            </Link>
          ) : null
        }
      />

      <main className="mx-auto max-w-2xl space-y-5 px-5 py-5">
        {expenseQ.isLoading ? (
          <AppLoadingView message="Memuat detail pengeluaran..." />
        ) : expenseQ.isError ? (
          <AppErrorView
            message={mapAppError(expenseQ.error).message}
            onRetry={() => void expenseQ.refetch()}
          />
        ) : !rec ? (
          <AppEmptyView
            title="Transaksi tidak ditemukan"
            description="Transaksi pengeluaran ini tidak ditemukan atau sudah dihapus."
            action={
              <SecondaryButton onClick={() => router.replace(AppRoutes.abc)}>
                Kembali
              </SecondaryButton>
            }
          />
        ) : (
          <>
            <BracketCard>
              <div className="flex flex-wrap gap-1.5">
                <StatusBadge
                  tone={
                    CLASSIFICATION_BY_DB[rec.classification].isAbcEligible
                      ? "accent"
                      : "neutral"
                  }
                >
                  {CLASSIFICATION_BY_DB[rec.classification].label}
                </StatusBadge>
                <StatusBadge tone={rec.isEstimate ? "warning" : "success"}>
                  {rec.isEstimate ? "Estimasi" : "Aktual"}
                </StatusBadge>
                {rec.sourceType === "seed_simulation" ? (
                  <StatusBadge>Simulasi awal</StatusBadge>
                ) : null}
              </div>

              <h1 className="mt-2.5 text-[20px] font-medium text-ink">
                {rec.name}
              </h1>
              <div className="mt-1.5 text-[32px] font-light tracking-[-0.8px] text-accent">
                {formatRupiah(rec.amount)}
              </div>
              <p className="mt-1 text-[12.5px] text-muted">
                {rec.categoryName ?? "Kategori"} ·{" "}
                {formatDateIndonesian(rec.transactionDate)}
              </p>
            </BracketCard>

            <div className="rounded-[10px] border border-line px-4">
              <KeyValueLine
                label="Periode"
                value={formatPeriodIndonesian(rec.period)}
              />
              <KeyValueLine
                label="Metode Pembayaran"
                value={PAYMENT_METHOD_LABEL[rec.paymentMethod]}
              />
              <KeyValueLine
                label="Catatan Sumber"
                value={rec.sourceNote ?? "-"}
              />
              <KeyValueLine
                label="Catatan Tambahan"
                value={rec.notes ?? "-"}
                showDivider={false}
              />
            </div>

            {receiptUrl ? (
              <div className="space-y-2">
                <SectionMicroLabel>LAMPIRAN STRUK</SectionMicroLabel>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={receiptUrl}
                  alt="Lampiran struk"
                  className="max-h-96 w-full rounded-[10px] border border-line object-contain bg-surface"
                />
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <SecondaryButton
                icon={<Pencil className="h-4 w-4" />}
                onClick={() => router.push(AppRoutes.expenseEdit(rec.id))}
              >
                Ubah
              </SecondaryButton>
              <DangerButton
                data-testid="expense-delete-button"
                icon={<Trash2 className="h-4 w-4" />}
                disabled={deleting}
                onClick={() => setConfirmDelete(true)}
              >
                Hapus
              </DangerButton>
            </div>
          </>
        )}
      </main>

      <ConfirmDialog
        open={confirmDelete}
        title="Hapus pengeluaran ini?"
        description={`Transaksi "${rec?.name ?? ""}" senilai ${rec ? formatRupiah(rec.amount) : ""} akan dihapus permanen dan biaya bulanan akan otomatis disinkronkan ulang.`}
        confirmLabel="Hapus"
        danger
        loading={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, ImagePlus, Layers, Tag, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatPeriodSql,
  normalizePeriod,
  todaySql,
  tryParseIndonesianNumber,
  type PeriodDate,
} from "@/lib/formatters";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  CLASSIFICATION_BY_DB,
  createExpenseCategory,
  createReceiptSignedUrl,
  EXPENSE_CLASSIFICATIONS,
  getExpense,
  listExpenseCategories,
  PAYMENT_METHODS,
  saveExpense,
  type ExpenseCategory,
  type ExpenseClassification,
  type ExpenseRecord,
  type PaymentMethod,
} from "@/lib/repositories/expenses";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  CollapsibleOptions,
  PrimaryButton,
  SecondaryButton,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

function defaultDateForPeriod(selectedPeriod: PeriodDate): string {
  const today = new Date();
  if (
    today.getFullYear() === selectedPeriod.year &&
    today.getMonth() + 1 === selectedPeriod.month
  ) {
    return todaySql();
  }
  return formatPeriodSql(selectedPeriod);
}

interface ExpenseFormInnerProps {
  wsId: string;
  selectedPeriod: PeriodDate;
  allCategories: ExpenseCategory[];
  activeCategories: ExpenseCategory[];
  existing: ExpenseRecord | null;
  existingReceiptUrl: string | null;
}

function ExpenseFormInner({
  wsId,
  selectedPeriod,
  allCategories,
  activeCategories,
  existing,
  existingReceiptUrl,
}: ExpenseFormInnerProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(existing);

  const [categoryId, setCategoryId] = useState<string>(
    () => existing?.categoryId ?? activeCategories[0]?.id ?? "",
  );
  const [amountText, setAmountText] = useState(() =>
    existing ? formatDecimal(existing.amount, 0) : "",
  );
  const [transactionDate, setTransactionDate] = useState(
    () => existing?.transactionDate ?? defaultDateForPeriod(selectedPeriod),
  );
  const [note, setNote] = useState(() => existing?.name ?? "");
  const [classification, setClassification] = useState<ExpenseClassification>(
    () =>
      existing?.classification ??
      activeCategories[0]?.defaultClassification ??
      "abc_overhead",
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => existing?.paymentMethod ?? "bank_transfer",
  );
  const [isEstimate, setIsEstimate] = useState(
    () => existing?.isEstimate ?? false,
  );
  const [sourceNote, setSourceNote] = useState(
    () => existing?.sourceNote ?? "",
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [localReceiptPreview, setLocalReceiptPreview] = useState<string | null>(
    null,
  );
  const [removeReceipt, setRemoveReceipt] = useState(false);

  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState("");
  const [quickCatClass, setQuickCatClass] =
    useState<ExpenseClassification>("abc_overhead");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  const receiptPreview = removeReceipt
    ? null
    : (localReceiptPreview ?? existingReceiptUrl);

  async function handleQuickCreateCategory() {
    if (!wsId || !quickCatName.trim()) return;
    try {
      const created = await createExpenseCategory(createClient(), wsId, {
        name: quickCatName,
        defaultClassification: quickCatClass,
      });
      await queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
      setCategoryId(created.id);
      setClassification(created.defaultClassification);
      setQuickCatName("");
      setQuickCatOpen(false);
      showToast(`Kategori "${created.name}" ditambahkan.`, "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!wsId) return;
    const amount = tryParseIndonesianNumber(amountText);
    if (!amount || amount.lte(DECIMAL_ZERO)) {
      setError(
        mapAppError(new Error("Nominal pengeluaran harus lebih dari 0.")),
      );
      return;
    }
    const cat = allCategories.find((c) => c.id === categoryId);
    if (!cat) {
      setError(mapAppError(new Error("Kategori pengeluaran wajib dipilih.")));
      return;
    }

    const txPeriod = normalizePeriod(transactionDate);
    const txName = note.trim() || cat.name;
    const effectiveSource =
      sourceNote.trim() ||
      (isEstimate ? "Perkiraan pengeluaran" : `Catat ${cat.name}`);

    setError(null);
    setSaving(true);
    try {
      const saved = await saveExpense(
        createClient(),
        wsId,
        {
          id: existing?.id,
          categoryId: cat.id,
          name: txName,
          classification,
          amount,
          transactionDate,
          period: txPeriod,
          paymentMethod,
          notes: note.trim() || null,
          isEstimate,
          sourceNote: effectiveSource,
          includeReceiptPath: removeReceipt,
          receiptPath: removeReceipt ? null : existing?.receiptPath,
        },
        receiptFile,
      );

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["all-expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["expense-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["period-origin"] }),
        queryClient.invalidateQueries({ queryKey: ["expense", saved.id] }),
        queryClient.invalidateQueries({ queryKey: ["resource-costs"] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);

      showToast(
        isEdit ? "Pengeluaran diperbarui." : "Pengeluaran berhasil dicatat.",
        "success",
      );
      router.replace(AppRoutes.abc);
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <EditorialSelector
          label="Kategori pengeluaran"
          sheetTitle="Pilih Kategori Pengeluaran"
          placeholder="Pilih kategori..."
          value={categoryId || null}
          leadingIcon={<Tag className="h-4 w-4" />}
          options={activeCategories.map((c) => ({
            value: c.id,
            label: c.name,
            subtitle: CLASSIFICATION_BY_DB[c.defaultClassification].shortLabel,
          }))}
          onChange={(id) => {
            setCategoryId(id);
            const chosen = activeCategories.find((c) => c.id === id);
            if (chosen) setClassification(chosen.defaultClassification);
          }}
          addActionLabel="Tambah Kategori Baru"
          onAddAction={() => setQuickCatOpen(true)}
          testId="expense-category-selector"
        />

        <TextField
          label="Nominal (Rp)"
          data-testid="expense-amount-field"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          placeholder="Mis. 250.000"
          inputMode="decimal"
          required
        />

        <TextField
          label="Tanggal"
          data-testid="expense-date-field"
          type="date"
          value={transactionDate}
          onChange={(e) => setTransactionDate(e.target.value)}
          required
        />

        <TextField
          label="Catatan (opsional)"
          data-testid="expense-note-field"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Mis. Isi ulang tabung LPG 12 kg atau Token Listrik PLN"
        />

        <CollapsibleOptions
          title="Opsi tambahan (opsional)"
          subtitle="Metode bayar, jenis biaya, status data, dan foto struk"
        >
          <EditorialSelector
            label="Metode pembayaran"
            sheetTitle="Pilih Metode Pembayaran"
            value={paymentMethod}
            leadingIcon={<CreditCard className="h-4 w-4" />}
            options={PAYMENT_METHODS.map((m) => ({
              value: m.dbValue,
              label: m.label,
            }))}
            onChange={(v) => setPaymentMethod(v)}
          />

          <EditorialSelector
            label="Jenis biaya"
            sheetTitle="Pilih Jenis Biaya"
            value={classification}
            leadingIcon={<Layers className="h-4 w-4" />}
            options={EXPENSE_CLASSIFICATIONS.map((c) => ({
              value: c.dbValue,
              label: c.label,
              subtitle: c.explanation,
            }))}
            onChange={(v) => setClassification(v)}
          />

          <label className="flex items-center gap-2.5 text-[13px] text-ink">
            <input
              type="checkbox"
              checked={isEstimate}
              onChange={(e) => setIsEstimate(e.target.checked)}
              className="h-4 w-4 accent-[#F26A1B]"
            />
            <span>Tandai sebagai estimasi (bukan struk aktual)</span>
          </label>

          <TextField
            label="Catatan bukti / sumber (opsional)"
            value={sourceNote}
            onChange={(e) => setSourceNote(e.target.value)}
            placeholder="Mis. Struk PLN / Transfer BCA"
          />

          <div className="rounded-[8px] border border-line bg-surface/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {receiptPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={receiptPreview}
                    alt="Struk"
                    className="h-10 w-10 rounded-[6px] border border-line object-cover"
                  />
                ) : (
                  <ImagePlus className="h-5 w-5 text-muted" />
                )}
                <span className="text-[12.5px] text-ink">
                  Foto struk (≤ 200 KB)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="cursor-pointer rounded-[5px] border border-ink bg-background px-2.5 py-1 text-[12px] font-medium text-ink">
                  Pilih
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setReceiptFile(f);
                      setRemoveReceipt(false);
                      setLocalReceiptPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                {receiptPreview ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptFile(null);
                      setRemoveReceipt(true);
                      setLocalReceiptPreview(null);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-[5px] text-danger hover:bg-danger-surface"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </CollapsibleOptions>

        {error ? (
          <AppErrorView message={error.message} actionHint={error.actionHint} />
        ) : null}

        <PrimaryButton
          type="submit"
          data-testid="expense-save-button"
          loading={saving}
        >
          {isEdit ? "Simpan Perubahan" : "Simpan Pengeluaran"}
        </PrimaryButton>
      </form>

      {quickCatOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setQuickCatOpen(false)}
        >
          <div
            className="w-full max-w-sm space-y-3 rounded-[10px] border border-line bg-background p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-medium text-ink">
              Kategori Pengeluaran Baru
            </h3>
            <TextField
              label="Nama kategori"
              value={quickCatName}
              onChange={(e) => setQuickCatName(e.target.value)}
              placeholder="Mis. Parkir & Ongkir"
              autoFocus
            />
            <EditorialSelector
              label="Jenis biaya"
              sheetTitle="Pilih Jenis Biaya"
              value={quickCatClass}
              options={EXPENSE_CLASSIFICATIONS.map((c) => ({
                value: c.dbValue,
                label: c.label,
              }))}
              onChange={(v) => setQuickCatClass(v)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickCatOpen(false)}
                className="min-h-[40px] rounded-[5px] px-4 text-[13px] text-muted hover:bg-surface"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleQuickCreateCategory()}
                className="min-h-[40px] rounded-[5px] bg-ink px-4 text-[13px] font-medium text-background"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Simple 4-field primary expense form matching `ExpenseFormScreen`:
 * 1. Kategori pengeluaran (+ inline Tambah Kategori Baru)
 * 2. Nominal (Rp)
 * 3. Tanggal
 * 4. Catatan (opsional)
 * Extra fields live inside collapsed `Opsi tambahan (opsional)`.
 */
export function ExpenseForm({ expenseId }: { expenseId?: string }) {
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { period: selectedPeriod } = usePeriod();
  const wsId = activeWorkspace?.id ?? "";
  const isEdit = Boolean(expenseId);

  const categoriesQ = useQuery({
    queryKey: ["expense-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listExpenseCategories(createClient(), wsId, true),
  });

  const existingQ = useQuery({
    queryKey: ["expense", expenseId],
    enabled: isEdit && Boolean(expenseId),
    queryFn: () => getExpense(createClient(), expenseId!),
  });

  const receiptPath = existingQ.data?.receiptPath ?? null;
  const receiptUrlQ = useQuery({
    queryKey: ["expense-receipt-url", receiptPath],
    enabled: Boolean(receiptPath),
    queryFn: () => createReceiptSignedUrl(createClient(), receiptPath!),
  });

  const activeCategories = useMemo(
    () => (categoriesQ.data ?? []).filter((c) => c.isActive),
    [categoriesQ.data],
  );

  const loading =
    categoriesQ.isLoading || (isEdit && existingQ.isLoading);

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title={isEdit ? "Ubah Pengeluaran" : "Catat Pengeluaran"}
        fallbackHref={AppRoutes.abc}
      />

      <main className="mx-auto max-w-2xl px-5 py-5">
        {loading ? (
          <AppLoadingView message="Memuat formulir pengeluaran..." />
        ) : isEdit && !existingQ.data ? (
          <AppEmptyView
            title="Transaksi tidak ditemukan"
            description="Transaksi mungkin sudah dihapus."
            action={
              <SecondaryButton onClick={() => router.push(AppRoutes.abc)}>
                Kembali ke Biaya
              </SecondaryButton>
            }
          />
        ) : (
          <ExpenseFormInner
            key={existingQ.data?.id ?? `new-${activeCategories[0]?.id ?? "none"}`}
            wsId={wsId}
            selectedPeriod={selectedPeriod}
            allCategories={categoriesQ.data ?? []}
            activeCategories={activeCategories}
            existing={existingQ.data ?? null}
            existingReceiptUrl={receiptUrlQ.data ?? null}
          />
        )}
      </main>
    </div>
  );
}

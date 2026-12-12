"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatPeriodIndonesian,
  formatRupiah,
  tryParseIndonesianNumber,
} from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  applyRecurringExpenses,
  deleteRecurringTemplate,
  listExpenseCategories,
  listRecurringTemplates,
  upsertRecurringTemplate,
} from "@/lib/repositories/expenses";
import { usePeriod, useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppEmptyView,
  AppLoadingView,
  PeriodSelectorBar,
  PrimaryButton,
  SecondaryButton,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

export default function RecurringExpensesPage() {
  const { activeWorkspace } = useWorkspace();
  const { period } = usePeriod();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [amountText, setAmountText] = useState("");
  const [dayText, setDayText] = useState("1");
  const [busy, setBusy] = useState(false);

  const categoriesQ = useQuery({
    queryKey: ["expense-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listExpenseCategories(createClient(), wsId, false),
  });

  const templatesQ = useQuery({
    queryKey: ["recurring-templates", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listRecurringTemplates(createClient(), wsId),
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!wsId) return;
    const amount = tryParseIndonesianNumber(amountText);
    const cat = (categoriesQ.data ?? []).find((c) => c.id === categoryId);
    if (!cat || !amount || amount.lte(DECIMAL_ZERO)) {
      showToast("Pilih kategori dan isi nominal yang valid.", "error");
      return;
    }
    setBusy(true);
    try {
      await upsertRecurringTemplate(createClient(), wsId, {
        categoryId: cat.id,
        name: name.trim() || cat.name,
        classification: cat.defaultClassification,
        defaultAmount: amount,
        paymentMethod: "bank_transfer",
        dayOfMonth: Math.min(28, Math.max(1, Number(dayText) || 1)),
        isEstimateDefault: false,
        sourceNoteDefault: `Pos rutin ${cat.name}`,
        isActive: true,
      });
      setName("");
      setAmountText("");
      await queryClient.invalidateQueries({ queryKey: ["recurring-templates"] });
      showToast("Pos rutin ditambahkan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!wsId) return;
    setBusy(true);
    try {
      const count = await applyRecurringExpenses(createClient(), wsId, period);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["expense-summary"] }),
      ]);
      showToast(
        `${count} pos rutin diterapkan ke ${formatPeriodIndonesian(period)}.`,
        "success",
      );
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Pos Pengeluaran Rutin" fallbackHref={AppRoutes.abc} />
      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5">
        <PeriodSelectorBar />

        <SecondaryButton
          loading={busy}
          disabled={(templatesQ.data ?? []).length === 0}
          icon={<Play className="h-4 w-4" />}
          onClick={() => void handleApply()}
        >
          Terapkan Pos Rutin ke {formatPeriodIndonesian(period)}
        </SecondaryButton>

        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-[10px] border border-line bg-surface/60 p-4"
        >
          <EditorialSelector
            label="Kategori"
            sheetTitle="Pilih Kategori"
            value={categoryId || null}
            options={(categoriesQ.data ?? []).map((c) => ({
              value: c.id,
              label: c.name,
            }))}
            onChange={setCategoryId}
          />
          <TextField
            label="Nama pos rutin"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Sewa Tempat Bulanan"
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Nominal default (Rp)"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              inputMode="decimal"
            />
            <TextField
              label="Tanggal tiap bulan (1–28)"
              value={dayText}
              onChange={(e) => setDayText(e.target.value)}
              inputMode="numeric"
            />
          </div>
          <PrimaryButton
            type="submit"
            loading={busy}
            icon={<Plus className="h-4 w-4" />}
          >
            Tambah Pos Rutin
          </PrimaryButton>
        </form>

        {templatesQ.isLoading ? (
          <AppLoadingView />
        ) : (templatesQ.data ?? []).length === 0 ? (
          <AppEmptyView title="Belum ada pos pengeluaran rutin" />
        ) : (
          <div className="divide-y divide-line rounded-[10px] border border-line px-4">
            {(templatesQ.data ?? []).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="text-[14px] font-medium text-ink">
                    {t.name}
                  </div>
                  <div className="text-[12px] text-muted">
                    {t.categoryName} · Tgl {t.dayOfMonth} ·{" "}
                    {formatRupiah(t.defaultAmount)}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Hapus pos rutin"
                  onClick={async () => {
                    try {
                      await deleteRecurringTemplate(createClient(), t.id);
                      await queryClient.invalidateQueries({
                        queryKey: ["recurring-templates"],
                      });
                      showToast("Pos rutin dihapus.", "success");
                    } catch (err) {
                      showToast(mapAppError(err).message, "error");
                    }
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-[6px] text-danger hover:bg-danger-surface"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

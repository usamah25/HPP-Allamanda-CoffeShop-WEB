"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Plus, Sliders } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  CLASSIFICATION_BY_DB,
  createExpenseCategory,
  EXPENSE_CLASSIFICATIONS,
  listExpenseCategories,
  setExpenseCategoryActive,
  type ExpenseClassification,
} from "@/lib/repositories/expenses";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppErrorView,
  AppLoadingView,
  PrimaryButton,
  StatusBadge,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

export default function ExpenseCategoriesPage() {
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [name, setName] = useState("");
  const [cls, setCls] = useState<ExpenseClassification>("abc_overhead");
  const [busy, setBusy] = useState(false);

  const categoriesQ = useQuery({
    queryKey: ["expense-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listExpenseCategories(createClient(), wsId, true),
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!wsId || !name.trim()) return;
    setBusy(true);
    try {
      await createExpenseCategory(createClient(), wsId, {
        name,
        defaultClassification: cls,
      });
      setName("");
      await queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
      showToast("Kategori pengeluaran baru ditambahkan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(catId: string, nextActive: boolean) {
    setBusy(true);
    try {
      await setExpenseCategoryActive(createClient(), catId, nextActive);
      await queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
      showToast(
        nextActive ? "Kategori diaktifkan." : "Kategori dinonaktifkan.",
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
      <SubPageHeader title="Kategori Pengeluaran" fallbackHref={AppRoutes.abc} />

      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5">
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-[10px] border border-line bg-surface/60 p-4"
        >
          <TextField
            label="Nama kategori baru"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Kebersihan, Parkir, Kemasan Khusus"
            required
          />
          <EditorialSelector
            label="Jenis dampak biaya"
            sheetTitle="Pilih Jenis Biaya"
            value={cls}
            options={EXPENSE_CLASSIFICATIONS.map((c) => ({
              value: c.dbValue,
              label: c.label,
              subtitle: c.explanation,
            }))}
            onChange={(v) => setCls(v)}
          />
          <PrimaryButton
            type="submit"
            loading={busy}
            icon={<Plus className="h-4 w-4" />}
          >
            Tambah Kategori
          </PrimaryButton>
        </form>

        {categoriesQ.isLoading ? (
          <AppLoadingView />
        ) : categoriesQ.isError ? (
          <AppErrorView message={mapAppError(categoriesQ.error).message} />
        ) : (
          <div className="divide-y divide-line rounded-[10px] border border-line px-4">
            {(categoriesQ.data ?? []).map((cat) => {
              const meta = CLASSIFICATION_BY_DB[cat.defaultClassification];
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-ink">
                      {cat.name}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <StatusBadge tone={meta.isAbcEligible ? "accent" : "neutral"}>
                        {meta.shortLabel}
                      </StatusBadge>
                      {cat.isSystemPreset ? (
                        <StatusBadge>Bawaan</StatusBadge>
                      ) : null}
                      {!cat.isActive ? (
                        <StatusBadge tone="danger">Nonaktif</StatusBadge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {meta.isAbcEligible ? (
                      <Link
                        href={AppRoutes.expenseCategoryDefaultAlloc(cat.id)}
                        className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-line px-2.5 text-[12px] font-medium text-ink hover:bg-surface"
                      >
                        <Sliders className="h-3.5 w-3.5 text-accent" />
                        Alokasi
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggle(cat.id, !cat.isActive)}
                      className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-line px-2.5 text-[12px] text-muted hover:bg-surface hover:text-ink"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {cat.isActive ? "Arsip" : "Aktifkan"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

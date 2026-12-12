"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Scale, Tag } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { computeDisplayUnitCost, DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  todaySql,
  tryParseIndonesianNumber,
  tryParseWasteFraction,
  wasteFractionToPercent,
} from "@/lib/formatters";
import {
  convertToBaseUnit,
  INPUT_UNITS,
  resolveEffectiveInputUnit,
  unitsForBaseUnit,
  type InputUnit,
} from "@/lib/units";
import { mapAppError, type AppFailure } from "@/lib/errors";
import {
  createIngredient,
  createIngredientCategory,
  getIngredient,
  isIngredientUsedInRecipes,
  listIngredientCategories,
  updateIngredient,
  type Ingredient,
  type IngredientCategory,
} from "@/lib/repositories/ingredients";
import { AppRoutes } from "@/lib/routes";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppErrorView,
  AppLoadingView,
  CollapsibleOptions,
  PrimaryButton,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

interface IngredientFormInnerProps {
  wsId: string;
  categories: IngredientCategory[];
  existing: Ingredient | null;
  usedInRecipes: boolean;
}

function IngredientFormInner({
  wsId,
  categories,
  existing,
  usedInRecipes,
}: IngredientFormInnerProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(existing);

  const [name, setName] = useState(() => existing?.name ?? "");
  const [categoryId, setCategoryId] = useState<string>(
    () => existing?.categoryId ?? "",
  );
  const [priceText, setPriceText] = useState(() =>
    existing ? formatDecimal(existing.purchasePrice, 2) : "",
  );
  const [qtyText, setQtyText] = useState(() => {
    if (!existing) return "1";
    if (existing.purchaseQtyInput) {
      return formatDecimal(existing.purchaseQtyInput, 2);
    }
    return formatDecimal(existing.purchaseQtyBase, 2);
  });
  const [unit, setUnit] = useState<InputUnit>(() =>
    existing
      ? resolveEffectiveInputUnit(existing.baseUnit, existing.purchaseUnitInput)
      : "kg",
  );
  const [purchasedAt, setPurchasedAt] = useState(
    () => existing?.purchasedAt ?? todaySql(),
  );
  const [wasteText, setWasteText] = useState(() =>
    existing ? formatDecimal(wasteFractionToPercent(existing.wastePct), 2) : "0",
  );
  const [isEstimate, setIsEstimate] = useState(
    () => existing?.isEstimate ?? false,
  );
  const [sourceNote, setSourceNote] = useState(
    () => existing?.sourceNote ?? "Input harga beli",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState("");

  const unitLocked = Boolean(existing && usedInRecipes);
  const unitOptions = unitLocked
    ? unitsForBaseUnit(existing!.baseUnit)
    : INPUT_UNITS;

  const parsedQty = tryParseIndonesianNumber(qtyText);
  const parsedPrice = tryParseIndonesianNumber(priceText);
  let unitCostPreview: string | null = null;
  if (
    parsedQty &&
    parsedQty.gt(DECIMAL_ZERO) &&
    parsedPrice &&
    parsedPrice.gte(DECIMAL_ZERO)
  ) {
    try {
      const conv = convertToBaseUnit(parsedQty, unit);
      const perBase = computeDisplayUnitCost(parsedPrice, conv.quantityBase);
      unitCostPreview = `${formatRupiah(perBase, 2)} / ${conv.baseUnit} (${formatDecimal(conv.quantityBase, 0)} ${conv.baseUnit})`;
    } catch {
      unitCostPreview = null;
    }
  }

  async function handleQuickCreateCategory() {
    if (!wsId || !quickCatName.trim()) return;
    try {
      const created = await createIngredientCategory(
        createClient(),
        wsId,
        quickCatName,
      );
      await queryClient.invalidateQueries({
        queryKey: ["ingredient-categories"],
      });
      setCategoryId(created.id);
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
    const price = tryParseIndonesianNumber(priceText);
    const qty = tryParseIndonesianNumber(qtyText);
    const waste = tryParseWasteFraction(wasteText || "0");
    if (!price || price.lt(DECIMAL_ZERO)) {
      setError(mapAppError(new Error("Harga beli harus 0 atau lebih.")));
      return;
    }
    if (!qty || qty.lte(DECIMAL_ZERO)) {
      setError(mapAppError(new Error("Isi kemasan harus lebih dari 0.")));
      return;
    }
    if (!waste) {
      setError(
        mapAppError(
          new Error("Susut bahan harus antara 0% sampai di bawah 100%."),
        ),
      );
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const input = {
        name,
        categoryId: categoryId || null,
        purchasePrice: price,
        purchaseQtyInput: qty,
        purchaseUnit: unit,
        purchasedAt: purchasedAt || null,
        wastePct: waste,
        isEstimate,
        sourceNote:
          sourceNote.trim() ||
          (isEstimate ? "Perkiraan awal" : "Harga pembelian bahan"),
      };
      const saved = existing
        ? await updateIngredient(createClient(), existing.id, input)
        : await createIngredient(createClient(), wsId, input);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient", saved.id] }),
        queryClient.invalidateQueries({
          queryKey: ["ingredient-price-history", saved.id],
        }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);
      showToast(
        isEdit ? "Perubahan bahan disimpan." : "Bahan baku ditambahkan.",
        "success",
      );
      router.replace(AppRoutes.ingredientDetail(saved.id));
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Nama bahan"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Mis. Susu Fresh Milk Full Cream"
          required
        />

        <EditorialSelector
          label="Kategori bahan (opsional)"
          sheetTitle="Pilih Kategori Bahan"
          placeholder="Tanpa kategori"
          value={categoryId || "__none__"}
          leadingIcon={<Tag className="h-4 w-4" />}
          options={[
            { value: "__none__", label: "Tanpa kategori" },
            ...categories.map((c) => ({
              value: c.id,
              label: c.name,
            })),
          ]}
          onChange={(v) => setCategoryId(v === "__none__" ? "" : v)}
          addActionLabel="Tambah Kategori Baru"
          onAddAction={() => setQuickCatOpen(true)}
        />

        <TextField
          label="Harga beli per kemasan (Rp)"
          value={priceText}
          onChange={(e) => setPriceText(e.target.value)}
          placeholder="Mis. 24.000"
          inputMode="decimal"
          required
        />

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Isi kemasan"
            value={qtyText}
            onChange={(e) => setQtyText(e.target.value)}
            placeholder="Mis. 1"
            inputMode="decimal"
            required
          />
          <div>
            <span className="mb-1 block text-[12px] font-medium text-muted">
              Satuan kemasan
            </span>
            <EditorialSelector
              sheetTitle="Pilih Satuan Kemasan"
              value={unit}
              leadingIcon={<Scale className="h-4 w-4" />}
              options={unitOptions.map((u) => ({
                value: u.symbol,
                label: u.label,
              }))}
              onChange={(u) => setUnit(u)}
            />
          </div>
        </div>
        {unitLocked ? (
          <p className="text-[11.5px] text-muted">
            Satuan dasar ({existing?.baseUnit}) terkunci karena bahan sudah
            dipakai pada resep. Anda tetap bisa mengubah kemasan dalam satuan
            sejenis.
          </p>
        ) : null}

        {unitCostPreview ? (
          <div className="flex items-center justify-between rounded-[8px] border border-accent/30 bg-accent-surface px-3.5 py-2.5 text-[13px]">
            <span className="text-muted">Harga per satuan dasar</span>
            <span className="font-medium text-accent">{unitCostPreview}</span>
          </div>
        ) : null}

        <TextField
          label="Tanggal beli"
          type="date"
          value={purchasedAt}
          onChange={(e) => setPurchasedAt(e.target.value)}
        />

        <CollapsibleOptions
          title="Opsi tambahan (opsional)"
          subtitle="Susut bahan (%), status data, dan catatan sumber"
        >
          <TextField
            label="Susut bahan (%)"
            value={wasteText}
            onChange={(e) => setWasteText(e.target.value)}
            placeholder="0"
            suffix="%"
            inputMode="decimal"
            helperText="Persentase penyusutan bahan (mis. es mencair atau tumpah saat meracik). Default 0%."
          />

          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-muted">
              Status data
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsEstimate(false)}
                className={`min-h-[42px] rounded-[6px] border text-[13px] font-medium ${
                  !isEstimate
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-background text-ink"
                }`}
              >
                Aktual (Nota)
              </button>
              <button
                type="button"
                onClick={() => setIsEstimate(true)}
                className={`min-h-[42px] rounded-[6px] border text-[13px] font-medium ${
                  isEstimate
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-background text-ink"
                }`}
              >
                Estimasi
              </button>
            </div>
          </div>

          <TextField
            label="Catatan sumber"
            value={sourceNote}
            onChange={(e) => setSourceNote(e.target.value)}
            placeholder="Mis. Nota Supplier / Perkiraan awal"
          />
        </CollapsibleOptions>

        {error ? (
          <AppErrorView message={error.message} actionHint={error.actionHint} />
        ) : null}

        <PrimaryButton type="submit" loading={saving}>
          {isEdit ? "Simpan Perubahan" : "Simpan Bahan Baku"}
        </PrimaryButton>
      </form>

      {quickCatOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setQuickCatOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-[10px] border border-line bg-background p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-medium text-ink">
              Kategori Bahan Baru
            </h3>
            <div className="mt-3">
              <TextField
                label="Nama kategori"
                value={quickCatName}
                onChange={(e) => setQuickCatName(e.target.value)}
                placeholder="Mis. Sirup & Topping"
                autoFocus
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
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

export function IngredientForm({ ingredientId }: { ingredientId?: string }) {
  const { activeWorkspace } = useWorkspace();
  const wsId = activeWorkspace?.id ?? "";
  const isEdit = Boolean(ingredientId);

  const categoriesQ = useQuery({
    queryKey: ["ingredient-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredientCategories(createClient(), wsId),
  });

  const existingQ = useQuery({
    queryKey: ["ingredient", ingredientId],
    enabled: isEdit && Boolean(ingredientId),
    queryFn: () => getIngredient(createClient(), ingredientId!),
  });

  const usedInRecipesQ = useQuery({
    queryKey: ["ingredient-used", ingredientId],
    enabled: isEdit && Boolean(ingredientId),
    queryFn: () => isIngredientUsedInRecipes(createClient(), ingredientId!),
  });

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title={isEdit ? "Ubah Bahan Baku" : "Tambah Bahan Baku"}
        fallbackHref={AppRoutes.bahan}
      />

      <main className="mx-auto max-w-2xl px-5 py-5">
        {isEdit && existingQ.isLoading ? (
          <AppLoadingView message="Memuat data bahan..." />
        ) : (
          <IngredientFormInner
            key={existingQ.data?.id ?? "new"}
            wsId={wsId}
            categories={categoriesQ.data ?? []}
            existing={existingQ.data ?? null}
            usedInRecipes={Boolean(usedInRecipesQ.data)}
          />
        )}
      </main>
    </div>
  );
}

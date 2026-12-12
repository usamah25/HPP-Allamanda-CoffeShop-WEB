"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Package, Scale, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { computeDisplayUnitCost, DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  todaySql,
  tryParseIndonesianNumber,
} from "@/lib/formatters";
import {
  convertToBaseUnit,
  resolveEffectiveInputUnit,
  unitsForBaseUnit,
  type InputUnit,
} from "@/lib/units";
import { mapAppError, type AppFailure } from "@/lib/errors";
import {
  recordIngredientPurchase,
  type Ingredient,
} from "@/lib/repositories/ingredients";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppErrorView,
  CollapsibleOptions,
  PrimaryButton,
  TextField,
} from "@/components/ui/primitives";

interface RecordPurchaseModalProps {
  open: boolean;
  ingredients: Ingredient[];
  initialIngredientId?: string;
  onClose: () => void;
}

export function RecordPurchaseModal({
  open,
  ingredients,
  initialIngredientId,
  onClose,
}: RecordPurchaseModalProps) {
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const activeIngredients = useMemo(
    () => ingredients.filter((i) => !i.isArchived),
    [ingredients],
  );

  const defaultIng = useMemo(
    () =>
      activeIngredients.find((i) => i.id === initialIngredientId) ??
      activeIngredients[0] ??
      null,
    [activeIngredients, initialIngredientId],
  );

  const [ingredientId, setIngredientId] = useState<string>(
    defaultIng?.id ?? "",
  );
  const selectedIngredient =
    activeIngredients.find((i) => i.id === ingredientId) ?? defaultIng;

  const [unit, setUnit] = useState<InputUnit>(() =>
    selectedIngredient
      ? resolveEffectiveInputUnit(
          selectedIngredient.baseUnit,
          selectedIngredient.purchaseUnitInput,
        )
      : "kg",
  );
  const [qtyText, setQtyText] = useState("1");
  const [priceText, setPriceText] = useState("");
  const [purchasedAt, setPurchasedAt] = useState(() => todaySql());
  const [sourceNote, setSourceNote] = useState("");
  const [isEstimate, setIsEstimate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  if (!open) return null;

  const compatibleUnits = selectedIngredient
    ? unitsForBaseUnit(selectedIngredient.baseUnit)
    : [];
  const effectiveUnit: InputUnit = compatibleUnits.some((u) => u.symbol === unit)
    ? unit
    : (compatibleUnits[0]?.symbol ?? "g");

  const parsedQty = tryParseIndonesianNumber(qtyText);
  const parsedPrice = tryParseIndonesianNumber(priceText);
  let unitCostPreview: string | null = null;
  if (
    selectedIngredient &&
    parsedQty &&
    parsedQty.gt(DECIMAL_ZERO) &&
    parsedPrice &&
    parsedPrice.gte(DECIMAL_ZERO)
  ) {
    try {
      const conv = convertToBaseUnit(parsedQty, effectiveUnit);
      const perBase = computeDisplayUnitCost(parsedPrice, conv.quantityBase);
      unitCostPreview = `${formatRupiah(perBase, 2)} / ${conv.baseUnit}`;
    } catch {
      unitCostPreview = null;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspace || !selectedIngredient) return;
    const qty = tryParseIndonesianNumber(qtyText);
    const total = tryParseIndonesianNumber(priceText);
    if (!qty || qty.lte(DECIMAL_ZERO)) {
      setError(mapAppError(new Error("Jumlah pembelian harus lebih dari 0.")));
      return;
    }
    if (!total || total.lt(DECIMAL_ZERO)) {
      setError(mapAppError(new Error("Total harga pembelian tidak valid.")));
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await recordIngredientPurchase(createClient(), activeWorkspace.id, {
        ingredientId: selectedIngredient.id,
        qtyInput: qty,
        unitInput: effectiveUnit,
        totalPrice: total,
        purchasedAt,
        isEstimate,
        sourceNote: sourceNote.trim() || "Pembelian bahan baku",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient-price-history"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredient-purchases"] }),
        queryClient.invalidateQueries({
          queryKey: ["ingredient-purchase-summary"],
        }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);
      showToast(
        `Pembelian ${selectedIngredient.name} (${formatDecimal(qty)} ${effectiveUnit}) dicatat.`,
        "success",
      );
      setPriceText("");
      setSourceNote("");
      onClose();
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Catat Pembelian Bahan"
        className="flex max-h-[90vh] w-full flex-col rounded-t-[14px] border border-line bg-background shadow-xl sm:max-w-lg sm:rounded-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[17px] font-medium text-ink">
              Catat Pembelian Bahan
            </h2>
            <p className="text-[12px] text-muted">
              Harga pembelian terbaru otomatis memperbarui harga bahan untuk HPP
              dan terpisah dari biaya operasional.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-muted hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto p-5"
        >
          <EditorialSelector
            label="Bahan baku"
            sheetTitle="Pilih Bahan Baku"
            value={selectedIngredient?.id ?? null}
            leadingIcon={<Package className="h-4 w-4" />}
            options={activeIngredients.map((ing) => ({
              value: ing.id,
              label: ing.name,
              subtitle: `${formatRupiah(ing.unitCostPerBase, 2)} / ${ing.baseUnit}`,
              badge: ing.categoryName ?? undefined,
            }))}
            onChange={(id) => {
              setIngredientId(id);
              const next = activeIngredients.find((i) => i.id === id);
              if (next) {
                setUnit(
                  resolveEffectiveInputUnit(
                    next.baseUnit,
                    next.purchaseUnitInput,
                  ),
                );
              }
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Jumlah beli"
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
              placeholder="Mis. 2"
              inputMode="decimal"
            />
            <div>
              <span className="mb-1 block text-[12px] font-medium text-muted">
                Satuan
              </span>
              <EditorialSelector
                sheetTitle="Pilih Satuan"
                value={effectiveUnit}
                leadingIcon={<Scale className="h-4 w-4" />}
                options={compatibleUnits.map((u) => ({
                  value: u.symbol,
                  label: u.label,
                }))}
                onChange={(u) => setUnit(u)}
              />
            </div>
          </div>

          <TextField
            label="Total harga beli (Rp)"
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            placeholder="Mis. 48.000"
            inputMode="decimal"
          />

          {unitCostPreview ? (
            <div className="flex items-center justify-between rounded-[8px] border border-accent/30 bg-accent-surface px-3.5 py-2.5 text-[13px]">
              <span className="text-muted">Harga per satuan dasar</span>
              <span className="font-medium text-accent">{unitCostPreview}</span>
            </div>
          ) : null}

          <TextField
            label="Tanggal pembelian"
            type="date"
            value={purchasedAt}
            onChange={(e) => setPurchasedAt(e.target.value)}
          />

          <TextField
            label="Catatan / toko (opsional)"
            value={sourceNote}
            onChange={(e) => setSourceNote(e.target.value)}
            placeholder="Mis. Nota Supplier Susu"
          />

          <CollapsibleOptions title="Opsi tambahan (opsional)">
            <label className="flex items-center gap-2.5 text-[13px] text-ink">
              <input
                type="checkbox"
                checked={isEstimate}
                onChange={(e) => setIsEstimate(e.target.checked)}
                className="h-4 w-4 accent-[#F26A1B]"
              />
              <span>Tandai sebagai harga estimasi (bukan nota aktual)</span>
            </label>
          </CollapsibleOptions>

          {error ? (
            <AppErrorView
              message={error.message}
              actionHint={error.actionHint}
            />
          ) : null}

          <PrimaryButton type="submit" loading={saving}>
            Simpan Pembelian Bahan
          </PrimaryButton>
        </form>
      </div>
    </div>
  );
}

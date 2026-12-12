"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Package, Plus, Scale, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DECIMAL_ZERO } from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  tryParseIndonesianNumber,
  wasteFractionToPercent,
} from "@/lib/formatters";
import { unitsForBaseUnit, type InputUnit } from "@/lib/units";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { listIngredients } from "@/lib/repositories/ingredients";
import {
  deleteRecipeItem,
  getRecipeMaterialBreakdown,
  upsertRecipeItem,
} from "@/lib/repositories/products";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

export default function RecipeEditorPage({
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

  const [selectedIngredientId, setSelectedIngredientId] = useState<string>("");
  const [qtyText, setQtyText] = useState("");
  const [unit, setUnit] = useState<InputUnit>("g");
  const [saving, setSaving] = useState(false);

  const breakdownQ = useQuery({
    queryKey: ["recipe-breakdown", id],
    queryFn: () => getRecipeMaterialBreakdown(createClient(), id),
  });

  const ingredientsQ = useQuery({
    queryKey: ["ingredients", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredients(createClient(), wsId, false),
  });

  const activeIngredients = useMemo(
    () => ingredientsQ.data ?? [],
    [ingredientsQ.data],
  );
  const selectedIng = activeIngredients.find(
    (i) => i.id === selectedIngredientId,
  );
  const compatibleUnits = selectedIng
    ? unitsForBaseUnit(selectedIng.baseUnit)
    : [];

  async function handleAddOrUpdate() {
    if (!wsId || !selectedIng) {
      showToast("Pilih bahan baku terlebih dahulu.", "error");
      return;
    }
    const qty = tryParseIndonesianNumber(qtyText);
    if (!qty || qty.lte(DECIMAL_ZERO)) {
      showToast("Takaran harus lebih dari 0.", "error");
      return;
    }
    setSaving(true);
    try {
      await upsertRecipeItem(createClient(), wsId, {
        productId: id,
        ingredientId: selectedIng.id,
        qtyInput: qty,
        inputUnit: unit,
        expectedBaseUnit: selectedIng.baseUnit,
      });
      setQtyText("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recipe-breakdown", id] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);
      showToast(`Takaran ${selectedIng.name} disimpan.`, "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(itemId: string) {
    setSaving(true);
    try {
      await deleteRecipeItem(createClient(), itemId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recipe-breakdown", id] }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
      ]);
      showToast("Bahan dihapus dari resep.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setSaving(false);
    }
  }

  const breakdown = breakdownQ.data;

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title={breakdown ? `Resep: ${breakdown.productName}` : "Editor Resep"}
        fallbackHref={AppRoutes.productDetail(id)}
      />

      <main className="mx-auto max-w-2xl space-y-5 px-5 py-5">
        <div className="rounded-[10px] border border-line bg-surface/60 p-4 space-y-3">
          <SectionMicroLabel>TAMBAH / PERBARUI TAKARAN BAHAN</SectionMicroLabel>
          <EditorialSelector
            label="Bahan baku"
            sheetTitle="Pilih Bahan Baku"
            value={selectedIngredientId || null}
            leadingIcon={<Package className="h-4 w-4" />}
            options={activeIngredients.map((ing) => ({
              value: ing.id,
              label: ing.name,
              subtitle: `${formatRupiah(ing.unitCostPerBase, 2)} / ${ing.baseUnit}`,
              badge: ing.categoryName ?? undefined,
            }))}
            onChange={(ingId) => {
              setSelectedIngredientId(ingId);
              const ing = activeIngredients.find((i) => i.id === ingId);
              if (ing) setUnit(ing.baseUnit);
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Takaran per batch"
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
              placeholder="Mis. 18"
              inputMode="decimal"
            />
            <div>
              <span className="mb-1 block text-[12px] font-medium text-muted">
                Satuan
              </span>
              <EditorialSelector
                sheetTitle="Pilih Satuan"
                value={unit}
                leadingIcon={<Scale className="h-4 w-4" />}
                disabled={!selectedIng}
                options={compatibleUnits.map((u) => ({
                  value: u.symbol,
                  label: u.label,
                }))}
                onChange={(u) => setUnit(u)}
              />
            </div>
          </div>

          <PrimaryButton
            loading={saving}
            icon={<Plus className="h-4 w-4" />}
            onClick={() => void handleAddOrUpdate()}
          >
            Simpan Bahan ke Resep
          </PrimaryButton>
        </div>

        {breakdownQ.isLoading ? (
          <AppLoadingView message="Menghitung pratinjau bahan..." />
        ) : breakdownQ.isError ? (
          <AppErrorView message={mapAppError(breakdownQ.error).message} />
        ) : !breakdown || breakdown.items.length === 0 ? (
          <AppEmptyView
            title="Resep masih kosong"
            description="Tambahkan bahan di atas untuk melihat rincian biaya bahan."
          />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-[10px] border border-accent/30 bg-accent-surface px-4 py-3">
              <div>
                <div className="text-[12px] text-muted">
                  Pratinjau biaya bahan / {breakdown.yieldLabel}
                </div>
                <div className="text-[11.5px] text-muted">
                  Total batch ({formatDecimal(breakdown.yieldQty)}{" "}
                  {breakdown.yieldLabel}): {formatRupiah(breakdown.materialTotal)}
                </div>
              </div>
              <div className="text-[20px] font-medium text-accent">
                {formatRupiah(breakdown.materialPerUnit)}
              </div>
            </div>

            <div className="divide-y divide-line rounded-[10px] border border-line px-4">
              {breakdown.items.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-ink">
                      {line.ingredientName}
                    </div>
                    <div className="text-[12px] text-muted">
                      {formatDecimal(line.qtyBase, 2)} {line.baseUnit}
                      {line.wastePct.gt(DECIMAL_ZERO)
                        ? ` · susut ${formatDecimal(wasteFractionToPercent(line.wastePct), 1)}%`
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium text-ink">
                      {formatRupiah(line.lineCost)}
                    </span>
                    <button
                      type="button"
                      aria-label="Hapus item"
                      disabled={saving}
                      onClick={() => void handleDelete(line.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] text-danger hover:bg-danger-surface"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <SecondaryButton
              icon={<Calculator className="h-4 w-4" />}
              onClick={() => router.push(AppRoutes.hppCalculation(id))}
            >
              Lanjut Hitung HPP
            </SecondaryButton>
          </div>
        )}
      </main>
    </div>
  );
}

"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ImagePlus,
  Package,
  Pencil,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  DECIMAL_ONE,
  DECIMAL_ZERO,
  type DecimalValue,
} from "@/lib/decimal";
import {
  formatDecimal,
  formatRupiah,
  tryParseIndonesianNumber,
  wasteFractionToPercent,
} from "@/lib/formatters";
import {
  convertToBaseUnit,
  unitsForBaseUnit,
  type BaseUnit,
  type InputUnit,
} from "@/lib/units";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { listIngredients, type Ingredient } from "@/lib/repositories/ingredients";
import {
  createProduct,
  DEFAULT_PRODUCT_CATEGORIES,
  deleteRecipeItem,
  getProduct,
  getProductSignedPhotoUrl,
  getRecipeMaterialBreakdown,
  listProducts,
  updateProduct,
  upsertRecipeItem,
  type Product,
  type RecipeMaterialBreakdown,
} from "@/lib/repositories/products";
import { useToast, useWorkspace } from "@/components/providers";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AppErrorView,
  AppLoadingView,
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

interface DraftRecipeRow {
  existingItemId?: string;
  ingredientId: string;
  qtyBase: DecimalValue;
  baseUnit: BaseUnit;
}

function calcLinePreviewCost(
  qtyBase: DecimalValue,
  ing: Ingredient | undefined,
): DecimalValue {
  if (!ing || ing.purchaseQtyBase.lte(DECIMAL_ZERO)) return DECIMAL_ZERO;
  const denom = DECIMAL_ONE.minus(ing.wastePct);
  if (denom.lte(DECIMAL_ZERO)) return DECIMAL_ZERO;
  const effectiveQty = qtyBase.div(denom);
  return effectiveQty.mul(ing.purchasePrice).div(ing.purchaseQtyBase);
}

interface ProductFormInnerProps {
  wsId: string;
  allProducts: Product[];
  allIngredients: Ingredient[];
  existing: Product | null;
  initialBreakdown: RecipeMaterialBreakdown | null;
  existingPhotoUrl: string | null;
}

function ProductFormInner({
  wsId,
  allProducts,
  allIngredients,
  existing,
  initialBreakdown,
  existingPhotoUrl,
}: ProductFormInnerProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(existing);

  const [name, setName] = useState(() => existing?.name ?? "");
  const [category, setCategory] = useState<string>(
    () => existing?.category ?? (existing ? "" : "Kopi"),
  );
  const [yieldQtyText, setYieldQtyText] = useState(() =>
    existing ? formatDecimal(existing.yieldQty, 2) : "1",
  );
  const [yieldLabel, setYieldLabel] = useState(
    () => existing?.yieldLabel ?? "gelas",
  );
  const [description, setDescription] = useState(
    () => existing?.description ?? "",
  );
  const [isActive] = useState(() => existing?.isActive ?? true);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [localPhotoPreviewUrl, setLocalPhotoPreviewUrl] = useState<
    string | null
  >(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  // Inline recipe rows initialized directly from breakdown
  const [draftRows, setDraftRows] = useState<DraftRecipeRow[]>(() =>
    (initialBreakdown?.items ?? []).map((item) => ({
      existingItemId: item.id,
      ingredientId: item.ingredientId,
      qtyBase: item.qtyBase,
      baseUnit: item.baseUnit,
    })),
  );
  const [deletedItemIds, setDeletedItemIds] = useState<string[]>([]);
  const [lineModalOpen, setLineModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [lineIngredientId, setLineIngredientId] = useState<string>("");
  const [lineQtyText, setLineQtyText] = useState("");
  const [lineUnit, setLineUnit] = useState<InputUnit>("g");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  const photoPreviewUrl = removePhoto
    ? null
    : (localPhotoPreviewUrl ?? existingPhotoUrl);

  const ingredientsById = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const ing of allIngredients) map.set(ing.id, ing);
    return map;
  }, [allIngredients]);

  const activeIngredients = useMemo(
    () => allIngredients.filter((i) => !i.isArchived),
    [allIngredients],
  );

  const categorySuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_PRODUCT_CATEGORIES);
    for (const p of allProducts) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set);
  }, [allProducts]);

  const totalMaterialBatch = useMemo(
    () =>
      draftRows.reduce(
        (sum, row) =>
          sum.plus(
            calcLinePreviewCost(
              row.qtyBase,
              ingredientsById.get(row.ingredientId),
            ),
          ),
        DECIMAL_ZERO,
      ),
    [draftRows, ingredientsById],
  );

  const parsedYield = tryParseIndonesianNumber(yieldQtyText);
  const previewPerUnit =
    parsedYield && parsedYield.gt(DECIMAL_ZERO)
      ? totalMaterialBatch.div(parsedYield)
      : totalMaterialBatch;

  function openAddLine() {
    const usedIds = new Set(draftRows.map((r) => r.ingredientId));
    const firstUnused =
      activeIngredients.find((i) => !usedIds.has(i.id)) ?? activeIngredients[0];
    setEditingIndex(null);
    setLineIngredientId(firstUnused?.id ?? "");
    setLineUnit(firstUnused?.baseUnit ?? "g");
    setLineQtyText("");
    setLineModalOpen(true);
  }

  function openEditLine(index: number) {
    const row = draftRows[index];
    setEditingIndex(index);
    setLineIngredientId(row.ingredientId);
    setLineUnit(row.baseUnit);
    setLineQtyText(formatDecimal(row.qtyBase, 2));
    setLineModalOpen(true);
  }

  function handleSaveLine() {
    const ing = ingredientsById.get(lineIngredientId);
    const qty = tryParseIndonesianNumber(lineQtyText);
    if (!ing) {
      showToast("Pilih bahan baku terlebih dahulu.", "error");
      return;
    }
    if (!qty || qty.lte(DECIMAL_ZERO)) {
      showToast("Takaran harus lebih besar dari nol.", "error");
      return;
    }
    const conv = convertToBaseUnit(qty, lineUnit);
    if (conv.baseUnit !== ing.baseUnit) {
      showToast(
        "Satuan takaran tidak cocok dengan satuan dasar bahan.",
        "error",
      );
      return;
    }
    setDraftRows((prev) => {
      const next = [...prev];
      const existingAtSameIng = next.findIndex(
        (r, i) => r.ingredientId === ing.id && i !== editingIndex,
      );
      if (editingIndex !== null) {
        next[editingIndex] = {
          ...next[editingIndex],
          ingredientId: ing.id,
          qtyBase: conv.quantityBase,
          baseUnit: ing.baseUnit,
        };
      } else if (existingAtSameIng >= 0) {
        next[existingAtSameIng] = {
          ...next[existingAtSameIng],
          qtyBase: conv.quantityBase,
          baseUnit: ing.baseUnit,
        };
      } else {
        next.push({
          ingredientId: ing.id,
          qtyBase: conv.quantityBase,
          baseUnit: ing.baseUnit,
        });
      }
      return next;
    });
    setLineModalOpen(false);
  }

  function handleRemoveLine(index: number) {
    const target = draftRows[index];
    if (target?.existingItemId) {
      setDeletedItemIds((prev) => [...prev, target.existingItemId!]);
    }
    setDraftRows((prev) => prev.filter((_, i) => i !== index));
  }

  async function persist(goToCalculate: boolean) {
    if (!wsId) return;
    const yieldQty = tryParseIndonesianNumber(yieldQtyText);
    if (!yieldQty || yieldQty.lte(DECIMAL_ZERO)) {
      setError(
        mapAppError(new Error("Hasil per batch harus lebih besar dari nol.")),
      );
      return;
    }
    setError(null);
    setSaving(true);
    const supabase = createClient();
    try {
      const input = {
        name,
        category: category.trim() || null,
        description: description.trim() || null,
        isActive,
        yieldQty,
        yieldLabel,
      };
      const res = existing
        ? await updateProduct(supabase, existing.id, input, {
            photoFile,
            removePhoto,
          })
        : await createProduct(supabase, wsId, input, photoFile);

      const savedId = res.product.id;

      for (const delId of deletedItemIds) {
        await deleteRecipeItem(supabase, delId);
      }
      for (const row of draftRows) {
        await upsertRecipeItem(supabase, wsId, {
          productId: savedId,
          ingredientId: row.ingredientId,
          qtyInput: row.qtyBase,
          inputUnit: row.baseUnit,
          expectedBaseUnit: row.baseUnit,
        });
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["product", savedId] }),
        queryClient.invalidateQueries({
          queryKey: ["recipe-breakdown", savedId],
        }),
        queryClient.invalidateQueries({ queryKey: ["hpp-calculate"] }),
        queryClient.invalidateQueries({ queryKey: ["data-readiness"] }),
      ]);

      if (res.photoError) {
        showToast(
          `Menu disimpan, namun foto gagal diunggah: ${res.photoError.message}`,
          "error",
        );
      } else {
        showToast(
          isEdit ? "Menu & resep diperbarui." : "Menu baru berhasil disimpan.",
          "success",
        );
      }

      if (goToCalculate) {
        router.replace(AppRoutes.hppCalculation(savedId));
      } else {
        router.replace(AppRoutes.productDetail(savedId));
      }
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void persist(false);
  }

  const selectedLineIngredient = ingredientsById.get(lineIngredientId);
  const lineUnits = selectedLineIngredient
    ? unitsForBaseUnit(selectedLineIngredient.baseUnit)
    : [];

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Nama menu"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Mis. Es Kopi Gula Aren atau Cireng Bumbu Rujak"
          required
        />

        <div>
          <TextField
            label="Kategori produk"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Mis. Kopi, Non-Kopi, Makanan"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {categorySuggestions.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-[6px] border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  category.trim() === cat
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-surface text-ink hover:border-ink/40"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Hasil per batch"
            value={yieldQtyText}
            onChange={(e) => setYieldQtyText(e.target.value)}
            placeholder="1"
            inputMode="decimal"
            required
          />
          <TextField
            label="Satuan hasil"
            value={yieldLabel}
            onChange={(e) => setYieldLabel(e.target.value)}
            placeholder="gelas / porsi"
            required
          />
        </div>
        <p className="-mt-2 text-[11.5px] text-muted">
          Mendukung angka pecahan atau batch besar (mis. 1 gelas, 10 botol, atau
          1 porsi).
        </p>

        {/* Embedded Inline Recipe Builder matching 07-form-menu-resep.png */}
        <div className="rounded-[12px] border border-line bg-surface/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-accent" />
              <span className="text-[14.5px] font-medium text-ink">
                Resep &amp; Komposisi Bahan
              </span>
            </div>
            <StatusBadge tone="accent">{draftRows.length} bahan</StatusBadge>
          </div>
          <p className="mt-1 text-[12px] text-muted">
            Langsung isi takaran bahan menu (mis. kopi 18 g, susu 120 ml, atau
            cireng 150 g). Harga terhubung otomatis ke tab Bahan.
          </p>

          {draftRows.length > 0 ? (
            <div className="mt-3 divide-y divide-line rounded-[10px] border border-line bg-background">
              {draftRows.map((row, idx) => {
                const ing = ingredientsById.get(row.ingredientId);
                const cost = calcLinePreviewCost(row.qtyBase, ing);
                const wastePct = ing
                  ? wasteFractionToPercent(ing.wastePct)
                  : DECIMAL_ZERO;
                return (
                  <div
                    key={`${row.ingredientId}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium text-ink">
                        {ing?.name ?? "Bahan"}
                      </div>
                      <div className="text-[12px] text-muted">
                        {formatDecimal(row.qtyBase, 2)} {row.baseUnit}
                        {wastePct.gt(DECIMAL_ZERO)
                          ? ` · susut ${formatDecimal(wastePct, 1)}%`
                          : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[13.5px] font-medium text-ink">
                        {formatRupiah(cost)}
                      </span>
                      <button
                        type="button"
                        aria-label="Ubah takaran"
                        onClick={() => openEditLine(idx)}
                        className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus bahan"
                        onClick={() => handleRemoveLine(idx)}
                        className="flex h-8 w-8 items-center justify-center rounded-[6px] text-danger hover:bg-danger-surface"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="mt-3 flex items-center justify-between text-[13.5px]">
            <span className="text-muted">
              Pratinjau bahan / {yieldLabel.trim() || "unit"}
            </span>
            <span className="font-medium text-accent">
              {formatRupiah(previewPerUnit)}
            </span>
          </div>

          <div className="mt-3">
            <SecondaryButton
              icon={<Plus className="h-4 w-4" />}
              disabled={activeIngredients.length === 0}
              onClick={openAddLine}
            >
              {draftRows.length > 0 ? "Tambah Bahan Lain" : "Tambah Bahan"}
            </SecondaryButton>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium text-muted">
            Deskripsi (opsional)
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Catatan singkat varian atau penyajian..."
            className="w-full rounded-[8px] border border-line bg-background px-3 py-2 text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
          />
        </div>

        {/* Optional photo upload */}
        <div className="rounded-[10px] border border-line bg-surface/50 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {photoPreviewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoPreviewUrl}
                  alt="Pratinjau menu"
                  className="h-12 w-12 rounded-[8px] border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-[8px] border border-line bg-background text-muted">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}
              <div>
                <div className="text-[13px] font-medium text-ink">
                  Foto menu (opsional)
                </div>
                <div className="text-[11.5px] text-muted">
                  Otomatis dikompresi ≤ 200 KB WebP/JPEG
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-[5px] border border-ink bg-background px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface">
                Pilih Foto
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setPhotoFile(f);
                    setRemovePhoto(false);
                    setLocalPhotoPreviewUrl(URL.createObjectURL(f));
                  }}
                />
              </label>
              {photoPreviewUrl ? (
                <button
                  type="button"
                  aria-label="Hapus foto"
                  onClick={() => {
                    setPhotoFile(null);
                    setRemovePhoto(true);
                    setLocalPhotoPreviewUrl(null);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[6px] text-danger hover:bg-danger-surface"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {error ? (
          <AppErrorView message={error.message} actionHint={error.actionHint} />
        ) : null}

        <div className="space-y-2 pt-1">
          <PrimaryButton type="submit" loading={saving}>
            {isEdit ? "Simpan Perubahan" : "Simpan Menu"}
          </PrimaryButton>
          <SecondaryButton
            disabled={saving}
            onClick={() => void persist(true)}
          >
            Simpan &amp; Hitung HPP
          </SecondaryButton>
        </div>
      </form>

      {lineModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onClick={() => setLineModalOpen(false)}
        >
          <div
            className="w-full rounded-t-[14px] border border-line bg-background p-5 shadow-xl sm:max-w-md sm:rounded-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-medium text-ink">
                {editingIndex !== null
                  ? "Ubah Takaran Bahan"
                  : "Tambah Bahan ke Resep"}
              </h3>
              <button
                type="button"
                onClick={() => setLineModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <EditorialSelector
                label="Bahan baku"
                sheetTitle="Pilih Bahan Baku"
                value={lineIngredientId || null}
                leadingIcon={<Package className="h-4 w-4" />}
                options={activeIngredients.map((ing) => ({
                  value: ing.id,
                  label: ing.name,
                  subtitle: `${formatRupiah(ing.unitCostPerBase, 2)} / ${ing.baseUnit}`,
                  badge: ing.categoryName ?? undefined,
                }))}
                onChange={(id) => {
                  setLineIngredientId(id);
                  const next = ingredientsById.get(id);
                  if (next) setLineUnit(next.baseUnit);
                }}
              />

              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Takaran"
                  value={lineQtyText}
                  onChange={(e) => setLineQtyText(e.target.value)}
                  placeholder="Mis. 18"
                  inputMode="decimal"
                  autoFocus
                />
                <div>
                  <span className="mb-1 block text-[12px] font-medium text-muted">
                    Satuan
                  </span>
                  <EditorialSelector
                    sheetTitle="Pilih Satuan"
                    value={lineUnit}
                    leadingIcon={<Scale className="h-4 w-4" />}
                    options={lineUnits.map((u) => ({
                      value: u.symbol,
                      label: u.label,
                    }))}
                    onChange={(u) => setLineUnit(u)}
                  />
                </div>
              </div>

              <PrimaryButton onClick={handleSaveLine}>
                Terapkan ke Resep
              </PrimaryButton>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function ProductForm({ productId }: { productId?: string }) {
  const { activeWorkspace } = useWorkspace();
  const wsId = activeWorkspace?.id ?? "";
  const isEdit = Boolean(productId);

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const ingredientsQ = useQuery({
    queryKey: ["ingredients", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredients(createClient(), wsId, true),
  });

  const existingQ = useQuery({
    queryKey: ["product", productId],
    enabled: isEdit && Boolean(productId),
    queryFn: () => getProduct(createClient(), productId!),
  });

  const breakdownQ = useQuery({
    queryKey: ["recipe-breakdown", productId],
    enabled: isEdit && Boolean(productId),
    queryFn: () => getRecipeMaterialBreakdown(createClient(), productId!),
  });

  const photoPath = existingQ.data?.photoPath ?? null;
  const photoUrlQ = useQuery({
    queryKey: ["product-photo-url", photoPath],
    enabled: Boolean(photoPath),
    queryFn: () => getProductSignedPhotoUrl(createClient(), photoPath!),
  });

  const loading = isEdit && (existingQ.isLoading || breakdownQ.isLoading);

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title={isEdit ? "Ubah Menu" : "Tambah Menu"}
        fallbackHref={AppRoutes.resep}
      />

      <main className="mx-auto max-w-2xl px-5 py-5">
        {loading ? (
          <AppLoadingView message="Memuat menu & resep..." />
        ) : (
          <ProductFormInner
            key={
              existingQ.data
                ? `${existingQ.data.id}-${breakdownQ.data?.items.length ?? 0}`
                : "new"
            }
            wsId={wsId}
            allProducts={productsQ.data ?? []}
            allIngredients={ingredientsQ.data ?? []}
            existing={existingQ.data ?? null}
            initialBreakdown={breakdownQ.data ?? null}
            existingPhotoUrl={photoUrlQ.data ?? null}
          />
        )}
      </main>
    </div>
  );
}

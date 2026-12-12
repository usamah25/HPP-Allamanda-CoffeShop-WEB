import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DECIMAL_ZERO,
  parseDecimal,
  parseStrictDecimal,
  type DecimalValue,
} from "@/lib/decimal";
import { AppFailure, mapAppError } from "@/lib/errors";
import { compressImageForUpload } from "@/lib/image-compressor";
import {
  convertToBaseUnit,
  parseBaseUnit,
  type BaseUnit,
  type InputUnit,
} from "@/lib/units";

export const DEFAULT_PRODUCT_CATEGORIES = [
  "Kopi",
  "Non-Kopi",
  "Makanan",
] as const;

export interface Product {
  id: string;
  workspaceId: string;
  name: string;
  category: string | null;
  description: string | null;
  photoPath: string | null;
  isActive: boolean;
  yieldQty: DecimalValue;
  yieldLabel: string;
  createdAt: string;
}

export interface ProductInput {
  name: string;
  category?: string | null;
  description?: string | null;
  isActive: boolean;
  yieldQty: DecimalValue;
  yieldLabel: string;
}

export interface RecipeLineCost {
  id: string;
  ingredientId: string;
  ingredientName: string;
  qtyBase: DecimalValue;
  baseUnit: BaseUnit;
  wastePct: DecimalValue;
  unitCost: DecimalValue;
  lineCost: DecimalValue;
  isEstimate: boolean;
  isArchived: boolean;
}

export interface RecipeMaterialBreakdown {
  isPreview: boolean;
  productId: string;
  productName: string;
  yieldQty: DecimalValue;
  yieldLabel: string;
  items: RecipeLineCost[];
  materialTotal: DecimalValue;
  materialPerUnit: DecimalValue;
}

const PRODUCT_SELECT =
  "id, workspace_id, name, category, description, photo_path, is_active, " +
  "yield_qty, yield_label, created_at";

const PHOTO_BUCKET = "product-photos";

function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    category: row.category ? String(row.category) : null,
    description: row.description ? String(row.description) : null,
    photoPath: row.photo_path ? String(row.photo_path) : null,
    isActive: Boolean(row.is_active),
    yieldQty: parseDecimal(row.yield_qty),
    yieldLabel: String(row.yield_label),
    createdAt: String(row.created_at),
  };
}

function buildProductPayload(input: ProductInput): Record<string, unknown> {
  const name = input.name.trim();
  if (!name) throw new AppFailure("validation", "Nama menu wajib diisi.");
  if (input.yieldQty.lte(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Hasil per batch harus lebih besar dari nol.",
    );
  }
  const yieldLabel = input.yieldLabel.trim();
  if (!yieldLabel) {
    throw new AppFailure(
      "validation",
      "Satuan hasil per batch wajib diisi.",
    );
  }
  const category = input.category?.trim() || null;
  const description = input.description?.trim() || null;
  return {
    name,
    category,
    description,
    is_active: input.isActive,
    yield_qty: input.yieldQty.toString(),
    yield_label: yieldLabel,
  };
}

export async function listProducts(
  client: SupabaseClient,
  workspaceId: string,
): Promise<Product[]> {
  try {
    const { data, error } = await client
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("workspace_id", workspaceId)
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapProductRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getProduct(
  client: SupabaseClient,
  id: string,
): Promise<Product | null> {
  try {
    const { data, error } = await client
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data
      ? mapProductRow(data as unknown as Record<string, unknown>)
      : null;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function hasProductCalculationHistory(
  client: SupabaseClient,
  productId: string,
): Promise<boolean> {
  try {
    const { data, error } = await client
      .from("calculations")
      .select("id")
      .eq("product_id", productId)
      .limit(1);
    if (error) throw error;
    return (data ?? []).length > 0;
  } catch (error) {
    throw mapAppError(error);
  }
}

async function attachProductPhoto(
  client: SupabaseClient,
  product: Product,
  rawFile: File,
  oldPhotoPath: string | null,
): Promise<{ product: Product; photoError?: AppFailure }> {
  try {
    const compressed = await compressImageForUpload(rawFile);
    const uid = crypto.randomUUID();
    const newPath = `${product.workspaceId}/${product.id}_${uid}.${compressed.extension}`;
    const { error: upErr } = await client.storage
      .from(PHOTO_BUCKET)
      .upload(newPath, compressed.file, {
        contentType: compressed.contentType,
        upsert: false,
      });
    if (upErr) throw upErr;

    const { data: updated, error: dbErr } = await client
      .from("products")
      .update({ photo_path: newPath })
      .eq("id", product.id)
      .select(PRODUCT_SELECT)
      .single();
    if (dbErr) {
      await client.storage.from(PHOTO_BUCKET).remove([newPath]).catch(() => {});
      throw dbErr;
    }

    if (oldPhotoPath && oldPhotoPath !== newPath) {
      await client.storage
        .from(PHOTO_BUCKET)
        .remove([oldPhotoPath])
        .catch(() => {});
    }
    return {
      product: mapProductRow(updated as unknown as Record<string, unknown>),
    };
  } catch (error) {
    return { product, photoError: mapAppError(error) };
  }
}

export async function createProduct(
  client: SupabaseClient,
  workspaceId: string,
  input: ProductInput,
  photoFile?: File | null,
): Promise<{ product: Product; photoError?: AppFailure }> {
  const payload = { ...buildProductPayload(input), workspace_id: workspaceId };
  let created: Product;
  try {
    const { data, error } = await client
      .from("products")
      .insert(payload)
      .select(PRODUCT_SELECT)
      .single();
    if (error) throw error;
    created = mapProductRow(data as unknown as Record<string, unknown>);
    await client.rpc("ensure_default_product_activity_usage", {
      p_workspace: created.workspaceId,
      p_product: created.id,
    });
  } catch (error) {
    throw mapAppError(error);
  }

  if (!photoFile) return { product: created };
  return attachProductPhoto(client, created, photoFile, null);
}

export async function updateProduct(
  client: SupabaseClient,
  id: string,
  input: ProductInput,
  opts?: { photoFile?: File | null; removePhoto?: boolean },
): Promise<{ product: Product; photoError?: AppFailure }> {
  const payload = buildProductPayload(input);
  let existing: Product | null;
  let saved: Product;
  try {
    existing = await getProduct(client, id);
    const { data, error } = await client
      .from("products")
      .update(payload)
      .eq("id", id)
      .select(PRODUCT_SELECT)
      .single();
    if (error) throw error;
    saved = mapProductRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }

  if (opts?.photoFile) {
    return attachProductPhoto(
      client,
      saved,
      opts.photoFile,
      existing?.photoPath ?? null,
    );
  }
  if (opts?.removePhoto && existing?.photoPath) {
    try {
      const { data, error } = await client
        .from("products")
        .update({ photo_path: null })
        .eq("id", id)
        .select(PRODUCT_SELECT)
        .single();
      if (error) throw error;
      await client.storage
        .from(PHOTO_BUCKET)
        .remove([existing.photoPath])
        .catch(() => {});
      return {
        product: mapProductRow(data as unknown as Record<string, unknown>),
      };
    } catch (error) {
      return { product: saved, photoError: mapAppError(error) };
    }
  }
  return { product: saved };
}

export async function setProductActive(
  client: SupabaseClient,
  id: string,
  isActive: boolean,
): Promise<Product> {
  try {
    const { data, error } = await client
      .from("products")
      .update({ is_active: isActive })
      .eq("id", id)
      .select(PRODUCT_SELECT)
      .single();
    if (error) throw error;
    return mapProductRow(data as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteProduct(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  try {
    const hasHistory = await hasProductCalculationHistory(client, id);
    if (hasHistory) {
      throw new AppFailure(
        "validation",
        "Menu yang sudah memiliki riwayat HPP tidak dapat dihapus permanen.",
        {
          actionHint:
            "Gunakan tombol Nonaktifkan Menu agar seluruh riwayat perhitungan tetap terjaga.",
        },
      );
    }
    const existing = await getProduct(client, id);
    const { error } = await client.from("products").delete().eq("id", id);
    if (error) throw error;
    if (existing?.photoPath) {
      await client.storage
        .from(PHOTO_BUCKET)
        .remove([existing.photoPath])
        .catch(() => {});
    }
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function getProductSignedPhotoUrl(
  client: SupabaseClient,
  photoPath: string,
): Promise<string | null> {
  if (!photoPath.trim()) return null;
  try {
    const { data, error } = await client.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(photoPath, 3600);
    if (error) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function getRecipeMaterialBreakdown(
  client: SupabaseClient,
  productId: string,
): Promise<RecipeMaterialBreakdown> {
  try {
    const { data, error } = await client.rpc("recipe_material_breakdown", {
      p_product: productId,
    });
    if (error) throw error;
    const json = (data ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(json.items) ? json.items : [];
    const items: RecipeLineCost[] = rawItems.map((entry) => {
      const r = entry as Record<string, unknown>;
      return {
        id: String(r.id),
        ingredientId: String(r.ingredient_id),
        ingredientName: String(r.ingredient_name),
        qtyBase: parseStrictDecimal(r.qty_base, "qty_base"),
        baseUnit: parseBaseUnit(String(r.base_unit)),
        wastePct: parseStrictDecimal(r.waste_pct, "waste_pct"),
        unitCost: parseStrictDecimal(r.unit_cost, "unit_cost"),
        lineCost: parseStrictDecimal(r.line_cost, "line_cost"),
        isEstimate: Boolean(r.is_estimate ?? true),
        isArchived: Boolean(r.is_archived ?? false),
      };
    });

    return {
      isPreview: Boolean(json.is_preview ?? true),
      productId: String(json.product_id),
      productName: String(json.product_name),
      yieldQty: parseStrictDecimal(json.yield_qty, "yield_qty"),
      yieldLabel: String(json.yield_label ?? "gelas"),
      items,
      materialTotal: parseStrictDecimal(json.material_total, "material_total"),
      materialPerUnit: parseStrictDecimal(
        json.material_per_unit,
        "material_per_unit",
      ),
    };
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function upsertRecipeItem(
  client: SupabaseClient,
  workspaceId: string,
  params: {
    productId: string;
    ingredientId: string;
    qtyInput: DecimalValue;
    inputUnit: InputUnit;
    expectedBaseUnit: BaseUnit;
  },
): Promise<void> {
  if (params.qtyInput.lte(DECIMAL_ZERO)) {
    throw new AppFailure(
      "validation",
      "Takaran bahan harus lebih besar dari nol.",
    );
  }
  const conv = convertToBaseUnit(params.qtyInput, params.inputUnit);
  if (conv.baseUnit !== params.expectedBaseUnit) {
    throw new AppFailure(
      "validation",
      `Satuan takaran (${params.inputUnit}) tidak cocok dengan satuan dasar bahan (${params.expectedBaseUnit}).`,
    );
  }
  try {
    const { error } = await client.from("recipe_items").upsert(
      {
        workspace_id: workspaceId,
        product_id: params.productId,
        ingredient_id: params.ingredientId,
        qty_base: conv.quantityBase.toString(),
      },
      { onConflict: "product_id,ingredient_id" },
    );
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function deleteRecipeItem(
  client: SupabaseClient,
  recipeItemId: string,
): Promise<void> {
  try {
    const { error } = await client
      .from("recipe_items")
      .delete()
      .eq("id", recipeItemId);
    if (error) throw error;
  } catch (error) {
    throw mapAppError(error);
  }
}

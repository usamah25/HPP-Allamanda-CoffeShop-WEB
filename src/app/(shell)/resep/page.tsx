"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus, Search, UtensilsCrossed } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDecimal } from "@/lib/formatters";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  DEFAULT_PRODUCT_CATEGORIES,
  listProducts,
} from "@/lib/repositories/products";
import { useWorkspace } from "@/components/providers";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  PrimaryButton,
  StatusBadge,
} from "@/components/ui/primitives";

export default function ResepPage() {
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const wsId = activeWorkspace?.id ?? "";

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  const productsQ = useQuery({
    queryKey: ["products", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listProducts(createClient(), wsId),
  });

  const allProducts = useMemo(() => productsQ.data ?? [], [productsQ.data]);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_PRODUCT_CATEGORIES);
    for (const p of allProducts) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set);
  }, [allProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (!showInactive && !p.isActive) return false;
      if (selectedCategory && (p.category?.trim() ?? "") !== selectedCategory) {
        return false;
      }
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !(p.category?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [allProducts, search, selectedCategory, showInactive]);

  return (
    <div className="space-y-4">
      <div>
        <AccentTitle prefix="Menu & " accentWord="Resep" />
        <p className="mt-1 text-[12.5px] text-muted">
          Kelola menu kopi, non-kopi, dan makanan beserta komposisi bahan
          bakunya.
        </p>
      </div>

      <PrimaryButton
        icon={<Plus className="h-4 w-4" />}
        onClick={() => router.push(AppRoutes.productCreate)}
      >
        Tambah Menu
      </PrimaryButton>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama menu atau kategori..."
          className="min-h-[44px] w-full rounded-[8px] border border-line bg-background pl-10 pr-4 text-[13.5px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory(null)}
          className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
            selectedCategory === null
              ? "border-ink bg-ink text-background"
              : "border-line bg-surface text-ink hover:border-ink/40"
          }`}
        >
          Semua ({allProducts.filter((p) => showInactive || p.isActive).length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() =>
              setSelectedCategory(selectedCategory === cat ? null : cat)
            }
            className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
              selectedCategory === cat
                ? "border-ink bg-ink text-background"
                : "border-line bg-surface text-ink hover:border-ink/40"
            }`}
          >
            {cat}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowInactive((v) => !v)}
          className={`min-h-[36px] rounded-[6px] border px-3 text-[12.5px] font-medium transition-colors ${
            showInactive
              ? "border-accent bg-accent-surface text-accent"
              : "border-line bg-surface text-muted hover:text-ink"
          }`}
        >
          Tampilkan Nonaktif
        </button>
      </div>

      {productsQ.isLoading ? (
        <AppLoadingView message="Memuat daftar menu..." />
      ) : productsQ.isError ? (
        <AppErrorView
          message={mapAppError(productsQ.error).message}
          onRetry={() => void productsQ.refetch()}
        />
      ) : filtered.length === 0 ? (
        <AppEmptyView
          title="Belum ada menu pada kategori ini"
          description="Tambahkan menu kopi, non-kopi, atau makanan seperti Cireng beserta resep bahannya."
        />
      ) : (
        <div className="divide-y divide-line">
          {filtered.map((product) => (
            <Link
              key={product.id}
              href={AppRoutes.productDetail(product.id)}
              className="flex items-center justify-between gap-3 rounded-[6px] px-1 py-3.5 -mx-1 transition-colors hover:bg-surface/60"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border border-line bg-surface text-accent">
                  <UtensilsCrossed className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-medium text-ink">
                    {product.name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {product.category ? (
                      <StatusBadge>{product.category}</StatusBadge>
                    ) : null}
                    <span className="text-[12px] text-muted">
                      Hasil {formatDecimal(product.yieldQty)}{" "}
                      {product.yieldLabel}
                    </span>
                    {!product.isActive ? (
                      <StatusBadge tone="danger">Nonaktif</StatusBadge>
                    ) : null}
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

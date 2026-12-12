"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  createIngredientCategory,
  deleteIngredientCategory,
  listIngredientCategories,
  updateIngredientCategory,
  type IngredientCategory,
} from "@/lib/repositories/ingredients";
import { useToast, useWorkspace } from "@/components/providers";
import {
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
  PrimaryButton,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

export default function IngredientCategoriesPage() {
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<IngredientCategory | null>(null);
  const [editName, setEditName] = useState("");
  const [deleting, setDeleting] = useState<IngredientCategory | null>(null);
  const [busy, setBusy] = useState(false);

  const categoriesQ = useQuery({
    queryKey: ["ingredient-categories", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listIngredientCategories(createClient(), wsId),
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!wsId || !newName.trim()) return;
    setBusy(true);
    try {
      await createIngredientCategory(createClient(), wsId, newName);
      setNewName("");
      await queryClient.invalidateQueries({
        queryKey: ["ingredient-categories"],
      });
      showToast("Kategori bahan ditambahkan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate() {
    if (!editing || !editName.trim()) return;
    setBusy(true);
    try {
      await updateIngredientCategory(createClient(), editing.id, editName);
      setEditing(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ingredient-categories"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
      ]);
      showToast("Kategori bahan diperbarui.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteIngredientCategory(createClient(), deleting.id);
      setDeleting(null);
      await queryClient.invalidateQueries({
        queryKey: ["ingredient-categories"],
      });
      showToast("Kategori bahan dihapus.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Kategori Bahan" fallbackHref={AppRoutes.bahan} />

      <main className="mx-auto max-w-2xl space-y-5 px-5 py-5">
        <form onSubmit={handleCreate} className="space-y-3">
          <TextField
            label="Tambah kategori baru"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Mis. Kopi & Teh, Susu & Krimer, Kemasan"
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
        ) : (categoriesQ.data ?? []).length === 0 ? (
          <AppEmptyView title="Belum ada kategori bahan" />
        ) : (
          <div className="divide-y divide-line rounded-[10px] border border-line px-4">
            {(categoriesQ.data ?? []).map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                {editing?.id === cat.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="min-h-[38px] flex-1 rounded-[6px] border border-ink px-2.5 text-[14px]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUpdate()}
                      className="min-h-[38px] rounded-[5px] bg-ink px-3 text-[12.5px] font-medium text-background"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="min-h-[38px] px-2 text-[12.5px] text-muted"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-[14px] font-medium text-ink">
                      {cat.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Ubah kategori"
                        onClick={() => {
                          setEditing(cat);
                          setEditName(cat.name);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-[6px] text-muted hover:bg-surface hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus kategori"
                        onClick={() => setDeleting(cat)}
                        className="flex h-9 w-9 items-center justify-center rounded-[6px] text-muted hover:bg-danger-surface hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus kategori bahan?"
        description={`Hapus kategori "${deleting?.name ?? ""}"? Bahan yang memakai kategori ini akan tetap aman (menjadi tanpa kategori).`}
        confirmLabel="Hapus"
        danger
        loading={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

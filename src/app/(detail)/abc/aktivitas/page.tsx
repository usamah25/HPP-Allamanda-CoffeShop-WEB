"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAppError } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  deleteActivity,
  listActivities,
  saveActivity,
  type CostClass,
} from "@/lib/repositories/abc";
import { useToast, useWorkspace } from "@/components/providers";
import {
  AppLoadingView,
  PrimaryButton,
  StatusBadge,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

export default function ActivitiesPage() {
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? "";

  const [name, setName] = useState("");
  const [driverName, setDriverName] = useState("");
  const [costClass, setCostClass] = useState<CostClass>("overhead");
  const [busy, setBusy] = useState(false);

  const activitiesQ = useQuery({
    queryKey: ["activities", wsId],
    enabled: Boolean(wsId),
    queryFn: () => listActivities(createClient(), wsId),
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!wsId) return;
    setBusy(true);
    try {
      await saveActivity(createClient(), wsId, { name, costClass, driverName });
      setName("");
      setDriverName("");
      await queryClient.invalidateQueries({ queryKey: ["activities"] });
      showToast("Aktivitas ditambahkan.", "success");
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader title="Aktivitas Produksi" fallbackHref={AppRoutes.abc} />
      <main className="mx-auto max-w-3xl space-y-5 px-5 py-5">
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-[10px] border border-line bg-surface/60 p-4"
        >
          <TextField
            label="Nama aktivitas"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Peracikan Barista atau Dapur & Goreng"
            required
          />
          <TextField
            label="Satuan pemicu (driver)"
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            placeholder="Mis. menit kerja, shot espresso, menit dapur"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            {(["labor", "overhead"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCostClass(c)}
                className={`min-h-[42px] rounded-[6px] border text-[13px] font-medium ${
                  costClass === c
                    ? "border-ink bg-ink text-background"
                    : "border-line bg-background text-ink"
                }`}
              >
                {c === "labor" ? "Tenaga Kerja" : "Operasional / Overhead"}
              </button>
            ))}
          </div>
          <PrimaryButton
            type="submit"
            loading={busy}
            icon={<Plus className="h-4 w-4" />}
          >
            Tambah Aktivitas
          </PrimaryButton>
        </form>

        {activitiesQ.isLoading ? (
          <AppLoadingView />
        ) : (
          <div className="divide-y divide-line rounded-[10px] border border-line px-4">
            {(activitiesQ.data ?? []).map((act) => (
              <div
                key={act.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="text-[14px] font-medium text-ink">
                    {act.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[12px] text-muted">
                    <span>Driver: {act.driverName}</span>
                    <StatusBadge
                      tone={act.costClass === "labor" ? "accent" : "neutral"}
                    >
                      {act.costClass === "labor" ? "Tenaga Kerja" : "Overhead"}
                    </StatusBadge>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Hapus aktivitas"
                  onClick={async () => {
                    try {
                      await deleteActivity(createClient(), act.id);
                      await queryClient.invalidateQueries({
                        queryKey: ["activities"],
                      });
                      showToast("Aktivitas dihapus.", "success");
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

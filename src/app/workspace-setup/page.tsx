"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { createWorkspaceWithInitialData } from "@/lib/repositories/workspace";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AccentTitle,
  AppErrorView,
  PrimaryButton,
  SecondaryButton,
  TextField,
} from "@/components/ui/primitives";

export default function WorkspaceSetupPage() {
  const router = useRouter();
  const { refreshWorkspaces, signOut } = useWorkspace();
  const [name, setName] = useState("Allamanda Kopi Bintaro");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await createWorkspaceWithInitialData(createClient(), name);
      await refreshWorkspaces();
      router.replace(AppRoutes.beranda);
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-[440px]">
        <p className="text-[11.5px] font-medium uppercase tracking-[1.4px] text-muted">
          INISIALISASI USAHA
        </p>
        <div className="mt-2">
          <AccentTitle prefix="Siapkan " accentWord="Workspace" />
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Buat workspace usaha Anda beserta data awal kategori pengeluaran,
          bahan baku, dan contoh menu untuk memulai perhitungan HPP.
        </p>

        <div className="mt-6">
          <BracketCard>
            <form onSubmit={handleSubmit} className="space-y-4">
              <TextField
                label="Nama Usaha"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Allamanda Kopi Bintaro"
                disabled={loading}
              />

              {error ? (
                <AppErrorView
                  message={error.message}
                  actionHint={error.actionHint}
                />
              ) : null}

              <PrimaryButton type="submit" loading={loading}>
                Buat Workspace Usaha
              </PrimaryButton>
              <SecondaryButton
                onClick={() => void signOut()}
                disabled={loading}
              >
                Keluar Akun
              </SecondaryButton>
            </form>
          </BracketCard>
        </div>
      </div>
    </div>
  );
}

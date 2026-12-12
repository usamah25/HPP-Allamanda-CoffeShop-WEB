"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import { useWorkspace } from "@/components/providers";
import { BracketCard } from "@/components/ui/bracket-card";
import {
  AccentTitle,
  AppErrorView,
  PrimaryButton,
} from "@/components/ui/primitives";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function LoginPage() {
  const router = useRouter();
  const { refreshWorkspaces } = useWorkspace();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError(mapAppError(new Error("Email wajib diisi")));
      return;
    }
    if (!EMAIL_RE.test(trimmed)) {
      setError(mapAppError(new Error("Format email tidak valid")));
      return;
    }
    if (!password || password.length < 6) {
      setError(mapAppError(new Error("Kata sandi minimal 6 karakter")));
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });
      if (signInErr) throw signInErr;
      await refreshWorkspaces();
      router.replace(AppRoutes.beranda);
      router.refresh();
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-[420px]">
        <p className="text-[11.5px] font-medium uppercase tracking-[1.4px] text-muted">
          ALLAMANDA KOPI BINTARO
        </p>
        <div className="mt-2">
          <AccentTitle prefix="Masuk ke " accentWord="Allamanda" suffix=" HPP" />
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Kelola bahan baku, resep menu, pengeluaran operasional, dan hitung HPP
          serta harga jual kedai dengan cepat dan akurat.
        </p>

        <div className="mt-6">
          <BracketCard>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-[14px] font-medium text-ink"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  data-testid="login-email-field"
                  type="email"
                  autoComplete="email"
                  disabled={loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pemilik@allamandakopi.com"
                  className="min-h-[46px] w-full rounded-[8px] border border-line bg-background px-3 py-2.5 text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:bg-surface"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-[14px] font-medium text-ink"
                >
                  Kata sandi
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    data-testid="login-password-field"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    disabled={loading}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="min-h-[46px] w-full rounded-[8px] border border-line bg-background py-2.5 pl-3 pr-12 text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:bg-surface"
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <AppErrorView
                  message={error.message}
                  actionHint={error.actionHint}
                />
              ) : null}

              <div className="pt-1">
                <PrimaryButton
                  type="submit"
                  data-testid="login-submit-button"
                  loading={loading}
                >
                  Masuk
                </PrimaryButton>
              </div>
            </form>
          </BracketCard>
        </div>
      </div>
    </div>
  );
}

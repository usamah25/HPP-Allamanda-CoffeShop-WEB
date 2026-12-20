"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { changeOwnPassword } from "@/lib/repositories/team";
import { useToast, useWorkspace } from "@/components/providers";
import {
  AppErrorView,
  PrimaryButton,
  SecondaryButton,
} from "@/components/ui/primitives";

interface ChangeOwnPasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export function ChangeOwnPasswordModal({
  open,
  onClose,
}: ChangeOwnPasswordModalProps) {
  const { userEmail } = useWorkspace();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppFailure | null>(null);

  if (!open) return null;

  function resetAndClose() {
    if (saving) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrent(false);
    setShowNew(false);
    setError(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!userEmail) return;
    setError(null);
    setSaving(true);
    try {
      await changeOwnPassword(createClient(), {
        email: userEmail,
        currentPassword,
        newPassword,
        confirmPassword,
      });
      showToast("Kata sandi Anda berhasil diperbarui.", "success");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrent(false);
      setShowNew(false);
      onClose();
    } catch (err) {
      setError(mapAppError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="own-password-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md rounded-t-[16px] border border-line bg-background p-5 shadow-xl sm:rounded-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-accent/30 bg-accent-surface text-accent">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="own-password-modal-title"
                className="text-[16px] font-medium text-ink"
              >
                Ganti Kata Sandi
              </h2>
              {userEmail ? (
                <p className="text-[12px] text-muted">{userEmail}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={resetAndClose}
            className="flex h-9 w-9 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error ? (
            <AppErrorView
              message={error.message}
              actionHint={error.actionHint}
            />
          ) : null}

          <div>
            <label
              htmlFor="own-current-password"
              className="mb-1 block text-[12px] font-medium text-muted"
            >
              Kata Sandi Saat Ini
            </label>
            <div className="relative">
              <input
                id="own-current-password"
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
                placeholder="Masukkan kata sandi saat ini"
                className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 pr-10 text-[14px] text-ink outline-none transition-colors focus:border-ink"
              />
              <button
                type="button"
                aria-label={showCurrent ? "Sembunyikan sandi" : "Lihat sandi"}
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
              >
                {showCurrent ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="own-new-password"
              className="mb-1 block text-[12px] font-medium text-muted"
            >
              Kata Sandi Baru
            </label>
            <div className="relative">
              <input
                id="own-new-password"
                type={showNew ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
                placeholder="Minimal 6 karakter"
                className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 pr-10 text-[14px] text-ink outline-none transition-colors focus:border-ink"
              />
              <button
                type="button"
                aria-label={showNew ? "Sembunyikan sandi" : "Lihat sandi"}
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="own-confirm-password"
              className="mb-1 block text-[12px] font-medium text-muted"
            >
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              id="own-confirm-password"
              type={showNew ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              minLength={6}
              required
              placeholder="Ulangi kata sandi baru"
              className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 text-[14px] text-ink outline-none transition-colors focus:border-ink"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <SecondaryButton
              onClick={resetAndClose}
              disabled={saving}
              className="flex-1"
            >
              Batal
            </SecondaryButton>
            <PrimaryButton
              type="submit"
              loading={saving}
              data-testid="own-password-submit"
              className="flex-1"
            >
              Simpan Sandi
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
}

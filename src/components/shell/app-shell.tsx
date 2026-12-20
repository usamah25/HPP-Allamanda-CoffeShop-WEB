"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart2,
  BookOpen,
  Home,
  KeyRound,
  LogOut,
  Package,
  Users,
  Wallet,
} from "lucide-react";
import { useWorkspace } from "@/components/providers";
import { ChangeOwnPasswordModal } from "@/components/features/change-own-password-modal";
import {
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
} from "@/components/ui/primitives";
import { WORKSPACE_ROLE_LABEL } from "@/lib/repositories/workspace";
import { AppRoutes } from "@/lib/routes";

const TABS = [
  { key: "beranda", href: AppRoutes.beranda, label: "Beranda", icon: Home },
  { key: "bahan", href: AppRoutes.bahan, label: "Bahan", icon: Package },
  { key: "resep", href: AppRoutes.resep, label: "Resep", icon: BookOpen },
  { key: "abc", href: AppRoutes.abc, label: "Biaya", icon: Wallet },
  { key: "laporan", href: AppRoutes.laporan, label: "Laporan", icon: BarChart2 },
] as const;

export function WorkspaceGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { authChecked, userId, activeWorkspace, isLoading, error, refreshWorkspaces } =
    useWorkspace();

  useEffect(() => {
    if (!authChecked) return;
    if (!userId) {
      router.replace(AppRoutes.login);
      return;
    }
    if (!isLoading && !error && !activeWorkspace) {
      router.replace(AppRoutes.workspaceSetup);
    }
  }, [authChecked, userId, isLoading, error, activeWorkspace, router]);

  if (!authChecked || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <AppLoadingView message="Menyiapkan data usaha..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center justify-center p-5">
        <AppErrorView
          message={error.message}
          actionHint={error.actionHint}
          onRetry={() => void refreshWorkspaces()}
        />
      </div>
    );
  }

  if (!userId || !activeWorkspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <AppLoadingView message="Mengalihkan..." />
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Five-tab editorial shell matching `AppShell` (`app_shell.dart`):
 * - Clean top bar with `Allamanda Kopi Bintaro•`, role caption, and logout button.
 * - Sticky bottom 5-tab bar (`Beranda`, `Bahan`, `Resep`, `Biaya`, `Laporan`)
 *   with `#F26A1B` 20px top bar indicator on active tab.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { activeWorkspace, signOut } = useWorkspace();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const isOwner = activeWorkspace?.role === "owner";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-line bg-background">
        <div className="mx-auto flex h-[58px] max-w-5xl items-center justify-between gap-2 px-5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1">
              <span className="truncate text-[18px] font-medium tracking-[-0.35px] text-ink">
                {activeWorkspace?.name ?? "Allamanda Kopi"}
              </span>
              <span
                aria-hidden="true"
                className="inline-block h-[5px] w-[5px] shrink-0 rounded-full bg-accent"
              />
            </div>
            {activeWorkspace ? (
              <div className="flex items-center gap-1.5 text-[11.5px] leading-tight text-muted">
                <span>Peran:</span>
                <span
                  data-testid="shell-role-label"
                  className={
                    isOwner ? "font-medium text-accent" : "font-medium text-ink"
                  }
                >
                  {WORKSPACE_ROLE_LABEL[activeWorkspace.role]}
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isOwner ? (
              <Link
                href={AppRoutes.team}
                aria-label="Kelola pengguna"
                title="Kelola Pengguna (Khusus Pemilik)"
                data-testid="shell-team-button"
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-accent/35 bg-accent-surface px-2.5 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent hover:text-background"
              >
                <Users className="h-4 w-4" strokeWidth={1.8} />
                <span className="hidden sm:inline">Pengguna</span>
              </Link>
            ) : null}

            <button
              type="button"
              aria-label="Ganti kata sandi"
              title="Ganti kata sandi"
              data-testid="shell-password-button"
              onClick={() => setChangePasswordOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-[8px] text-ink transition-colors hover:bg-surface"
            >
              <KeyRound className="h-[19px] w-[19px]" strokeWidth={1.7} />
            </button>

            <button
              type="button"
              aria-label="Keluar akun"
              title="Keluar akun"
              data-testid="shell-logout-button"
              onClick={() => setConfirmLogout(true)}
              className="flex h-10 w-10 items-center justify-center rounded-[8px] text-ink transition-colors hover:bg-surface"
            >
              <LogOut className="h-5 w-5" strokeWidth={1.7} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-24 pt-4">
        {children}
      </main>

      <nav
        aria-label="Navigasi utama"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-background pb-safe"
      >
        <div className="mx-auto grid max-w-5xl grid-cols-5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.key}
                href={tab.href}
                data-testid={`nav-tab-${tab.key}`}
                className="flex min-h-[58px] flex-col items-center justify-start pt-1.5 transition-colors hover:bg-surface/60"
              >
                <span
                  className={`h-[2px] w-5 rounded-full ${
                    isActive ? "bg-accent" : "bg-transparent"
                  }`}
                />
                <Icon
                  className={`mt-1.5 h-5 w-5 ${
                    isActive ? "text-accent" : "text-nav-inactive"
                  }`}
                  strokeWidth={1.7}
                />
                <span
                  className={`mt-1 text-[10.5px] leading-none ${
                    isActive
                      ? "font-medium text-ink"
                      : "font-normal text-nav-inactive"
                  }`}
                >
                  {tab.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <ChangeOwnPasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />

      <ConfirmDialog
        open={confirmLogout}
        title="Keluar dari akun?"
        description="Anda perlu masuk kembali menggunakan email dan kata sandi untuk mengakses data usaha ini."
        confirmLabel="Keluar"
        loading={signingOut}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await signOut();
          } finally {
            setSigningOut(false);
            setConfirmLogout(false);
          }
        }}
      />
    </div>
  );
}

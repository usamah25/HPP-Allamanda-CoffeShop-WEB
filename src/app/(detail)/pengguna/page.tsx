"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDateIndonesian } from "@/lib/formatters";
import { mapAppError, type AppFailure } from "@/lib/errors";
import { AppRoutes } from "@/lib/routes";
import {
  WORKSPACE_ROLE_LABEL,
  type WorkspaceRole,
} from "@/lib/repositories/workspace";
import {
  createWorkspaceUser,
  listWorkspaceMembers,
  removeWorkspaceAdmin,
  resetAdminPassword,
  type WorkspaceMemberInfo,
} from "@/lib/repositories/team";
import { useToast, useWorkspace } from "@/components/providers";
import { ChangeOwnPasswordModal } from "@/components/features/change-own-password-modal";
import { BracketCard } from "@/components/ui/bracket-card";
import { EditorialSelector } from "@/components/ui/editorial-selector";
import {
  AccentTitle,
  AppEmptyView,
  AppErrorView,
  AppLoadingView,
  ConfirmDialog,
  PrimaryButton,
  SecondaryButton,
  SectionMicroLabel,
  StatusBadge,
  SubPageHeader,
  TextField,
} from "@/components/ui/primitives";

const ROLE_OPTIONS = [
  {
    value: "admin" as const,
    label: "Admin / Pengelola",
    subtitle:
      "Kelola bahan, resep, pengeluaran, produksi, HPP & laporan. Tidak bisa kelola user lain.",
    badge: "Operasional",
  },
  {
    value: "owner" as const,
    label: "Pemilik (Owner)",
    subtitle:
      "Akses penuh: tambah user baru, ganti sandi Admin, cabut akses Admin & pengaturan usaha.",
    badge: "Penuh",
  },
];

function formatOptionalDate(iso: string | null): string {
  if (!iso) return "Belum pernah masuk";
  const datePart = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return iso;
  return formatDateIndonesian(datePart);
}

export default function TeamManagementPage() {
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const wsId = activeWorkspace?.id ?? "";
  const isOwner = activeWorkspace?.role === "owner";

  // Modals state
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<WorkspaceMemberInfo | null>(
    null,
  );
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMemberInfo | null>(
    null,
  );
  const [ownPasswordOpen, setOwnPasswordOpen] = useState(false);

  // Create form state
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<WorkspaceRole>("admin");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirmPassword, setNewConfirmPassword] = useState("");
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<AppFailure | null>(null);

  // Reset admin password form state
  const [adminNewPwd, setAdminNewPwd] = useState("");
  const [adminConfirmPwd, setAdminConfirmPwd] = useState("");
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<AppFailure | null>(null);

  // Remove admin state
  const [removing, setRemoving] = useState(false);

  const membersQ = useQuery({
    queryKey: ["workspace-members", wsId],
    enabled: Boolean(wsId) && isOwner,
    queryFn: () => listWorkspaceMembers(createClient(), wsId),
  });

  const stats = useMemo(() => {
    const list = membersQ.data ?? [];
    const ownerCount = list.filter((m) => m.role === "owner").length;
    const adminCount = list.filter((m) => m.role === "admin").length;
    return { total: list.length, ownerCount, adminCount };
  }, [membersQ.data]);

  function closeCreateModal() {
    if (creating) return;
    setCreateOpen(false);
    setNewFullName("");
    setNewEmail("");
    setNewRole("admin");
    setNewPassword("");
    setNewConfirmPassword("");
    setShowCreatePwd(false);
    setCreateError(null);
  }

  function closeResetModal() {
    if (resetting) return;
    setResetTarget(null);
    setAdminNewPwd("");
    setAdminConfirmPwd("");
    setShowResetPwd(false);
    setResetError(null);
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    if (!wsId) return;
    setCreateError(null);
    setCreating(true);
    try {
      const created = await createWorkspaceUser(createClient(), wsId, {
        email: newEmail,
        password: newPassword,
        confirmPassword: newConfirmPassword,
        role: newRole,
        fullName: newFullName,
      });
      await queryClient.invalidateQueries({
        queryKey: ["workspace-members", wsId],
      });
      showToast(
        `Akun ${created.email} (${WORKSPACE_ROLE_LABEL[created.role]}) berhasil dibuat.`,
        "success",
      );
      setCreateOpen(false);
      setNewFullName("");
      setNewEmail("");
      setNewRole("admin");
      setNewPassword("");
      setNewConfirmPassword("");
      setShowCreatePwd(false);
    } catch (err) {
      setCreateError(mapAppError(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleResetAdminPassword(e: FormEvent) {
    e.preventDefault();
    if (!wsId || !resetTarget) return;
    setResetError(null);
    setResetting(true);
    try {
      await resetAdminPassword(
        createClient(),
        wsId,
        resetTarget.userId,
        adminNewPwd,
        adminConfirmPwd,
      );
      showToast(
        `Kata sandi ${resetTarget.email} berhasil diperbarui.`,
        "success",
      );
      setResetTarget(null);
      setAdminNewPwd("");
      setAdminConfirmPwd("");
      setShowResetPwd(false);
    } catch (err) {
      setResetError(mapAppError(err));
    } finally {
      setResetting(false);
    }
  }

  async function handleRemoveAdmin() {
    if (!wsId || !removeTarget) return;
    setRemoving(true);
    try {
      await removeWorkspaceAdmin(createClient(), wsId, removeTarget.userId);
      await queryClient.invalidateQueries({
        queryKey: ["workspace-members", wsId],
      });
      showToast(
        `Akses ${removeTarget.email} telah dicabut dari usaha ini.`,
        "success",
      );
      setRemoveTarget(null);
    } catch (err) {
      showToast(mapAppError(err).message, "error");
    } finally {
      setRemoving(false);
    }
  }

  // Strict UI guard when an Admin navigates directly to /pengguna
  if (!isOwner) {
    return (
      <div className="min-h-screen bg-background">
        <SubPageHeader title="Kelola Pengguna" fallbackHref={AppRoutes.beranda} />
        <main className="mx-auto max-w-xl px-5 py-10">
          <BracketCard>
            <div
              data-testid="team-owner-only-guard"
              className="flex flex-col items-center py-4 text-center"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-danger-border bg-danger-surface text-danger">
                <ShieldAlert className="h-6 w-6" />
              </span>
              <h1 className="mt-4 text-[18px] font-medium text-ink">
                Halaman Khusus Pemilik (Owner)
              </h1>
              <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
                Penambahan akun pengguna baru, pergantian kata sandi Admin, dan
                pencabutan akses hanya dapat dilakukan oleh Pemilik usaha.
              </p>
              <div className="mt-5 flex w-full max-w-xs flex-col gap-2.5">
                <PrimaryButton
                  icon={<KeyRound className="h-4 w-4" />}
                  onClick={() => setOwnPasswordOpen(true)}
                >
                  Ganti Kata Sandi Saya
                </PrimaryButton>
                <SecondaryButton onClick={() => router.replace(AppRoutes.beranda)}>
                  Kembali ke Beranda
                </SecondaryButton>
              </div>
            </div>
          </BracketCard>
        </main>
        <ChangeOwnPasswordModal
          open={ownPasswordOpen}
          onClose={() => setOwnPasswordOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SubPageHeader
        title="Kelola Pengguna"
        fallbackHref={AppRoutes.beranda}
        rightAction={
          <button
            type="button"
            data-testid="team-add-user-button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-ink px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90"
          >
            <UserPlus className="h-4 w-4" />
            <span>Tambah User</span>
          </button>
        }
      />

      <main className="mx-auto max-w-3xl space-y-5 px-5 pb-12 pt-5">
        <div>
          <AccentTitle prefix="Kelola " accentWord="Pengguna" />
          <p className="mt-1 text-[13px] text-muted">
            Khusus Pemilik — tambahkan akun Admin/Pemilik baru, ganti kata sandi
            Admin, atau cabut akses akun yang sudah tidak aktif.
          </p>
        </div>

        <BracketCard>
          <SectionMicroLabel>RINGKASAN AKUN USAHA</SectionMicroLabel>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div className="rounded-[8px] border border-line bg-surface p-3">
              <div className="text-[11px] font-medium uppercase tracking-[0.6px] text-muted">
                Total Akun
              </div>
              <div
                data-testid="team-total-count"
                className="mt-1 text-[22px] font-medium text-ink"
              >
                {stats.total}
              </div>
            </div>
            <div className="rounded-[8px] border border-accent/30 bg-accent-surface p-3">
              <div className="text-[11px] font-medium uppercase tracking-[0.6px] text-accent">
                Pemilik
              </div>
              <div
                data-testid="team-owner-count"
                className="mt-1 text-[22px] font-medium text-accent"
              >
                {stats.ownerCount}
              </div>
            </div>
            <div className="rounded-[8px] border border-line bg-surface p-3">
              <div className="text-[11px] font-medium uppercase tracking-[0.6px] text-muted">
                Admin
              </div>
              <div
                data-testid="team-admin-count"
                className="mt-1 text-[22px] font-medium text-ink"
              >
                {stats.adminCount}
              </div>
            </div>
          </div>
        </BracketCard>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionMicroLabel>DAFTAR ANGGOTA USAHA</SectionMicroLabel>
            <button
              type="button"
              onClick={() => setOwnPasswordOpen(true)}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-accent hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Ganti sandi saya</span>
            </button>
          </div>

          {membersQ.isLoading ? (
            <AppLoadingView message="Memuat daftar pengguna..." />
          ) : membersQ.error ? (
            <AppErrorView
              message={mapAppError(membersQ.error).message}
              actionHint={mapAppError(membersQ.error).actionHint}
              onRetry={() => void membersQ.refetch()}
            />
          ) : (membersQ.data ?? []).length === 0 ? (
            <AppEmptyView
              title="Belum ada pengguna lain"
              description="Tambahkan akun Admin atau Pemilik baru untuk membantu operasional harian."
              action={
                <PrimaryButton
                  icon={<UserPlus className="h-4 w-4" />}
                  onClick={() => setCreateOpen(true)}
                >
                  Tambah User Pertama
                </PrimaryButton>
              }
            />
          ) : (
            <div className="space-y-3">
              {(membersQ.data ?? []).map((member) => {
                const isMemberOwner = member.role === "owner";
                return (
                  <div
                    key={member.userId}
                    data-testid={`team-member-card-${member.email}`}
                    className="rounded-[10px] border border-line bg-background p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[15px] font-medium text-ink">
                            {member.fullName || member.email}
                          </span>
                          <StatusBadge
                            tone={isMemberOwner ? "accent" : "neutral"}
                          >
                            {isMemberOwner ? (
                              <span className="inline-flex items-center gap-1">
                                <ShieldCheck className="h-3 w-3" />
                                Pemilik
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3" />
                                Admin
                              </span>
                            )}
                          </StatusBadge>
                          {member.isCurrentUser ? (
                            <StatusBadge tone="ink">Anda</StatusBadge>
                          ) : null}
                        </div>

                        {member.fullName ? (
                          <div className="mt-0.5 truncate text-[13px] text-muted">
                            {member.email}
                          </div>
                        ) : null}

                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
                          <span>
                            Bergabung: {formatOptionalDate(member.createdAt)}
                          </span>
                          <span>
                            Masuk terakhir:{" "}
                            {formatOptionalDate(member.lastSignInAt)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {!isMemberOwner ? (
                          <>
                            <button
                              type="button"
                              data-testid={`reset-pwd-${member.email}`}
                              onClick={() => {
                                setResetError(null);
                                setAdminNewPwd("");
                                setAdminConfirmPwd("");
                                setShowResetPwd(false);
                                setResetTarget(member);
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-ink bg-background px-3 text-[12.5px] font-medium text-ink transition-colors hover:bg-surface"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>Ganti Sandi</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`remove-member-${member.email}`}
                              onClick={() => setRemoveTarget(member)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-danger-border bg-danger-surface px-3 text-[12.5px] font-medium text-danger-text transition-colors hover:bg-danger hover:text-background"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              <span>Cabut Akses</span>
                            </button>
                          </>
                        ) : member.isCurrentUser ? (
                          <button
                            type="button"
                            onClick={() => setOwnPasswordOpen(true)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-[12.5px] font-medium text-ink transition-colors hover:border-ink"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Ganti Sandi Saya</span>
                          </button>
                        ) : (
                          <span className="text-[11.5px] text-muted">
                            Sandi dikelola pemilik akun
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="rounded-[10px] border border-line bg-surface p-4 text-[12.5px] leading-relaxed text-muted">
          <strong className="font-medium text-ink">Perbedaan Hak Akses:</strong>{" "}
          <strong>Pemilik (Owner)</strong> dapat membuat akun baru, mengganti
          kata sandi Admin, mencabut akses Admin, dan mengubah pengaturan usaha.{" "}
          <strong>Admin</strong> dapat menjalankan operasional harian (bahan,
          resep, pengeluaran, produksi, hitung HPP, dan laporan) serta hanya
          dapat mengganti kata sandi akun miliknya sendiri.
        </div>
      </main>

      {/* Modal: Tambah User Baru */}
      {createOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4"
          onClick={closeCreateModal}
        >
          <div
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[16px] border border-line bg-background p-5 shadow-xl sm:rounded-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-accent/30 bg-accent-surface text-accent">
                  <UserPlus className="h-4 w-4" />
                </span>
                <div>
                  <h2
                    id="create-user-modal-title"
                    className="text-[16px] font-medium text-ink"
                  >
                    Tambah Pengguna Baru
                  </h2>
                  <p className="text-[12px] text-muted">
                    Akun langsung aktif dan terhubung ke usaha ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={closeCreateModal}
                className="flex h-9 w-9 items-center justify-center rounded-[8px] text-muted hover:bg-surface hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="mt-4 space-y-3.5">
              {createError ? (
                <AppErrorView
                  message={createError.message}
                  actionHint={createError.actionHint}
                />
              ) : null}

              <TextField
                id="create-user-name"
                label="Nama Lengkap (Opsional)"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Misal: Kasir Shift Pagi"
                maxLength={80}
              />

              <TextField
                id="create-user-email"
                label="Email Login"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="staf@allamandakopi.com"
                autoComplete="off"
              />

              <EditorialSelector<WorkspaceRole>
                label="Peran Akun"
                sheetTitle="Pilih Peran Akun"
                value={newRole}
                options={ROLE_OPTIONS}
                onChange={(val) => setNewRole(val)}
                placeholder="Pilih peran akun"
                testId="create-user-role-selector"
              />

              <div>
                <label
                  htmlFor="create-user-password"
                  className="mb-1 block text-[12px] font-medium text-muted"
                >
                  Kata Sandi Awal
                </label>
                <div className="relative">
                  <input
                    id="create-user-password"
                    type={showCreatePwd ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={6}
                    required
                    autoComplete="new-password"
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 pr-10 text-[14px] text-ink outline-none transition-colors focus:border-ink"
                  />
                  <button
                    type="button"
                    aria-label={
                      showCreatePwd ? "Sembunyikan sandi" : "Lihat sandi"
                    }
                    onClick={() => setShowCreatePwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
                  >
                    {showCreatePwd ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-user-confirm-password"
                  className="mb-1 block text-[12px] font-medium text-muted"
                >
                  Konfirmasi Kata Sandi Awal
                </label>
                <input
                  id="create-user-confirm-password"
                  type={showCreatePwd ? "text" : "password"}
                  value={newConfirmPassword}
                  onChange={(e) => setNewConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 text-[14px] text-ink outline-none transition-colors focus:border-ink"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <SecondaryButton
                  onClick={closeCreateModal}
                  disabled={creating}
                  className="flex-1"
                >
                  Batal
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  loading={creating}
                  data-testid="create-user-submit"
                  className="flex-1"
                >
                  Buat Akun
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Ganti Kata Sandi Admin */}
      {resetTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-admin-pwd-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4"
          onClick={closeResetModal}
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
                <div className="min-w-0">
                  <h2
                    id="reset-admin-pwd-title"
                    className="text-[16px] font-medium text-ink"
                  >
                    Ganti Kata Sandi Admin
                  </h2>
                  <p className="truncate text-[12px] text-muted">
                    {resetTarget.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={closeResetModal}
                className="flex h-9 w-9 items-center justify-center rounded-[8px] text-muted hover:bg-surface hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleResetAdminPassword}
              className="mt-4 space-y-3.5"
            >
              {resetError ? (
                <AppErrorView
                  message={resetError.message}
                  actionHint={resetError.actionHint}
                />
              ) : null}

              <div>
                <label
                  htmlFor="admin-new-password"
                  className="mb-1 block text-[12px] font-medium text-muted"
                >
                  Kata Sandi Baru untuk Admin
                </label>
                <div className="relative">
                  <input
                    id="admin-new-password"
                    type={showResetPwd ? "text" : "password"}
                    value={adminNewPwd}
                    onChange={(e) => setAdminNewPwd(e.target.value)}
                    minLength={6}
                    required
                    autoComplete="new-password"
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 pr-10 text-[14px] text-ink outline-none transition-colors focus:border-ink"
                  />
                  <button
                    type="button"
                    aria-label={
                      showResetPwd ? "Sembunyikan sandi" : "Lihat sandi"
                    }
                    onClick={() => setShowResetPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
                  >
                    {showResetPwd ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="mb-1 block text-[12px] font-medium text-muted"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  id="admin-confirm-password"
                  type={showResetPwd ? "text" : "password"}
                  value={adminConfirmPwd}
                  onChange={(e) => setAdminConfirmPwd(e.target.value)}
                  minLength={6}
                  required
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi baru"
                  className="w-full rounded-[6px] border border-line bg-background px-3 py-2.5 text-[14px] text-ink outline-none transition-colors focus:border-ink"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <SecondaryButton
                  onClick={closeResetModal}
                  disabled={resetting}
                  className="flex-1"
                >
                  Batal
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  loading={resetting}
                  data-testid="reset-admin-pwd-submit"
                  className="flex-1"
                >
                  Simpan Sandi Baru
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Dialog: Cabut Akses Admin */}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Cabut akses Admin ini?"
        description={
          removeTarget
            ? `Akun ${removeTarget.email} tidak akan bisa masuk atau mengakses data usaha ini lagi. Seluruh riwayat HPP dan pengeluaran yang pernah dicatat tetap tersimpan aman.`
            : ""
        }
        confirmLabel="Cabut Akses"
        danger
        loading={removing}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void handleRemoveAdmin()}
      />

      <ChangeOwnPasswordModal
        open={ownPasswordOpen}
        onClose={() => setOwnPasswordOpen(false)}
      />
    </div>
  );
}

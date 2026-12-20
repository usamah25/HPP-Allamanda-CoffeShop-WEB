import type { SupabaseClient } from "@supabase/supabase-js";
import { AppFailure, mapAppError } from "@/lib/errors";
import type { WorkspaceRole } from "@/lib/repositories/workspace";

export interface WorkspaceMemberInfo {
  userId: string;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  createdAt: string;
  lastSignInAt: string | null;
  isCurrentUser: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface NewUserValidationInput {
  email: string;
  password: string;
  confirmPassword: string;
  role: WorkspaceRole;
  fullName?: string;
}

export function validateNewUserInput(input: NewUserValidationInput): {
  email: string;
  password: string;
  role: WorkspaceRole;
  fullName: string;
} {
  const email = input.email.trim().toLowerCase();
  const fullName = (input.fullName ?? "").trim().slice(0, 80);

  if (!email || !EMAIL_RE.test(email)) {
    throw new AppFailure("validation", "Format email tidak valid.", {
      actionHint: "Contoh: kasir@allamandakopi.com",
    });
  }
  if (input.password.length < 6) {
    throw new AppFailure("validation", "Kata sandi minimal 6 karakter.");
  }
  if (input.password.length > 128) {
    throw new AppFailure("validation", "Kata sandi maksimal 128 karakter.");
  }
  if (input.password !== input.confirmPassword) {
    throw new AppFailure(
      "validation",
      "Konfirmasi kata sandi tidak cocok.",
      { actionHint: "Pastikan kedua kolom kata sandi identik." },
    );
  }
  const role: WorkspaceRole = input.role === "owner" ? "owner" : "admin";
  return { email, password: input.password, role, fullName };
}

export interface PasswordChangeValidationInput {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
  requireCurrent?: boolean;
}

export function validatePasswordChange(
  input: PasswordChangeValidationInput,
): string {
  if (input.requireCurrent && !(input.currentPassword ?? "").trim()) {
    throw new AppFailure("validation", "Kata sandi saat ini wajib diisi.");
  }
  if (input.newPassword.length < 6) {
    throw new AppFailure("validation", "Kata sandi baru minimal 6 karakter.");
  }
  if (input.newPassword.length > 128) {
    throw new AppFailure("validation", "Kata sandi baru maksimal 128 karakter.");
  }
  if (input.newPassword !== input.confirmPassword) {
    throw new AppFailure(
      "validation",
      "Konfirmasi kata sandi baru tidak cocok.",
    );
  }
  if (
    input.requireCurrent &&
    input.currentPassword &&
    input.currentPassword === input.newPassword
  ) {
    throw new AppFailure(
      "validation",
      "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    );
  }
  return input.newPassword;
}

interface EdgeErrorShape {
  message?: string;
  context?: Response | { status?: number; json?: () => Promise<unknown> };
}

async function extractEdgeFailure(error: unknown): Promise<AppFailure> {
  const errObj = error as EdgeErrorShape | null;
  let status = 0;
  let serverMsg: string | null = null;

  if (errObj?.context && typeof errObj.context === "object") {
    const ctx = errObj.context as Response;
    status = typeof ctx.status === "number" ? ctx.status : 0;
    if (typeof ctx.json === "function") {
      try {
        const parsed = (await ctx.json()) as { error?: unknown };
        if (typeof parsed?.error === "string" && parsed.error.trim()) {
          serverMsg = parsed.error.trim();
        }
      } catch {
        // non-JSON response body
      }
    }
  }

  if (serverMsg) {
    if (status === 401) return new AppFailure("auth", serverMsg);
    if (status === 403) return new AppFailure("permission", serverMsg);
    if (status === 400 || status === 404 || status === 409) {
      return new AppFailure("validation", serverMsg);
    }
    return new AppFailure("unknown", serverMsg);
  }

  return mapAppError(error);
}

async function invokeManageUsers<T>(
  client: SupabaseClient,
  body: Record<string, unknown>,
): Promise<T> {
  const {
    data: { session },
    error: sessErr,
  } = await client.auth.getSession();

  if (sessErr || !session?.access_token) {
    throw new AppFailure(
      "auth",
      "Sesi login Anda telah berakhir. Silakan masuk ulang.",
    );
  }

  const { data, error } = await client.functions.invoke<T>(
    "manage-workspace-users",
    {
      body,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    },
  );

  if (error) {
    throw await extractEdgeFailure(error);
  }
  if (!data) {
    throw new AppFailure("unknown", "Server tidak mengembalikan respons.");
  }
  return data;
}

export async function listWorkspaceMembers(
  client: SupabaseClient,
  workspaceId: string,
): Promise<WorkspaceMemberInfo[]> {
  const res = await invokeManageUsers<{ members: WorkspaceMemberInfo[] }>(
    client,
    {
      action: "list",
      workspaceId,
    },
  );
  return res.members ?? [];
}

export async function createWorkspaceUser(
  client: SupabaseClient,
  workspaceId: string,
  input: NewUserValidationInput,
): Promise<WorkspaceMemberInfo> {
  const clean = validateNewUserInput(input);
  const res = await invokeManageUsers<{ member: WorkspaceMemberInfo }>(client, {
    action: "create",
    workspaceId,
    email: clean.email,
    password: clean.password,
    role: clean.role,
    fullName: clean.fullName,
  });
  return res.member;
}

export async function resetAdminPassword(
  client: SupabaseClient,
  workspaceId: string,
  targetUserId: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  const cleanPassword = validatePasswordChange({
    newPassword,
    confirmPassword,
    requireCurrent: false,
  });
  await invokeManageUsers<{ ok: boolean }>(client, {
    action: "reset_password",
    workspaceId,
    targetUserId,
    newPassword: cleanPassword,
  });
}

export async function removeWorkspaceAdmin(
  client: SupabaseClient,
  workspaceId: string,
  targetUserId: string,
): Promise<void> {
  await invokeManageUsers<{ ok: boolean }>(client, {
    action: "remove_member",
    workspaceId,
    targetUserId,
  });
}

export async function changeOwnPassword(
  client: SupabaseClient,
  input: {
    email: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  },
): Promise<void> {
  const cleanNewPassword = validatePasswordChange({
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
    confirmPassword: input.confirmPassword,
    requireCurrent: true,
  });

  // Verify current password first so an unattended unlocked browser cannot hijack the account
  const { error: verifyErr } = await client.auth.signInWithPassword({
    email: input.email,
    password: input.currentPassword,
  });
  if (verifyErr) {
    throw new AppFailure("validation", "Kata sandi saat ini tidak sesuai.", {
      actionHint: "Periksa kembali kata sandi yang sedang Anda gunakan.",
    });
  }

  const { error: updateErr } = await client.auth.updateUser({
    password: cleanNewPassword,
  });
  if (updateErr) {
    throw mapAppError(updateErr);
  }
}

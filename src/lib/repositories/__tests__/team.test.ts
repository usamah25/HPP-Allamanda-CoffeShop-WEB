import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  changeOwnPassword,
  createWorkspaceUser,
  listWorkspaceMembers,
  removeWorkspaceAdmin,
  resetAdminPassword,
  validateNewUserInput,
  validatePasswordChange,
} from "@/lib/repositories/team";
import { AppFailure } from "@/lib/errors";

function createMockClient(overrides?: {
  accessToken?: string | null;
  invokeResult?: { data: unknown; error: unknown };
  signInError?: Error | null;
  updateUserError?: Error | null;
}) {
  const invoke = vi.fn().mockResolvedValue(
    overrides?.invokeResult ?? { data: { ok: true }, error: null },
  );
  const signInWithPassword = vi
    .fn()
    .mockResolvedValue({ error: overrides?.signInError ?? null });
  const updateUser = vi
    .fn()
    .mockResolvedValue({ error: overrides?.updateUserError ?? null });
  const getSession = vi.fn().mockResolvedValue({
    data: {
      session:
        overrides?.accessToken === null
          ? null
          : { access_token: overrides?.accessToken ?? "tok_test" },
    },
    error: null,
  });

  const client = {
    auth: {
      getSession,
      signInWithPassword,
      updateUser,
    },
    functions: {
      invoke,
    },
  } as unknown as SupabaseClient;

  return { client, invoke, signInWithPassword, updateUser };
}

describe("team validation helpers", () => {
  it("normalizes email and validates new user input", () => {
    const clean = validateNewUserInput({
      email: "  Kasir1@AllamandaKopi.com ",
      password: "Password123",
      confirmPassword: "Password123",
      role: "admin",
      fullName: "  Kasir Pagi  ",
    });
    expect(clean).toEqual({
      email: "kasir1@allamandakopi.com",
      password: "Password123",
      role: "admin",
      fullName: "Kasir Pagi",
    });
  });

  it("rejects invalid email, short password, and mismatched confirmation", () => {
    expect(() =>
      validateNewUserInput({
        email: "bukan-email",
        password: "Password123",
        confirmPassword: "Password123",
        role: "admin",
      }),
    ).toThrowError(AppFailure);

    expect(() =>
      validateNewUserInput({
        email: "kasir@allamandakopi.com",
        password: "123",
        confirmPassword: "123",
        role: "admin",
      }),
    ).toThrowError(/minimal 6 karakter/i);

    expect(() =>
      validateNewUserInput({
        email: "kasir@allamandakopi.com",
        password: "Password123",
        confirmPassword: "Password456",
        role: "admin",
      }),
    ).toThrowError(/tidak cocok/i);
  });

  it("rejects unchanged password when requireCurrent is true", () => {
    expect(() =>
      validatePasswordChange({
        currentPassword: "secret123",
        newPassword: "secret123",
        confirmPassword: "secret123",
        requireCurrent: true,
      }),
    ).toThrowError(/berbeda/i);
  });
});

describe("team Edge Function & self-password operations", () => {
  it("invokes manage-workspace-users list with caller Bearer token", async () => {
    const mockMembers = [
      {
        userId: "u-owner",
        email: "owner@allamandakopi.com",
        fullName: "Pemilik",
        role: "owner",
        createdAt: "2026-10-01T00:00:00Z",
        lastSignInAt: null,
        isCurrentUser: true,
      },
    ];
    const { client, invoke } = createMockClient({
      invokeResult: { data: { members: mockMembers }, error: null },
    });

    const members = await listWorkspaceMembers(client, "ws-1");
    expect(members).toEqual(mockMembers);
    expect(invoke).toHaveBeenCalledWith("manage-workspace-users", {
      body: { action: "list", workspaceId: "ws-1" },
      headers: { Authorization: "Bearer tok_test" },
    });
  });

  it("maps HTTP 403 from Edge Function to AppFailure permission with Indonesian message", async () => {
    const fakeResponse = {
      status: 403,
      json: async () => ({
        error: "Akses ditolak. Hanya Pemilik (Owner) yang dapat mengelola akun pengguna.",
      }),
    };
    const { client } = createMockClient({
      invokeResult: {
        data: null,
        error: { message: "Edge Function returned non-2xx", context: fakeResponse },
      },
    });

    await expect(
      createWorkspaceUser(client, "ws-1", {
        email: "staf@allamandakopi.com",
        password: "password123",
        confirmPassword: "password123",
        role: "admin",
      }),
    ).rejects.toMatchObject({
      kind: "permission",
      message: expect.stringMatching(/Hanya Pemilik/i),
    });
  });

  it("sends reset_password and remove_member actions properly", async () => {
    const { client, invoke } = createMockClient();

    await resetAdminPassword(
      client,
      "ws-1",
      "u-admin",
      "newpass123",
      "newpass123",
    );
    expect(invoke).toHaveBeenLastCalledWith("manage-workspace-users", {
      body: {
        action: "reset_password",
        workspaceId: "ws-1",
        targetUserId: "u-admin",
        newPassword: "newpass123",
      },
      headers: { Authorization: "Bearer tok_test" },
    });

    await removeWorkspaceAdmin(client, "ws-1", "u-admin");
    expect(invoke).toHaveBeenLastCalledWith("manage-workspace-users", {
      body: {
        action: "remove_member",
        workspaceId: "ws-1",
        targetUserId: "u-admin",
      },
      headers: { Authorization: "Bearer tok_test" },
    });
  });

  it("verifies current password before updating own password", async () => {
    const { client, signInWithPassword, updateUser } = createMockClient();

    await changeOwnPassword(client, {
      email: "admin@allamandakopi.com",
      currentPassword: "oldPassword1",
      newPassword: "newPassword2",
      confirmPassword: "newPassword2",
    });

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "admin@allamandakopi.com",
      password: "oldPassword1",
    });
    expect(updateUser).toHaveBeenCalledWith({ password: "newPassword2" });
  });

  it("rejects wrong current password without calling updateUser", async () => {
    const { client, updateUser } = createMockClient({
      signInError: new Error("Invalid login credentials"),
    });

    await expect(
      changeOwnPassword(client, {
        email: "admin@allamandakopi.com",
        currentPassword: "wrongPassword",
        newPassword: "newPassword2",
        confirmPassword: "newPassword2",
      }),
    ).rejects.toMatchObject({
      kind: "validation",
      message: "Kata sandi saat ini tidak sesuai.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });
});

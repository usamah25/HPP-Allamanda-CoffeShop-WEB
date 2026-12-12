import type { SupabaseClient } from "@supabase/supabase-js";
import { AppFailure, mapAppError } from "@/lib/errors";

export type WorkspaceRole = "owner" | "admin";
export type CapacityMode = "capacity" | "absorb_all";

export const WORKSPACE_ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
};

export const CAPACITY_MODE_LABEL: Record<CapacityMode, string> = {
  capacity: "Kapasitas Normal",
  absorb_all: "Serap Semua Biaya",
};

export interface Workspace {
  id: string;
  name: string;
  role: WorkspaceRole;
  roundingStep: number;
  capacityMode: CapacityMode;
  createdAt: string;
  isDemo: boolean;
}

const SELECT_MEMBER =
  "role, workspaces!inner(id, name, rounding_step, capacity_mode, is_demo, created_at)";

function mapMemberRow(row: Record<string, unknown>): Workspace {
  const ws = row.workspaces as Record<string, unknown>;
  const role: WorkspaceRole = row.role === "owner" ? "owner" : "admin";
  const capacityMode: CapacityMode =
    ws.capacity_mode === "absorb_all" ? "absorb_all" : "capacity";
  return {
    id: String(ws.id),
    name: String(ws.name),
    role,
    roundingStep: Number(ws.rounding_step ?? 1),
    capacityMode,
    createdAt: String(ws.created_at),
    isDemo: Boolean(ws.is_demo ?? false),
  };
}

export async function listMyWorkspaces(
  client: SupabaseClient,
): Promise<Workspace[]> {
  try {
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user) return [];

    const { data, error } = await client
      .from("workspace_members")
      .select(SELECT_MEMBER)
      .eq("user_id", user.id);
    if (error) throw error;
    return (data ?? []).map((r) =>
      mapMemberRow(r as unknown as Record<string, unknown>),
    );
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function createWorkspaceWithInitialData(
  client: SupabaseClient,
  name: string,
): Promise<Workspace> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppFailure("validation", "Nama usaha wajib diisi.", {
      actionHint: "Masukkan nama kedai atau usaha Anda terlebih dahulu.",
    });
  }
  try {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) {
      throw new AppFailure("auth", "Sesi login Anda tidak aktif.");
    }
    const { data: workspaceId, error: rpcError } = await client.rpc(
      "create_workspace_with_initial_data",
      { p_name: trimmed },
    );
    if (rpcError) throw rpcError;

    const { data: row, error } = await client
      .from("workspace_members")
      .select(SELECT_MEMBER)
      .eq("workspace_id", String(workspaceId))
      .eq("user_id", user.id)
      .single();
    if (error) throw error;
    return mapMemberRow(row as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

export async function updateWorkspaceSettings(
  client: SupabaseClient,
  workspaceId: string,
  patch: { roundingStep?: number; capacityMode?: CapacityMode },
): Promise<Workspace> {
  if (patch.roundingStep !== undefined && patch.roundingStep < 1) {
    throw new AppFailure("validation", "Langkah pembulatan minimal 1");
  }
  try {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) throw new AppFailure("auth", "Sesi login Anda tidak aktif.");

    const payload: Record<string, unknown> = {};
    if (patch.roundingStep !== undefined) {
      payload.rounding_step = patch.roundingStep;
    }
    if (patch.capacityMode !== undefined) {
      payload.capacity_mode = patch.capacityMode;
    }

    const { error: updErr } = await client
      .from("workspaces")
      .update(payload)
      .eq("id", workspaceId);
    if (updErr) throw updErr;

    const { data: row, error } = await client
      .from("workspace_members")
      .select(SELECT_MEMBER)
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id)
      .single();
    if (error) throw error;
    return mapMemberRow(row as unknown as Record<string, unknown>);
  } catch (error) {
    throw mapAppError(error);
  }
}

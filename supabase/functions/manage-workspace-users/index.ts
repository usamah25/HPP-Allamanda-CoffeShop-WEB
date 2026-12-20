import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function resolveEnvKey(plainVar: string, jsonVar: string): string {
  const plain = Deno.env.get(plainVar);
  if (plain && plain.trim().length > 0) return plain.trim();
  const raw = Deno.env.get(jsonVar);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const first = Object.values(parsed)[0];
      if (first) return first;
    } catch {
      // ignore malformed JSON
    }
  }
  return "";
}

type Role = "owner" | "admin";

interface ManageRequestBody {
  action?: "list" | "create" | "reset_password" | "remove_member";
  workspaceId?: string;
  email?: string;
  password?: string;
  newPassword?: string;
  role?: Role;
  fullName?: string;
  targetUserId?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Metode tidak diizinkan." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const publicKey = resolveEnvKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = resolveEnvKey(
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEYS",
  );

  if (!supabaseUrl || !publicKey || !secretKey) {
    return jsonResponse(
      { error: "Konfigurasi server autentikasi belum lengkap." },
      500,
    );
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (!token) {
    return jsonResponse(
      { error: "Sesi login tidak ditemukan. Silakan masuk ulang." },
      401,
    );
  }

  let body: ManageRequestBody;
  try {
    body = (await req.json()) as ManageRequestBody;
  } catch {
    return jsonResponse({ error: "Format permintaan tidak valid." }, 400);
  }

  const workspaceId = (body.workspaceId ?? "").trim();
  if (!UUID_RE.test(workspaceId)) {
    return jsonResponse({ error: "ID usaha tidak valid." }, 400);
  }

  // 1. Cryptographically validate caller session JWT against Supabase Auth
  const authClient = createClient(supabaseUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user: caller },
    error: callerError,
  } = await authClient.auth.getUser(token);

  if (callerError || !caller) {
    return jsonResponse(
      { error: "Sesi login berakhir atau tidak valid. Silakan masuk ulang." },
      401,
    );
  }

  // 2. Server-side privileged client (never exposed to browser)
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 3. Enforce Owner RBAC strictly from workspace_members table (never trust user_metadata)
  const { data: callerMembership, error: memberErr } = await adminClient
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", caller.id)
    .maybeSingle();

  if (memberErr) {
    return jsonResponse(
      { error: "Gagal memeriksa hak akses usaha." },
      500,
    );
  }
  if (!callerMembership || callerMembership.role !== "owner") {
    return jsonResponse(
      {
        error:
          "Akses ditolak. Hanya Pemilik (Owner) yang dapat mengelola akun pengguna.",
      },
      403,
    );
  }

  const action = body.action;

  // ---------------- ACTION: LIST ----------------
  if (action === "list") {
    const { data: rows, error: listErr } = await adminClient
      .from("workspace_members")
      .select("user_id, role, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true });

    if (listErr) {
      return jsonResponse({ error: "Gagal memuat daftar pengguna." }, 500);
    }

    const enriched = await Promise.all(
      (rows ?? []).map(async (row) => {
        const { data: uData } = await adminClient.auth.admin.getUserById(
          row.user_id,
        );
        const u = uData?.user;
        const meta = (u?.user_metadata ?? {}) as Record<string, unknown>;
        return {
          userId: String(row.user_id),
          email: u?.email ?? "(email tidak tersedia)",
          fullName:
            typeof meta.full_name === "string" ? meta.full_name.trim() : "",
          role: row.role === "owner" ? ("owner" as const) : ("admin" as const),
          createdAt: String(row.created_at),
          lastSignInAt: u?.last_sign_in_at ?? null,
          isCurrentUser: row.user_id === caller.id,
        };
      }),
    );

    enriched.sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return a.createdAt.localeCompare(b.createdAt);
    });

    return jsonResponse({ members: enriched }, 200);
  }

  // ---------------- ACTION: CREATE ----------------
  if (action === "create") {
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const role: Role = body.role === "owner" ? "owner" : "admin";
    const fullName = (body.fullName ?? "").trim().slice(0, 80);

    if (!EMAIL_RE.test(email)) {
      return jsonResponse({ error: "Format email tidak valid." }, 400);
    }
    if (password.length < 6) {
      return jsonResponse(
        { error: "Kata sandi minimal 6 karakter." },
        400,
      );
    }
    if (password.length > 128) {
      return jsonResponse(
        { error: "Kata sandi maksimal 128 karakter." },
        400,
      );
    }

    const { data: created, error: createErr } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: fullName ? { full_name: fullName } : {},
      });

    let targetUserId: string | null = created?.user?.id ?? null;
    let isFreshUser = Boolean(targetUserId);

    if (createErr || !targetUserId) {
      const msg = (createErr?.message ?? "").toLowerCase();
      if (
        msg.includes("already") ||
        msg.includes("exists") ||
        msg.includes("registered")
      ) {
        // Safely check if this exact email was previously revoked from THIS SAME workspace
        // and has zero active workspace memberships. Never hijack accounts of other workspaces.
        let matchedRevokedId: string | null = null;
        const { data: pageData } = await adminClient.auth.admin.listUsers({
          page: 1,
          perPage: 1000,
        });
        const existingUser = (pageData?.users ?? []).find(
          (u) => (u.email ?? "").toLowerCase() === email,
        );
        if (existingUser) {
          const appMeta = (existingUser.app_metadata ?? {}) as Record<
            string,
            unknown
          >;
          if (appMeta.revoked_from_workspace === workspaceId) {
            const { count } = await adminClient
              .from("workspace_members")
              .select("workspace_id", { count: "exact", head: true })
              .eq("user_id", existingUser.id);
            if ((count ?? 0) === 0) {
              matchedRevokedId = existingUser.id;
            }
          }
        }

        if (!matchedRevokedId) {
          return jsonResponse(
            {
              error:
                "Email tersebut sudah terdaftar. Gunakan alamat email lain.",
            },
            409,
          );
        }

        const { error: reactivateErr } =
          await adminClient.auth.admin.updateUserById(matchedRevokedId, {
            password,
            ban_duration: "none",
            email_confirm: true,
            user_metadata: fullName ? { full_name: fullName } : {},
            app_metadata: { revoked_from_workspace: null },
          });
        if (reactivateErr) {
          return jsonResponse(
            { error: "Gagal mengaktifkan ulang akun pengguna." },
            500,
          );
        }
        targetUserId = matchedRevokedId;
        isFreshUser = false;
      } else {
        return jsonResponse(
          { error: createErr?.message ?? "Gagal membuat akun pengguna baru." },
          400,
        );
      }
    }

    const { error: insertErr } = await adminClient
      .from("workspace_members")
      .insert({
        workspace_id: workspaceId,
        user_id: targetUserId,
        role,
      });

    if (insertErr) {
      if (isFreshUser) {
        await adminClient.auth.admin.deleteUser(targetUserId);
      }
      return jsonResponse(
        { error: "Gagal menambahkan pengguna ke usaha." },
        500,
      );
    }

    return jsonResponse(
      {
        member: {
          userId: targetUserId,
          email,
          fullName,
          role,
          createdAt: new Date().toISOString(),
          lastSignInAt: null,
          isCurrentUser: false,
        },
      },
      201,
    );
  }

  // ---------------- ACTION: RESET PASSWORD (ADMIN ONLY) ----------------
  if (action === "reset_password") {
    const targetUserId = (body.targetUserId ?? "").trim();
    const newPassword = body.newPassword ?? "";

    if (!UUID_RE.test(targetUserId)) {
      return jsonResponse({ error: "ID pengguna tidak valid." }, 400);
    }
    if (targetUserId === caller.id) {
      return jsonResponse(
        {
          error:
            "Untuk mengganti kata sandi Anda sendiri, gunakan tombol Ganti Kata Sandi di header.",
        },
        400,
      );
    }
    if (newPassword.length < 6) {
      return jsonResponse(
        { error: "Kata sandi baru minimal 6 karakter." },
        400,
      );
    }
    if (newPassword.length > 128) {
      return jsonResponse(
        { error: "Kata sandi baru maksimal 128 karakter." },
        400,
      );
    }

    const { data: targetMember, error: targetErr } = await adminClient
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (targetErr) {
      return jsonResponse({ error: "Gagal memeriksa data pengguna." }, 500);
    }
    if (!targetMember) {
      return jsonResponse(
        { error: "Pengguna tidak ditemukan pada usaha ini." },
        404,
      );
    }
    if (targetMember.role !== "admin") {
      return jsonResponse(
        {
          error:
            "Kata sandi sesama Pemilik (Owner) hanya dapat diubah oleh pemilik akun sendiri.",
        },
        403,
      );
    }

    const { error: updErr } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      { password: newPassword },
    );

    if (updErr) {
      return jsonResponse(
        { error: updErr.message ?? "Gagal mengganti kata sandi Admin." },
        400,
      );
    }

    return jsonResponse({ ok: true }, 200);
  }

  // ---------------- ACTION: REMOVE MEMBER (ADMIN ONLY) ----------------
  if (action === "remove_member") {
    const targetUserId = (body.targetUserId ?? "").trim();

    if (!UUID_RE.test(targetUserId)) {
      return jsonResponse({ error: "ID pengguna tidak valid." }, 400);
    }
    if (targetUserId === caller.id) {
      return jsonResponse(
        { error: "Anda tidak dapat mencabut akses akun Anda sendiri." },
        400,
      );
    }

    const { data: targetMember, error: targetErr } = await adminClient
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (targetErr) {
      return jsonResponse({ error: "Gagal memeriksa data pengguna." }, 500);
    }
    if (!targetMember) {
      return jsonResponse(
        { error: "Pengguna tidak ditemukan pada usaha ini." },
        404,
      );
    }
    if (targetMember.role !== "admin") {
      return jsonResponse(
        { error: "Akses akun Pemilik (Owner) tidak dapat dicabut." },
        403,
      );
    }

    const { error: delErr } = await adminClient
      .from("workspace_members")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("user_id", targetUserId);

    if (delErr) {
      return jsonResponse({ error: "Gagal mencabut akses pengguna." }, 500);
    }

    // Check if the user belongs to any other workspace. If not, ban auth login while
    // keeping auth.users intact so historical HPP/expense audit references stay valid.
    const { count: remainingCount } = await adminClient
      .from("workspace_members")
      .select("workspace_id", { count: "exact", head: true })
      .eq("user_id", targetUserId);

    if ((remainingCount ?? 0) === 0) {
      await adminClient.auth.admin.updateUserById(targetUserId, {
        ban_duration: "876000h",
        app_metadata: { revoked_from_workspace: workspaceId },
      });
    }

    return jsonResponse({ ok: true }, 200);
  }

  return jsonResponse({ error: "Aksi tidak dikenali." }, 400);
});

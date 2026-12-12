import { describe, expect, it } from "vitest";
import { mapAppError } from "@/lib/errors";

describe("mapAppError", () => {
  it("maps invalid credentials to Indonesian auth failure", () => {
    const f = mapAppError({
      name: "AuthApiError",
      code: "invalid_credentials",
      message: "Invalid login credentials",
    });
    expect(f.kind).toBe("auth");
    expect(f.message).toBe("Email atau kata sandi salah.");
  });

  it("maps RLS 42501 and FK 23503 recipe_items cleanly", () => {
    const rls = mapAppError({ code: "42501", message: "permission denied" });
    expect(rls.kind).toBe("permission");

    const fk = mapAppError({
      code: "23503",
      message: 'violates foreign key constraint "recipe_items_ingredient_fkey"',
    });
    expect(fk.kind).toBe("validation");
    expect(fk.message).toContain("masih digunakan pada resep");
  });

  it("preserves P0001 ABC validation message with actionable hint", () => {
    const f = mapAppError({
      code: "P0001",
      message: "Resep minimal harus memiliki 1 bahan baku",
    });
    expect(f.kind).toBe("validation");
    expect(f.actionHint).toContain("tab Resep");
  });
});

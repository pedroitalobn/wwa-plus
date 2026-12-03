import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureSuperAdmin } from "../providers/auth/better-auth/super-admin.ts";
import { createTestDatabase, type TestDatabase } from "../providers/database/postgres/testing.ts";

const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;

describe.skipIf(ADMIN_URL === undefined)("super admin pelo ambiente (spec 008)", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
  });

  const stateOf = async (email: string) => {
    const [user] = await db.query<{ id: string; name: string; email_verified: boolean }>(
      "select id, name, email_verified from users where email = $1",
      [email],
    );
    const [account] = await db.query<{ password: string }>(
      "select password from accounts where user_id = $1 and provider_id = 'credential'",
      [user?.id],
    );
    const [staff] = await db.query<{ role: string }>("select role from staff_members where user_id = $1", [user?.id]);
    return { user, password: account?.password ?? "", role: staff?.role };
  };

  it("cria com e-mail confirmado, senha do Better Auth e papel super_admin; repetir não muda nada", async () => {
    const input = { email: "Admin@WWA.plus", name: "Admin WWA", password: "senha-forte-do-admin-1" };
    expect(await ensureSuperAdmin(db.ownerUrl, input)).toBe("created");
    const state = await stateOf("admin@wwa.plus");
    expect(state.user).toMatchObject({ name: "Admin WWA", email_verified: true });
    expect(state.role).toBe("super_admin");
    expect(state.password).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    expect(await ensureSuperAdmin(db.ownerUrl, input)).toBe("unchanged");
    expect((await stateOf("admin@wwa.plus")).password).toBe(state.password);
    const audit = await db.query<{ action: string }>("select action from staff_audit_log where actor_id = $1", [
      state.user?.id,
    ]);
    expect(audit.map((a) => a.action)).toEqual(["staff.super_admin_ensured"]);
  });

  it("senha nova no ambiente troca a senha e encerra as sessões; promove quem já era staff de outro papel", async () => {
    const before = await stateOf("admin@wwa.plus");
    await db.query(
      "insert into sessions (user_id, token, expires_at) values ($1, 'sessao-velha', now() + interval '1 day')",
      [before.user?.id],
    );
    await db.query("update staff_members set role = 'support' where user_id = $1", [before.user?.id]);
    const input = { email: "admin@wwa.plus", name: "Admin WWA", password: "outra-senha-forte-2" };
    expect(await ensureSuperAdmin(db.ownerUrl, input)).toBe("password_rotated");
    const after = await stateOf("admin@wwa.plus");
    expect(after.password).not.toBe(before.password);
    // O hash novo aceita a senha nova (repetir não muda nada) e não aceita mais a antiga (voltar a ela troca de novo).
    expect(await ensureSuperAdmin(db.ownerUrl, input)).toBe("unchanged");
    expect(await ensureSuperAdmin(db.ownerUrl, { ...input, password: "senha-forte-do-admin-1" })).toBe(
      "password_rotated",
    );
    expect(await ensureSuperAdmin(db.ownerUrl, input)).toBe("password_rotated");
    expect(after.role).toBe("super_admin");
    expect(await db.query("select 1 from sessions where user_id = $1", [after.user?.id])).toEqual([]);
  });

  it("nome de usuário pelo ambiente (spec 164): aplica, recusa inválido e recusa o de outra pessoa", async () => {
    const input = { email: "admin@wwa.plus", name: "Admin WWA", password: "outra-senha-forte-2" };
    const [generated] = await db.query<{ username: string }>("select username from users where email = $1", [
      input.email,
    ]);
    expect(generated?.username).toBe("adminwwa");
    expect(await ensureSuperAdmin(db.ownerUrl, { ...input, username: "Admin" })).toBe("unchanged");
    const [renamed] = await db.query<{ username: string }>("select username from users where email = $1", [
      input.email,
    ]);
    expect(renamed?.username).toBe("admin");
    await expect(ensureSuperAdmin(db.ownerUrl, { ...input, username: "a b" })).rejects.toThrow(
      "WWA_SUPER_ADMIN_USERNAME",
    );
    await db.query("insert into users (email, name, username) values ('outra@wwa.plus', 'Outra', 'chefe')");
    await expect(ensureSuperAdmin(db.ownerUrl, { ...input, username: "chefe" })).rejects.toThrow("outra pessoa");
  });

  it("recusa e-mail inválido e senha curta", async () => {
    await expect(
      ensureSuperAdmin(db.ownerUrl, { email: "admin", name: "x", password: "senha-forte-123" }),
    ).rejects.toThrow("WWA_SUPER_ADMIN_EMAIL");
    await expect(ensureSuperAdmin(db.ownerUrl, { email: "a@wwa.plus", name: "x", password: "curta" })).rejects.toThrow(
      "WWA_SUPER_ADMIN_PASSWORD",
    );
  });
});

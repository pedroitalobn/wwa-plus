import { createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  type BetterAuthService,
  createBetterAuth,
  createDevOutbox,
  createPostgresTenancy,
  createTestDatabase,
  type DevOutbox,
  type PostgresTenancy,
  type TestDatabase,
} from "@wwa/adapters";
import { DEV_IDS, firstIdentity, type HealthPort } from "@wwa/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { authMessages } from "./emails.ts";

/** Integração do auth (spec 003) contra Postgres real; roda com WWA_TEST_DATABASE_URL (CI: job banco). */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;
const PUBLIC = "http://localhost:5310";
// Gerados na hora: nada parecido com segredo fica no repositório (Gitleaks).
const AUTH_SECRET = randomBytes(32).toString("hex");
const OTHER_PASSWORD = `qualquer-${randomUUID()}`;

/** TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos) para o teste agir como o aplicativo autenticador. */
function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secretBase32.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((b) => Number.parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = (hmac.at(-1) ?? 0) & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

describe.skipIf(ADMIN_URL === undefined)("auth com Postgres (spec 003)", () => {
  let db: TestDatabase;
  let tenancy: PostgresTenancy;
  let auth: BetterAuthService;
  let outbox: DevOutbox;
  let app: ReturnType<typeof createApp>;

  const call = (
    path: string,
    init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
  ) =>
    app.fetch(
      new Request(`${PUBLIC}${path}`, {
        method: init.method ?? (init.body === undefined ? "GET" : "POST"),
        headers: {
          origin: PUBLIC,
          "content-type": "application/json",
          "accept-language": "pt-BR",
          ...(init.cookie ? { cookie: init.cookie } : {}),
          ...init.headers,
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      }),
    );
  const cookiesOf = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
  const rpc = async (path: string, cookie: string, json: unknown = {}, headers: Record<string, string> = {}) => {
    const r = await call(`/rpc/${path}`, { body: { json }, cookie, headers });
    return { status: r.status, body: ((await r.json()) as { json: unknown }).json as Record<string, unknown> };
  };

  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
    tenancy = createPostgresTenancy(db.appUrl);
    outbox = createDevOutbox();
    auth = createBetterAuth({
      connectionString: db.authUrl,
      publicUrl: PUBLIC,
      secret: AUTH_SECRET,
      production: false,
      email: outbox.sender,
      messages: authMessages,
      phone: outbox.phone,
      // o fluxo completo faz mais de 5 logins por minuto; o limite padrão tem teste próprio abaixo
      signInAttemptsPerMinute: 50,
    });
    const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
    app = createApp({
      ports: [up("database"), up("messaging")],
      config: { version: "1.0.0", environment: "test" },
      tenancy: {
        store: tenancy.store,
        identities: firstIdentity(auth.sessions, tenancy.devIdentities),
        devIdentities: null,
      },
      auth,
      devOutbox: outbox,
    });
  }, 120_000);

  afterAll(async () => {
    await auth?.close();
    await tenancy?.close();
    await db?.drop();
  });

  const email = "Carla.Nova@Exemplo.com";
  const password = `senha-${randomUUID()}`;

  it("cria conta, exige confirmação, confirma e entra", async () => {
    const signUp = await call("/api/auth/sign-up/email", { body: { name: "Carla Nova", email, password } });
    expect(signUp.status).toBe(200);
    const [message] = outbox.list(email);
    expect(message?.subject).toBe("Confirme seu e-mail no WWA+");
    const link = /https?:\/\/\S+/.exec(message?.text ?? "")?.[0] ?? "";
    expect(link).toContain("/api/auth/verify-email?token=");

    const early = await call("/api/auth/sign-in/email", { body: { email, password } });
    expect(early.status).toBe(403);
    expect(((await early.json()) as { code: string }).code).toBe("EMAIL_NOT_VERIFIED");

    const verify = await call(new URL(link).pathname + new URL(link).search);
    expect([200, 302]).toContain(verify.status);

    const signIn = await call("/api/auth/sign-in/email", { body: { email, password } });
    expect(signIn.status).toBe(200);
    const cookie = cookiesOf(signIn);
    expect(signIn.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const me = await rpc("tenancy/context", cookie);
    expect(me.body).toMatchObject({
      user: { name: "Carla Nova", email: "carla.nova@exemplo.com", twoFactorEnabled: false },
    });

    const [stored] = await db.query<{ password: string }>(
      "select password from accounts where provider_id = 'credential'",
    );
    expect(stored?.password).toBeDefined();
    expect(stored?.password).not.toContain(password);
  });

  it("senha errada e e-mail inexistente dão a mesma resposta", async () => {
    const wrong = await call("/api/auth/sign-in/email", { body: { email, password: `outra-${randomUUID()}` } });
    const unknown = await call("/api/auth/sign-in/email", { body: { email: "ninguem@exemplo.com", password } });
    expect(wrong.status).toBe(unknown.status);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("2FA: liga, e o próximo login pede o código; organização com 2FA obrigatório barra quem não tem", async () => {
    const signIn = await call("/api/auth/sign-in/email", { body: { email, password } });
    const cookie = cookiesOf(signIn);
    const [user] = await db.query<{ id: string }>("select id from users where email = $1", [email.toLowerCase()]);
    await db.query("insert into organization_members (organization_id, user_id) values ($1, $2)", [
      DEV_IDS.alfaVarejo,
      user?.id,
    ]);
    await db.query("update organizations set require_two_factor = true where id = $1", [DEV_IDS.alfaVarejo]);
    const ws = { "x-wwa-workspace": DEV_IDS.atendimento };
    const blocked = await rpc("notes/list", cookie, {}, ws);
    expect(blocked.body).toMatchObject({ code: "TWO_FACTOR_REQUIRED" });

    const enable = await call("/api/auth/two-factor/enable", { body: { password }, cookie });
    expect(enable.status).toBe(200);
    const { totpURI, backupCodes } = (await enable.json()) as { totpURI: string; backupCodes: string[] };
    expect(backupCodes.length).toBeGreaterThan(0);
    const secret = new URL(totpURI).searchParams.get("secret") ?? "";
    const verify = await call("/api/auth/two-factor/verify-totp", { body: { code: totp(secret) }, cookie });
    expect(verify.status).toBe(200);
    const cookieAfter = cookiesOf(verify) || cookie;
    expect((await rpc("notes/list", cookieAfter, {}, ws)).status).toBe(200);

    const again = await call("/api/auth/sign-in/email", { body: { email, password } });
    expect(await again.json()).toMatchObject({ twoFactorRedirect: true });
    const pending = cookiesOf(again);
    expect((await rpc("tenancy/context", pending)).body).toMatchObject({ code: "UNAUTHORIZED" });
    const second = await call("/api/auth/two-factor/verify-totp", { body: { code: totp(secret) }, cookie: pending });
    expect(second.status).toBe(200);
    expect((await rpc("tenancy/context", cookiesOf(second))).body).toMatchObject({ user: { twoFactorEnabled: true } });

    const events = await db.query<{ action: string }>(
      "select action from security_events where user_id = $1 order by at",
      [user?.id],
    );
    expect(events.map((e) => e.action)).toContain("two_factor.enable_started");
    const [tf] = await db.query<{ secret: string }>("select secret from two_factors where user_id = $1", [user?.id]);
    expect(tf?.secret).not.toBe(secret);
  });

  it("limite padrão: a sexta tentativa de login no mesmo minuto é recusada", async () => {
    const strict = createBetterAuth({
      connectionString: db.authUrl,
      publicUrl: PUBLIC,
      secret: AUTH_SECRET,
      production: false,
      email: outbox.sender,
      messages: authMessages,
    });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const r = await strict.handler(
          new Request(`${PUBLIC}/api/auth/sign-in/email`, {
            method: "POST",
            headers: { origin: PUBLIC, "content-type": "application/json", "x-forwarded-for": "203.0.113.77" },
            body: JSON.stringify({ email: "ninguem@exemplo.com", password: OTHER_PASSWORD }),
          }),
        );
        statuses.push(r.status);
      }
      expect(
        statuses.slice(0, 5).every((s) => s !== 429),
        JSON.stringify(statuses),
      ).toBe(true);
      expect(statuses[5]).toBe(429);
      // outro IP de cliente tem o próprio limite
      const other = await strict.handler(
        new Request(`${PUBLIC}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { origin: PUBLIC, "content-type": "application/json", "x-forwarded-for": "198.51.100.9" },
          body: JSON.stringify({ email: "ninguem@exemplo.com", password: OTHER_PASSWORD }),
        }),
      );
      expect(other.status).not.toBe(429);
    } finally {
      await strict.close();
    }
  });

  it("um escritório inteiro atrás do mesmo IP lê a própria sessão sem esbarrar no limite", async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 130; i += 1)
      statuses.add((await call("/api/auth/get-session", { headers: { "x-forwarded-for": "203.0.113.9" } })).status);
    expect([...statuses]).toEqual([200]);
  });

  it("a identidade de desenvolvimento continua valendo sem cookie (fora de produção)", async () => {
    const r = await rpc("tenancy/context", "", {}, { "x-wwa-dev-user": DEV_IDS.bruno });
    expect(r.body).toMatchObject({ user: { name: "Bruno Beta" } });
  });
});

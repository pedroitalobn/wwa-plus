import { randomBytes, randomUUID } from "node:crypto";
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
import { firstIdentity, type HealthPort } from "@wwa/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { authMessages } from "./emails.ts";

/** Entrada por usuário, celular e link (spec 164) contra Postgres real; roda com WWA_TEST_DATABASE_URL (CI: job banco). */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;
const PUBLIC = "http://localhost:5310";
const AUTH_SECRET = randomBytes(32).toString("hex");

describe.skipIf(ADMIN_URL === undefined)("entrada por usuário, celular e link (spec 164)", () => {
  let db: TestDatabase;
  let tenancy: PostgresTenancy;
  let auth: BetterAuthService;
  let outbox: DevOutbox;
  let app: ReturnType<typeof createApp>;
  // Cada teste fala de um IP próprio: os limites por minuto (3 pedidos de link, código e troca de senha) não se misturam.
  let ip = "";

  const call = (path: string, init: { body?: unknown; cookie?: string } = {}) =>
    app.fetch(
      new Request(`${PUBLIC}${path}`, {
        method: init.body === undefined ? "GET" : "POST",
        redirect: "manual",
        headers: {
          origin: PUBLIC,
          "content-type": "application/json",
          "accept-language": "pt-BR",
          "x-forwarded-for": ip,
          ...(init.cookie ? { cookie: init.cookie } : {}),
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      }),
    );
  const cookiesOf = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
  const linkIn = (text: string | undefined) => /https?:\/\/\S+/.exec(text ?? "")?.[0];
  const pathOf = (link: string) => new URL(link).pathname + new URL(link).search;
  const signedIn = async (cookie: string) => {
    const r = await call("/api/auth/get-session", { cookie });
    return ((await r.json()) as { user?: { id: string } } | null)?.user?.id ?? null;
  };

  /** Cria a conta, confirma o e-mail pelo link e devolve a sessão. */
  const person = async (name: string, email: string, password: string) => {
    expect((await call("/api/auth/sign-up/email", { body: { name, email, password } })).status).toBe(200);
    const link = linkIn(outbox.list(email)[0]?.text) ?? "";
    await call(pathOf(link));
    const signIn = await call("/api/auth/sign-in/email", { body: { email, password } });
    expect(signIn.status).toBe(200);
    const [row] = await db.query<{ id: string; username: string }>("select id, username from users where email = $1", [
      email,
    ]);
    return { id: row?.id ?? "", username: row?.username ?? "", cookie: cookiesOf(signIn) };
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

  it("nome de usuário: gerado no cadastro sem acento, único, trocável e usado para entrar", async () => {
    ip = "203.0.113.10";
    const password = `senha-${randomUUID()}`;
    const ana = await person("Ana Lúcia", "ana@exemplo.com", password);
    expect(ana.username).toBe("analucia");
    const other = await person("Ana Lucia", "ana2@exemplo.com", `senha-${randomUUID()}`);
    expect(other.username).toMatch(/^analucia_[0-9a-f]{4,}$/);

    const byName = await call("/api/auth/sign-in/username", { body: { username: "AnaLucia", password } });
    expect(byName.status).toBe(200);
    expect(await signedIn(cookiesOf(byName))).toBe(ana.id);

    const wrong = await call("/api/auth/sign-in/username", {
      body: { username: "analucia", password: "errada-0000000" },
    });
    const unknown = await call("/api/auth/sign-in/username", { body: { username: "ninguem", password } });
    expect(wrong.status).toBe(unknown.status);
    expect(await wrong.json()).toEqual(await unknown.json());

    const taken = await call("/api/auth/update-user", { body: { username: other.username }, cookie: ana.cookie });
    expect(taken.status).toBeGreaterThanOrEqual(400);
    const renamed = await call("/api/auth/update-user", { body: { username: "ana.l" }, cookie: ana.cookie });
    expect(renamed.status).toBe(200);
    const [row] = await db.query<{ username: string }>("select username from users where id = $1", [ana.id]);
    expect(row?.username).toBe("ana.l");
    const events = await db.query<{ action: string }>("select action from security_events where user_id = $1", [
      ana.id,
    ]);
    expect(events.map((e) => e.action)).toContain("username.changed");
  });

  it("link no e-mail: entra sem senha, aceita o nome de usuário e não cria conta nem pula o 2FA", async () => {
    ip = "203.0.113.11";
    const bia = await person("Bia Link", "bia@exemplo.com", `senha-${randomUUID()}`);
    expect(
      (await call("/api/auth/sign-in/magic-link", { body: { email: bia.username, callbackURL: "/" } })).status,
    ).toBe(200);
    const [mail] = outbox.list("bia@exemplo.com");
    expect(mail?.subject).toBe("Seu link de acesso ao WWA+");
    const opened = await call(pathOf(linkIn(mail?.text) ?? ""));
    expect([200, 302]).toContain(opened.status);
    expect(await signedIn(cookiesOf(opened))).toBe(bia.id);

    const before = outbox.list().length;
    const nobody = await call("/api/auth/sign-in/magic-link", {
      body: { email: "ninguem@exemplo.com", callbackURL: "/" },
    });
    const nobodyByName = await call("/api/auth/sign-in/magic-link", { body: { email: "ninguem", callbackURL: "/" } });
    expect(nobody.status).toBe(200);
    expect(nobodyByName.status).toBe(200);
    expect(outbox.list().length).toBe(before);
    const [{ count } = { count: "0" }] = await db.query<{ count: string }>(
      "select count(*) from users where email like 'ninguem%'",
    );
    expect(count).toBe("0");

    ip = "203.0.113.12";
    await db.query("update users set two_factor_enabled = true where id = $1", [bia.id]);
    await call("/api/auth/sign-in/magic-link", { body: { email: "bia@exemplo.com", callbackURL: "/" } });
    const [blocked] = outbox.list("bia@exemplo.com");
    expect(blocked?.subject).toBe("Entre no WWA+ com senha e código");
    expect(linkIn(blocked?.text)).toBeUndefined();
  });

  it("esqueci a senha: o link troca a senha e encerra todas as sessões", async () => {
    ip = "203.0.113.13";
    const oldPassword = `senha-${randomUUID()}`;
    const caio = await person("Caio Troca", "caio@exemplo.com", oldPassword);
    expect(await signedIn(caio.cookie)).toBe(caio.id);

    const before = outbox.list().length;
    expect(
      (await call("/api/auth/request-password-reset", { body: { email: "ninguem@exemplo.com", redirectTo: "/" } }))
        .status,
    ).toBe(200);
    expect(outbox.list().length).toBe(before);

    const request = await call("/api/auth/request-password-reset", {
      body: { email: caio.username, redirectTo: `${PUBLIC}/reset-password` },
    });
    expect(request.status).toBe(200);
    const [mail] = outbox.list("caio@exemplo.com");
    expect(mail?.subject).toBe("Troque sua senha do WWA+");
    const opened = await call(pathOf(linkIn(mail?.text) ?? ""));
    expect(opened.status).toBe(302);
    const token = new URL(opened.headers.get("location") ?? "", PUBLIC).searchParams.get("token") ?? "";
    expect(token).not.toBe("");

    const newPassword = `nova-${randomUUID()}`;
    expect((await call("/api/auth/reset-password", { body: { token, newPassword } })).status).toBe(200);
    expect(await signedIn(caio.cookie)).toBeNull();
    expect(
      (await call("/api/auth/sign-in/email", { body: { email: "caio@exemplo.com", password: oldPassword } })).status,
    ).toBe(401);
    expect(
      (await call("/api/auth/sign-in/email", { body: { email: "caio@exemplo.com", password: newPassword } })).status,
    ).toBe(200);
    const events = await db.query<{ action: string }>("select action from security_events where user_id = $1", [
      caio.id,
    ]);
    expect(events.map((e) => e.action)).toContain("password.reset");
  });

  it("celular: cadastra com código e entra com outro código; celular sem conta não recebe nada; 2FA barra", async () => {
    ip = "203.0.113.14";
    const phone = "+5511999990001";
    const dani = await person("Dani Celular", "dani@exemplo.com", `senha-${randomUUID()}`);
    const codeOf = () => /\b(\d{6})\b/.exec(outbox.list(phone)[0]?.text ?? "")?.[1] ?? "";

    expect(
      (await call("/api/auth/phone-number/send-otp", { body: { phoneNumber: phone }, cookie: dani.cookie })).status,
    ).toBe(200);
    const confirm = await call("/api/auth/phone-number/verify", {
      body: { phoneNumber: phone, code: codeOf(), updatePhoneNumber: true },
      cookie: dani.cookie,
    });
    expect(confirm.status).toBe(200);
    const [row] = await db.query<{ phone_number: string; phone_number_verified: boolean }>(
      "select phone_number, phone_number_verified from users where id = $1",
      [dani.id],
    );
    expect(row).toEqual({ phone_number: phone, phone_number_verified: true });

    ip = "203.0.113.15";
    expect((await call("/api/auth/phone-number/send-otp", { body: { phoneNumber: phone } })).status).toBe(200);
    const signIn = await call("/api/auth/phone-number/verify", { body: { phoneNumber: phone, code: codeOf() } });
    expect(signIn.status).toBe(200);
    expect(await signedIn(cookiesOf(signIn))).toBe(dani.id);

    const before = outbox.list().length;
    expect((await call("/api/auth/phone-number/send-otp", { body: { phoneNumber: "+5511988887777" } })).status).toBe(
      200,
    );
    expect(outbox.list().length).toBe(before);
    expect((await call("/api/auth/phone-number/send-otp", { body: { phoneNumber: "11999990001" } })).status).toBe(400);

    ip = "203.0.113.16";
    await db.query("update users set two_factor_enabled = true where id = $1", [dani.id]);
    await call("/api/auth/phone-number/send-otp", { body: { phoneNumber: phone } });
    expect(outbox.list(phone)[0]?.text).toContain("verificação em duas etapas");
    const refused = await call("/api/auth/phone-number/verify", { body: { phoneNumber: phone, code: "123456" } });
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe("TWO_FACTOR_USE_PASSWORD");
  });

  it("atrás dos proxies (Traefik e Caddy), cada cliente tem o próprio limite e um IP forjado à esquerda não muda nada", async () => {
    const reset = () =>
      call("/api/auth/request-password-reset", { body: { email: "ninguem@exemplo.com", redirectTo: "/" } });
    ip = "203.0.113.30, 172.18.0.4, 10.0.1.7";
    for (let i = 0; i < 3; i++) expect((await reset()).status).toBe(200);
    expect((await reset()).status).toBe(429);
    ip = "198.51.100.99, 203.0.113.30, 172.18.0.4";
    expect((await reset()).status).toBe(429);
    ip = "203.0.113.31, 172.18.0.4, 10.0.1.7";
    expect((await reset()).status).toBe(200);
  });

  it("a API de negócio não lê o celular", async () => {
    const [can] = await db.query<{ phone: boolean; username: boolean }>(
      `select has_column_privilege('wwa_app', 'users', 'phone_number', 'select') as phone,
              has_column_privilege('wwa_app', 'users', 'username', 'select') as username`,
    );
    expect(can).toEqual({ phone: false, username: true });
  });
});

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { listAudit, resolveTenant } from "../tenancy/programs.ts";
import type { TenancyStore } from "../tenancy/types.ts";
import { createProxyProfile, listProxyProfiles, removeProxyProfile, scrapePage, testProxyProfile } from "./programs.ts";
import { type ProxySpec, ScraperError, type SecretBox, type WebScraper } from "./types.ts";
import { urlProblem } from "./url.ts";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.result(effect));
const ok = async <A, E>(effect: Effect.Effect<A, E>): Promise<A> => {
  const r = await run(effect);
  if (r._tag !== "Success") throw new Error(`esperava sucesso: ${JSON.stringify(r.failure)}`);
  return r.success;
};
const failure = async <A, E>(effect: Effect.Effect<A, E>) => {
  const r = await run(effect);
  return r._tag === "Failure" ? (r.failure as unknown) : "Success";
};

/** Cofre falso: reversível, mas o texto guardado não contém a senha em claro. */
const box: SecretBox = {
  seal: async (plain) => `v1.${Buffer.from(plain).toString("base64")}`,
  open: async (sealed) => Buffer.from(sealed.slice(3), "base64").toString(),
};

function fakeScraper(fail?: ScraperError) {
  const calls: { url: string; proxy: ProxySpec | null }[] = [];
  const scraper: WebScraper = {
    async scrape({ url, proxy }) {
      calls.push({ url, proxy });
      if (fail) throw fail;
      return {
        url,
        finalUrl: url,
        status: 200,
        title: "T",
        markdown: "# T",
        truncated: false,
        links: { internal: [], external: [] },
        durationMs: 5,
      };
    },
    async testProxy(proxy) {
      calls.push({ url: "teste", proxy });
      return { status: 200, durationMs: 3, sample: '{"ip":"203.0.113.9"}' };
    },
  };
  return { scraper, calls };
}

async function setup(fail?: ScraperError) {
  const store: TenancyStore = createMemoryTenancyStore(DEV_SEED);
  const ana = await ok(resolveTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "live"));
  const bruno = await ok(resolveTenant(store, { userId: DEV_IDS.bruno, via: "dev" }, DEV_IDS.suporte, "live"));
  const { scraper, calls } = fakeScraper(fail);
  return { store, ana, bruno, scraper, calls, deps: { store, scraper, box } };
}

describe("urlProblem", () => {
  it.each([
    "http://127.0.0.1/",
    "http://localhost:4310/",
    "http://169.254.169.254/x",
    "http://10.1.2.3",
    "http://[::1]/",
    "http://intranet.corp/",
    "http://192.168.0.1",
  ])("recusa destino interno %s", (url) => expect(urlProblem(url)).toBe("internal"));
  it.each(["ftp://x.com", "http://u:p@x.com/", "nao-e-url", "", `https://x.com/${"a".repeat(2100)}`])(
    "recusa forma inválida %j",
    (url) => expect(urlProblem(url)).toBe("invalid"),
  );
  it("aceita URL pública", () => expect(urlProblem("https://exemplo.com.br/produtos?a=1")).toBeNull());
});

describe("perfis de proxy", () => {
  it("guarda credenciais cifradas e nunca as devolve", async () => {
    const { store, ana } = await setup();
    const profile = await ok(
      createProxyProfile({ store, box }, ana, {
        name: "SP fixo",
        kind: "http",
        host: "proxy.exemplo.com",
        port: 3128,
        username: "cli",
        password: "s3nha",
        isDefault: true,
      }),
    );
    expect(profile).toMatchObject({ name: "SP fixo", hasCredentials: true, isDefault: true });
    expect(JSON.stringify(profile)).not.toContain("s3nha");
    const listed = await ok(listProxyProfiles(store, ana));
    expect(JSON.stringify(listed)).not.toContain("s3nha");
    expect(JSON.stringify(listed)).not.toContain("cli");
  });
  it("um só padrão por workspace e ambiente", async () => {
    const { store, ana } = await setup();
    await ok(
      createProxyProfile({ store, box }, ana, { name: "A", kind: "http", host: "a.com", port: 1, isDefault: true }),
    );
    await ok(
      createProxyProfile({ store, box }, ana, { name: "B", kind: "http", host: "b.com", port: 2, isDefault: true }),
    );
    expect((await ok(listProxyProfiles(store, ana))).map((p) => [p.name, p.isDefault])).toEqual([
      ["A", false],
      ["B", true],
    ]);
  });
  it.each([
    [{ name: "S", kind: "socks5" as const, host: "s.com", port: 1080, username: "u", password: "p" }, "socks5Auth"],
    [{ name: "H", kind: "http" as const, host: "tem espaço", port: 1 }, "host"],
    [{ name: "P", kind: "http" as const, host: "p.com", port: 70000 }, "port"],
    [{ name: "  ", kind: "http" as const, host: "p.com", port: 1 }, "name"],
  ])("recusa entrada inválida %#", async (input, reason) => {
    const { store, ana } = await setup();
    expect(await failure(createProxyProfile({ store, box }, ana, { ...input, isDefault: false }))).toMatchObject({
      _tag: "InvalidProxy",
      reason,
    });
  });
  it("nome repetido é Conflict", async () => {
    const { store, ana } = await setup();
    const input = { name: "Igual", kind: "http" as const, host: "a.com", port: 1, isDefault: false };
    await ok(createProxyProfile({ store, box }, ana, input));
    expect(await failure(createProxyProfile({ store, box }, ana, input))).toMatchObject({ _tag: "Conflict" });
  });
  it("perfil de outro tenant é NotFound para remover e testar", async () => {
    const { store, ana, bruno, deps } = await setup();
    const p = await ok(
      createProxyProfile({ store, box }, ana, { name: "A", kind: "http", host: "a.com", port: 1, isDefault: false }),
    );
    expect(await failure(removeProxyProfile(store, bruno, p.id))).toMatchObject({ _tag: "NotFound" });
    expect(await failure(testProxyProfile(deps, bruno, p.id))).toMatchObject({ _tag: "NotFound" });
    expect(await ok(removeProxyProfile(store, ana, p.id))).toEqual({ id: p.id });
    const actions = (await ok(listAudit(store, ana))).map((e) => e.action);
    expect(actions).toEqual(["proxy_profile.deleted", "proxy_profile.created"]);
  });
});

describe("scrapePage", () => {
  it("usa o perfil padrão com credenciais abertas só para o motor, e audita", async () => {
    const { ana, deps, calls, store } = await setup();
    await ok(
      createProxyProfile(deps, ana, {
        name: "SP",
        kind: "http",
        host: "p.com",
        port: 3128,
        username: "u",
        password: "segredo",
        isDefault: true,
      }),
    );
    const result = await ok(scrapePage(deps, ana, { url: "https://exemplo.com/", timeoutMs: 30000 }));
    expect(calls[0]?.proxy).toEqual({ server: "http://p.com:3128", username: "u", password: "segredo" });
    expect(result.proxyProfileId).not.toBeNull();
    const audit = (await ok(listAudit(store, ana)))[0];
    expect(audit?.action).toBe("web.scraped");
    expect(JSON.stringify(audit)).not.toContain("segredo");
  });
  it("null = sem proxy; id de outro tenant = NotFound", async () => {
    const { ana, bruno, deps, calls } = await setup();
    const p = await ok(
      createProxyProfile(deps, ana, { name: "SP", kind: "http", host: "p.com", port: 1, isDefault: true }),
    );
    await ok(scrapePage(deps, ana, { url: "https://exemplo.com/", proxyProfileId: null, timeoutMs: 30000 }));
    expect(calls[0]?.proxy).toBeNull();
    expect(
      await failure(scrapePage(deps, bruno, { url: "https://exemplo.com/", proxyProfileId: p.id, timeoutMs: 30000 })),
    ).toMatchObject({ _tag: "NotFound" });
  });
  it("recusa destino interno sem chamar o motor", async () => {
    const { ana, deps, calls } = await setup();
    expect(await failure(scrapePage(deps, ana, { url: "http://169.254.169.254/", timeoutMs: 30000 }))).toMatchObject({
      _tag: "InvalidUrl",
      reason: "internal",
    });
    expect(calls).toEqual([]);
  });
  it("falha conhecida do motor vira ScrapeFailed; desconhecida vira Unavailable", async () => {
    const proxyDown = await setup(new ScraperError("PROXY_FAILED"));
    expect(
      await failure(scrapePage(proxyDown.deps, proxyDown.ana, { url: "https://x.com/", timeoutMs: 30000 })),
    ).toMatchObject({ _tag: "ScrapeFailed", code: "PROXY_FAILED" });
    const down = await setup(new ScraperError("UNAVAILABLE"));
    expect(await failure(scrapePage(down.deps, down.ana, { url: "https://x.com/", timeoutMs: 30000 }))).toMatchObject({
      _tag: "Unavailable",
    });
  });
  it("testa o perfil pelo motor", async () => {
    const { ana, deps } = await setup();
    const p = await ok(
      createProxyProfile(deps, ana, { name: "SP", kind: "http", host: "p.com", port: 1, isDefault: false }),
    );
    expect(await ok(testProxyProfile(deps, ana, p.id))).toMatchObject({ status: 200, sample: '{"ip":"203.0.113.9"}' });
  });
});

import { ORPCError } from "@orpc/client";
import {
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  type ProxySpec,
  ScraperError,
  type SecretBox,
  type WebScraper,
} from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};
const box: SecretBox = {
  seal: async (plain) => `v1.${Buffer.from(plain).toString("base64url")}`,
  open: async (sealed) => Buffer.from(sealed.slice(3), "base64url").toString(),
};

function setup(fail?: ScraperError) {
  const proxies: (ProxySpec | null)[] = [];
  const scraper: WebScraper = {
    async scrape({ url, proxy }) {
      proxies.push(proxy);
      if (fail) throw fail;
      return {
        url,
        finalUrl: url,
        status: 200,
        title: "Loja",
        markdown: "# Loja",
        truncated: false,
        links: { internal: ["a"], external: [] },
        durationMs: 12,
      };
    },
    async testProxy(proxy) {
      proxies.push(proxy);
      return { status: 200, durationMs: 4, sample: "203.0.113.7" };
    },
  };
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store: createMemoryTenancyStore(DEV_SEED), identities, devIdentities: null },
    web: { scraper, box },
  });
  const as = (selection: WwaSelection) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  return { as, proxies };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

const ana: WwaSelection = { devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "live" };
const bruno: WwaSelection = { devUserId: DEV_IDS.bruno, workspaceId: DEV_IDS.suporte, environment: "live" };

describe("web.scrape", () => {
  it("raspa e devolve título, Markdown e links", async () => {
    const { as, proxies } = setup();
    const result = await as(ana).web.scrape({ url: "https://exemplo.com/" });
    expect(result).toMatchObject({
      title: "Loja",
      markdown: "# Loja",
      proxyProfileId: null,
      links: { internal: ["a"] },
    });
    expect(proxies).toEqual([null]);
  });
  it.each([
    ["destino interno", "http://169.254.169.254/latest", "BLOCKED_URL"],
    ["forma inválida", "ftp://exemplo.com", "BAD_REQUEST"],
    ["vazia", "", "BAD_REQUEST"],
  ])("recusa %s", async (_caso, url, code) => {
    const { as, proxies } = setup();
    expect(await codeOf(as(ana).web.scrape({ url }))).toBe(code);
    expect(proxies).toEqual([]);
  });
  it.each([
    ["TIMEOUT", "SCRAPE_TIMEOUT"],
    ["PROXY_FAILED", "PROXY_FAILED"],
    ["UNAVAILABLE", "SERVICE_UNAVAILABLE"],
  ] as const)("falha %s do motor vira %s", async (motor, code) => {
    const { as } = setup(new ScraperError(motor));
    expect(await codeOf(as(ana).web.scrape({ url: "https://exemplo.com/" }))).toBe(code);
  });
  it("sem identidade: UNAUTHORIZED", async () => {
    const { as } = setup();
    expect(await codeOf(as({ workspaceId: DEV_IDS.atendimento }).web.scrape({ url: "https://exemplo.com/" }))).toBe(
      "UNAUTHORIZED",
    );
  });
});

describe("proxies.*", () => {
  it("cria sem devolver segredo, usa como padrão e testa", async () => {
    const { as, proxies } = setup();
    const created = await as(ana).proxies.create({
      name: "SP",
      kind: "http",
      host: "proxy.exemplo.com",
      port: 3128,
      username: "u",
      password: "senha-x",
      isDefault: true,
    });
    expect(created).toMatchObject({ name: "SP", hasCredentials: true, isDefault: true });
    expect(JSON.stringify(await as(ana).proxies.list())).not.toContain("senha-x");
    await as(ana).web.scrape({ url: "https://exemplo.com/" });
    expect(proxies.at(-1)).toEqual({ server: "http://proxy.exemplo.com:3128", username: "u", password: "senha-x" });
    await as(ana).web.scrape({ url: "https://exemplo.com/", proxyProfileId: null });
    expect(proxies.at(-1)).toBeNull();
    expect(await as(ana).proxies.test({ id: created.id })).toMatchObject({ status: 200, sample: "203.0.113.7" });
  });
  it("isola por tenant e recusa SOCKS5 com senha e nome repetido", async () => {
    const { as } = setup();
    const created = await as(ana).proxies.create({ name: "SP", kind: "http", host: "p.com", port: 1 });
    expect(await as(bruno).proxies.list()).toEqual([]);
    expect(await codeOf(as(bruno).proxies.remove({ id: created.id }))).toBe("NOT_FOUND");
    expect(await codeOf(as(bruno).web.scrape({ url: "https://x.com/", proxyProfileId: created.id }))).toBe("NOT_FOUND");
    expect(await codeOf(as(ana).proxies.create({ name: "SP", kind: "http", host: "p.com", port: 1 }))).toBe("CONFLICT");
    expect(
      await codeOf(
        as(ana).proxies.create({ name: "S5", kind: "socks5", host: "p.com", port: 1080, username: "u", password: "p" }),
      ),
    ).toBe("SOCKS5_AUTH_UNSUPPORTED");
    expect(await codeOf(as(ana).proxies.create({ name: "P", kind: "http", host: "p.com", port: 70000 }))).toBe(
      "BAD_REQUEST",
    );
    expect(await as(ana).proxies.remove({ id: created.id })).toEqual({ id: created.id });
  });
});

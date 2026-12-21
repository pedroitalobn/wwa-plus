import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTranslator } from "@wwa/i18n";
import { describe, expect, it } from "vitest";
import { fileCredentials } from "./credentials.ts";
import { EXIT } from "./exit.ts";
import { type McpCredentials, mcp } from "./mcp.ts";

const API = "http://wwa.test";
const t = createTranslator("pt-BR");
type Handler = (path: string, body: string, auth: string | null) => { status: number; body?: unknown };

function harness(handler: Handler, options: { saved?: McpCredentials; lines?: unknown[]; key?: string } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const calls: { path: string; body: string; auth: string | null }[] = [];
  const slept: number[] = [];
  let saved: McpCredentials = options.saved ?? {};
  return {
    out,
    err,
    calls,
    slept,
    saved: () => saved,
    io: {
      out: (s: string) => out.push(s),
      err: (s: string) => err.push(s),
      env: options.key === undefined ? {} : { WWA_API_KEY: options.key },
      fetch: (async (url: string, init?: RequestInit) => {
        const body = String(init?.body ?? "");
        const auth = new Headers(init?.headers).get("authorization");
        const { pathname } = new URL(url);
        calls.push({ path: pathname, body, auth });
        const r = handler(pathname, body, auth);
        return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status });
      }) as typeof fetch,
      lines: async function* () {
        for (const l of options.lines ?? []) yield typeof l === "string" ? l : JSON.stringify(l);
      },
      credentials: {
        path: "/casa/credentials.json",
        load: async () => saved,
        save: async (all: McpCredentials) => {
          saved = all;
        },
      },
      sleep: async (ms: number) => {
        slept.push(ms);
      },
    },
  };
}

describe("wwa mcp login (spec 116)", () => {
  it("mostra o código, espera no ritmo pedido e guarda a credencial", async () => {
    const answers = ["authorization_pending", "slow_down", null];
    const h = harness((path) => {
      if (path === "/oauth/device")
        return {
          status: 200,
          body: {
            device_code: "d",
            user_code: "BCDF-GHJK",
            verification_uri_complete: `${API}/pair?code=BCDF-GHJK`,
            interval: 5,
            expires_in: 600,
          },
        };
      const error = answers.shift();
      return error === null
        ? { status: 200, body: { access_token: "a1", refresh_token: "r1" } }
        : { status: 400, body: { error } };
    });
    expect(await mcp("login", `${API}/`, h.io, t)).toBe(EXIT.ok);
    expect(h.err[0]).toContain("BCDF-GHJK");
    expect(h.slept).toEqual([5000, 5000, 10000]);
    expect(h.saved()).toEqual({ [API]: { accessToken: "a1", refreshToken: "r1" } });
    // Nada na saída padrão nem segredo no que a pessoa lê.
    expect(h.out).toEqual([]);
    expect(h.err.join()).not.toMatch(/a1|r1/);
  });

  it.each([
    ["access_denied", "recusou"],
    ["expired_token", "venceu"],
  ])("%s explica e não guarda nada", async (error, text) => {
    const h = harness((path) =>
      path === "/oauth/device" ? { status: 200, body: { interval: 5 } } : { status: 400, body: { error } },
    );
    expect(await mcp("login", API, h.io, t)).toBe(EXIT.recusado);
    expect(h.err.at(-1)).toContain(text);
    expect(h.saved()).toEqual({});
  });
});

describe("wwa mcp (spec 116)", () => {
  const saved = { [API]: { accessToken: "velho", refreshToken: "r1" } };
  const ping = (id: number) => ({ jsonrpc: "2.0", id, method: "ping" });

  it("sem credencial diz o que fazer", async () => {
    const h = harness(() => ({ status: 200 }));
    expect(await mcp(undefined, API, h.io, t)).toBe(EXIT.semIdentidade);
    expect(h.err[0]).toContain("wwa mcp login");
  });

  it("repassa mensagens, não responde notificação e renova a credencial uma vez só", async () => {
    const h = harness(
      (path, body, auth) => {
        if (path === "/oauth/token") return { status: 200, body: { access_token: "novo", refresh_token: "r2" } };
        if (auth !== "Bearer novo") return { status: 401, body: { error: "invalid_token" } };
        const { id } = JSON.parse(body) as { id?: number };
        return id === undefined ? { status: 202 } : { status: 200, body: { jsonrpc: "2.0", id, result: {} } };
      },
      { saved, lines: [ping(1), ping(2), { jsonrpc: "2.0", method: "notifications/initialized" }, "não é json"] },
    );
    expect(await mcp(undefined, API, h.io, t)).toBe(EXIT.ok);
    const answers = h.out.map((l) => JSON.parse(l) as { id: number | null; result?: unknown; error?: unknown });
    expect(
      answers
        .filter((a) => a.result !== undefined)
        .map((a) => a.id)
        .sort(),
    ).toEqual([1, 2]);
    expect(answers.filter((a) => a.error !== undefined).map((a) => a.id)).toEqual([null]);
    expect(h.calls.filter((c) => c.path === "/oauth/token")).toHaveLength(1);
    expect(h.saved()).toEqual({ [API]: { accessToken: "novo", refreshToken: "r2" } });
  });

  it("conexão revogada: cada pedido recebe um erro legível, sem parar", async () => {
    const h = harness((path) => ({ status: path === "/mcp" ? 401 : 400, body: { error: "x" } }), {
      saved,
      lines: [ping(7)],
    });
    expect(await mcp(undefined, API, h.io, t)).toBe(EXIT.ok);
    expect(JSON.parse(h.out[0] ?? "")).toMatchObject({ id: 7, error: { code: -32000 } });
  });

  it("chave de API vale no lugar da credencial; logout apaga e revoga", async () => {
    const keyed = harness(
      (_p, body) => ({ status: 200, body: { jsonrpc: "2.0", id: JSON.parse(body).id, result: {} } }),
      {
        key: "wwa_test_x",
        lines: [ping(1)],
      },
    );
    await mcp(undefined, API, keyed.io, t);
    expect(keyed.calls[0]?.auth).toBe("Bearer wwa_test_x");
    const h = harness(() => ({ status: 200 }), { saved });
    expect(await mcp("logout", API, h.io, t)).toBe(EXIT.ok);
    expect(h.saved()).toEqual({});
    expect(h.calls).toMatchObject([{ path: "/oauth/revoke", body: "token=r1" }]);
  });

  it("o arquivo da credencial é só da pessoa", async () => {
    const dir = await mkdtemp(join(tmpdir(), "wwa-cli-"));
    const store = fileCredentials({ XDG_CONFIG_HOME: dir });
    expect(await store.load()).toEqual({});
    await store.save(saved);
    expect(await store.load()).toEqual(saved);
    if (process.platform !== "win32") expect((await stat(store.path)).mode & 0o777).toBe(0o600);
  });
});

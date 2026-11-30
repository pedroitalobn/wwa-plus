import type { SystemStatus, WwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { EXIT, run } from "./run.ts";

const status: SystemStatus = {
  name: "wwa-plus",
  version: "0.1.0",
  environment: "development",
  checkedAt: "2026-11-30T12:00:00.000Z",
  dependencies: [
    { kind: "database", state: "ok", latencyMs: 5 },
    { kind: "messaging", state: "unavailable" },
  ],
  overall: "degraded",
};

function harness(result: SystemStatus | Error) {
  const out: string[] = [];
  const err: string[] = [];
  const client = {
    system: { status: async () => (result instanceof Error ? Promise.reject(result) : result) },
  } as unknown as WwaClient;
  return {
    out,
    err,
    io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s), env: {}, createClient: () => client },
  };
}

describe("wwa status", () => {
  it("mostra o status traduzido e sai com 1 quando degradado", async () => {
    const h = harness(status);
    expect(await run(["status"], h.io)).toBe(EXIT.degraded);
    expect(h.out).toEqual([
      "wwa-plus 0.1.0 · Desenvolvimento",
      "Funcionando com falhas",
      "Banco de dados: Disponível · 5 ms",
      "Mensageria: Indisponível",
    ]);
  });
  it("traduz para espanhol com --lang", async () => {
    const h = harness({ ...status, overall: "ok" });
    expect(await run(["status", "--lang", "es"], h.io)).toBe(EXIT.ok);
    expect(h.out[1]).toBe("Todo funciona");
  });
  it("devolve o contrato com --json", async () => {
    const h = harness(status);
    await run(["status", "--json"], h.io);
    expect(JSON.parse(h.out.join("\n"))).toEqual(status);
  });
  it("explica o que fazer quando a API não responde e sai com 2", async () => {
    const h = harness(new Error("ECONNREFUSED"));
    expect(await run(["status", "--api", "http://localhost:1"], h.io)).toBe(EXIT.semApi);
    expect(h.err[0]).toContain("http://localhost:1");
    expect(h.err[0]).toContain("pnpm dev");
  });
  it("recusa comando desconhecido", async () => {
    const h = harness(status);
    expect(await run(["x"], h.io)).toBe(EXIT.uso);
  });
});

describe("wwa contexto", () => {
  const reach = {
    user: { id: "u1", name: "Ana Alfa", email: "ana@alfa.example" },
    organizations: [
      {
        id: "o1",
        name: "Alfa Varejo",
        enterprise: { id: "e1", name: "Grupo Alfa" },
        workspaces: [{ id: "w1", name: "Atendimento", slug: "atendimento" }],
      },
    ],
  };
  function contextHarness(result: unknown, env: Record<string, string> = {}) {
    const out: string[] = [];
    const err: string[] = [];
    const selections: unknown[] = [];
    const client = {
      tenancy: {
        context: async () =>
          result instanceof Error || "code" in (result as object) ? Promise.reject(result) : result,
      },
    } as unknown as WwaClient;
    const io = {
      out: (s: string) => out.push(s),
      err: (s: string) => err.push(s),
      env,
      createClient: (_url: string, selection?: unknown) => {
        selections.push(selection);
        return client;
      },
    };
    return { out, err, selections, io };
  }
  it("mostra a pessoa, as organizações e os workspaces", async () => {
    const h = contextHarness(reach);
    expect(await run(["contexto", "--como", "u1", "--lang", "pt-BR"], h.io)).toBe(EXIT.ok);
    expect(h.selections).toEqual([{ devUserId: "u1" }]);
    expect(h.out).toEqual([
      "Ana Alfa <ana@alfa.example>",
      "Alfa Varejo · Grupo Alfa",
      "  Atendimento (atendimento) · w1",
    ]);
  });
  it("usa WWA_DEV_USER e --json", async () => {
    const h = contextHarness(reach, { WWA_DEV_USER: "u9" });
    expect(await run(["contexto", "--json"], h.io)).toBe(EXIT.ok);
    expect(h.selections).toEqual([{ devUserId: "u9" }]);
    expect(JSON.parse(h.out.join("\n"))).toEqual(reach);
  });
  it("sem identidade: código 3 com a dica traduzida", async () => {
    const h = contextHarness({ code: "UNAUTHORIZED" });
    expect(await run(["contexto", "--lang", "en"], h.io)).toBe(EXIT.semIdentidade);
    expect(h.err[0]).toContain("--como");
  });
  it("banco fora: código 4; API fora: código 2", async () => {
    expect(await run(["contexto"], contextHarness({ code: "SERVICE_UNAVAILABLE" }).io)).toBe(EXIT.indisponivel);
    expect(await run(["contexto"], contextHarness(new Error("ECONNREFUSED")).io)).toBe(EXIT.semApi);
  });
});

describe("wwa raspar", () => {
  function scrapeHarness(result: unknown) {
    const out: string[] = [];
    const err: string[] = [];
    const calls: { selection: unknown; input: unknown }[] = [];
    let selection: unknown;
    const client = {
      web: {
        scrape: async (input: unknown) => {
          calls.push({ selection, input });
          if ("code" in (result as object)) throw result;
          return result;
        },
      },
    } as unknown as WwaClient;
    const io = {
      out: (s: string) => out.push(s),
      err: (s: string) => err.push(s),
      env: { WWA_DEV_USER: "u1", WWA_WORKSPACE: "w1" } as Record<string, string>,
      createClient: (_url: string, s?: unknown) => {
        selection = s;
        return client;
      },
    };
    return { out, err, calls, io };
  }
  const page = { title: "Loja", finalUrl: "https://x.com/", status: 200, markdown: "# Loja" };

  it("mostra título, URL e o Markdown", async () => {
    const h = scrapeHarness(page);
    expect(await run(["raspar", "https://x.com/", "--lang", "pt-BR"], h.io)).toBe(EXIT.ok);
    expect(h.out).toEqual(["Loja · https://x.com/ (200)", "", "# Loja"]);
    expect(h.calls[0]).toEqual({
      selection: { devUserId: "u1", workspaceId: "w1", environment: "live" },
      input: { url: "https://x.com/" },
    });
  });
  it("repassa o cookie de sessão de WWA_SESSION_COOKIE", async () => {
    const h = scrapeHarness(page);
    h.io.env = { ...h.io.env, WWA_SESSION_COOKIE: "wwa.session_token=abc" };
    await run(["raspar", "https://x.com/"], h.io);
    expect(h.calls[0]?.selection).toMatchObject({ sessionCookie: "wwa.session_token=abc" });
  });
  it("--sem-proxy manda null e --proxy manda o id", async () => {
    const a = scrapeHarness(page);
    await run(["raspar", "https://x.com/", "--sem-proxy", "--ambiente", "test"], a.io);
    expect(a.calls[0]).toMatchObject({ selection: { environment: "test" }, input: { proxyProfileId: null } });
    const b = scrapeHarness(page);
    await run(["raspar", "https://x.com/", "--proxy", "p9"], b.io);
    expect(b.calls[0]).toMatchObject({ input: { proxyProfileId: "p9" } });
  });
  it("sem URL é uso incorreto; destino interno é recusado com código 5", async () => {
    expect(await run(["raspar"], scrapeHarness(page).io)).toBe(EXIT.uso);
    const h = scrapeHarness({ code: "BLOCKED_URL" });
    expect(await run(["raspar", "http://10.0.0.1/", "--lang", "en"], h.io)).toBe(EXIT.recusado);
    expect(h.err[0]).toContain("internal");
  });
});

describe("wwa eu", () => {
  it("mostra a pessoa e o 2FA, usando o cookie de sessão de WWA_SESSION_COOKIE", async () => {
    const out: string[] = [];
    let selection: unknown;
    const client = {
      tenancy: {
        context: async () => ({
          user: { id: "u", name: "Eva", email: "eva@x.com", twoFactorEnabled: true },
          organizations: [],
        }),
      },
    } as unknown as WwaClient;
    const io = {
      out: (s: string) => out.push(s),
      err: () => {},
      env: { WWA_SESSION_COOKIE: "wwa.session_token=abc" },
      createClient: (_u: string, s?: unknown) => {
        selection = s;
        return client;
      },
    };
    expect(await run(["eu", "--lang", "pt-BR"], io)).toBe(EXIT.ok);
    expect(out).toEqual(["Eva <eva@x.com>", "Verificação em duas etapas: ligada"]);
    expect(selection).toMatchObject({ sessionCookie: "wwa.session_token=abc" });
  });
});

describe("wwa permissoes", () => {
  const reach = {
    user: { id: "u", name: "Caio", email: "caio@x.com", twoFactorEnabled: false },
    organizations: [
      {
        id: "o1",
        name: "Alfa Varejo",
        role: "member",
        requireTwoFactor: false,
        enterprise: { id: "e", name: "Grupo Alfa" },
        workspaces: [
          { id: "w1", name: "Atendimento", slug: "atendimento" },
          { id: "w2", name: "E-commerce", slug: "e-commerce" },
        ],
      },
    ],
  };
  function permHarness(byWorkspace: Record<string, string[]>) {
    const out: string[] = [];
    const err: string[] = [];
    const asked: unknown[] = [];
    const client = {
      tenancy: { context: async () => reach },
      authz: {
        me: async (input: { organizationId: string; workspaceId?: string }) => {
          asked.push(input);
          return { permissions: byWorkspace[input.workspaceId ?? "org"] ?? [] };
        },
      },
    } as unknown as WwaClient;
    return {
      out,
      err,
      asked,
      io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s), env: {}, createClient: () => client },
    };
  }

  it("lista as permissões traduzidas no workspace pedido", async () => {
    const h = permHarness({ w1: ["audit.read", "notes.read"] });
    expect(await run(["permissoes", "--workspace", "w1", "--lang", "pt-BR"], h.io)).toBe(EXIT.ok);
    expect(h.asked).toEqual([{ organizationId: "o1", workspaceId: "w1" }]);
    expect(h.out).toEqual([
      "Alfa Varejo · Atendimento",
      "  Ver a auditoria (audit.read)",
      "  Ler anotações (notes.read)",
    ]);
  });

  it("sem --workspace, mostra o nível da organização; --json para scripts", async () => {
    const h = permHarness({});
    expect(await run(["permissoes", "--lang", "en"], h.io)).toBe(EXIT.ok);
    expect(h.out).toEqual(["Alfa Varejo", "  (no permissions)"]);
    const j = permHarness({ org: ["members.read"] });
    await run(["permissoes", "--json"], j.io);
    expect(JSON.parse(j.out.join("\n"))).toEqual([
      { organizationId: "o1", workspaceId: null, permissions: ["members.read"] },
    ]);
  });

  it("workspace fora do alcance sai com 3", async () => {
    const h = permHarness({});
    expect(await run(["permissoes", "--workspace", "w9"], h.io)).toBe(EXIT.semIdentidade);
  });
});

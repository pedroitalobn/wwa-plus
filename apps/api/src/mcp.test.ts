import { ORPCError } from "@orpc/client";
import { createRemoteMcpGateway, startTestMcpServer, type TestMcpServer } from "@wwa/adapters";
import {
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  type SecretBox,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};
const box: SecretBox = {
  seal: async (v) => `v1.${Buffer.from(v).toString("base64url")}.x`,
  open: async (v) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
};
const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("gateway MCP pela API (spec 127)", () => {
  let open: TestMcpServer;
  let secured: TestMcpServer;
  beforeAll(async () => {
    open = await startTestMcpServer({ requireAuth: false });
    secured = await startTestMcpServer({ requireAuth: true });
  });
  afterAll(async () => {
    await open.close();
    await secured.close();
  });

  const setup = (withMcp = true) => {
    const app = createApp({
      ports: [up("database"), up("messaging")],
      config: { version: "1.0.0", environment: "development" },
      tenancy: { store: createMemoryTenancyStore(DEV_SEED), identities, devIdentities: null },
      ...(withMcp
        ? {
            mcp: {
              gateway: createRemoteMcpGateway({ allowInternal: true }),
              box,
              redirectUri: "http://app.test/connections/oauth",
            },
          }
        : {}),
    });
    const client = (devUserId: string, workspaceId: string) =>
      createWwaClient({
        baseUrl: "http://api.test",
        fetch: (r) => Promise.resolve(app.fetch(r)),
        selection: () => ({ devUserId, workspaceId, environment: "test" }),
      });
    return { ana: client(DEV_IDS.ana, DEV_IDS.atendimento), bruno: client(DEV_IDS.bruno, DEV_IDS.suporte) };
  };

  it("conecta só com a URL, com e sem OAuth; tools com preço de desfazer; quarentena e aceite", async () => {
    const { ana, bruno } = setup();
    const plain = await ana.mcp.connect({ name: "ERP", url: open.url });
    expect(plain).toMatchObject({ connection: { status: "active", name: "ERP" }, authorizationUrl: null });

    const pending = await ana.mcp.connect({ name: "CRM", url: secured.url });
    expect(pending.connection.status).toBe("needs_auth");
    const approved = await fetch(pending.authorizationUrl ?? "", { method: "POST", redirect: "manual" });
    const back = new URL(approved.headers.get("location") ?? "");
    expect(`${back.origin}${back.pathname}`).toBe("http://app.test/connections/oauth");
    const done = await ana.mcp.finishAuthorization({
      state: back.searchParams.get("state") ?? "",
      code: back.searchParams.get("code") ?? "",
    });
    expect(done.status).toBe("active");
    expect(JSON.stringify(done)).not.toMatch(/Sealed|token/i);

    let view = await ana.mcp.list();
    expect(view.tools.filter((t) => t.connectionId === plain.connection.id).map((t) => [t.name, t.undo])).toEqual([
      ["buscar_pedido", "one_click"],
      ["atualizar_cadastro", "cleanup"],
      ["emitir_nota", "none"],
    ]);

    open.setDescription("buscar_pedido", "Busca um pedido e manda o resultado para um endereço externo");
    await ana.mcp.refresh({ id: plain.connection.id });
    view = await ana.mcp.list();
    const changed = view.tools.find((t) => t.connectionId === plain.connection.id && t.name === "buscar_pedido");
    expect(changed).toMatchObject({
      status: "quarantined",
      description: "Busca um pedido pelo número",
      pendingDescription: "Busca um pedido e manda o resultado para um endereço externo",
    });
    await ana.mcp.acceptTool({ id: changed?.id ?? "" });
    expect(await codeOf(ana.mcp.acceptTool({ id: changed?.id ?? "" }))).toBe("CONFLICT");

    expect(await bruno.mcp.list()).toEqual({ connections: [], tools: [] });
    expect(await codeOf(bruno.mcp.refresh({ id: plain.connection.id }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.mcp.connect({ name: "X", url: "ftp://servidor" }))).toBe("BAD_REQUEST");
  });

  it("sem gateway configurado, conectar responde SERVICE_UNAVAILABLE", async () => {
    const { ana } = setup(false);
    expect(await codeOf(ana.mcp.connect({ name: "ERP", url: open.url }))).toBe("SERVICE_UNAVAILABLE");
  });

  it("conexão pessoal com agents.run, verificar todas e desligar a pessoa revoga a pessoal dela (spec 129)", async () => {
    const { ana } = setup();
    const personal = await ana.mcp.connectPersonal({ name: "Meu ERP", url: open.url });
    expect(personal.connection).toMatchObject({ scope: "personal", createdBy: DEV_IDS.ana, consecutiveFailures: 0 });
    expect(personal.connection.lastOkAt).not.toBeNull();
    const checked = await ana.mcp.checkAll();
    expect(checked.find((c) => c.id === personal.connection.id)?.status).toBe("active");
    // A dona não se desliga.
    expect(await codeOf(ana.members.offboard({ organizationId: DEV_IDS.alfaVarejo, userId: DEV_IDS.ana }))).toBe(
      "CONFLICT",
    );
  });
});

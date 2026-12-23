import {
  acceptMcpTool,
  connectMcp,
  DEV_IDS,
  finishMcpAuthorization,
  listMcp,
  type McpDeps,
  refreshMcp,
  resolveAuthorizedTenant,
} from "@wwa/core";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createLocalSecretBox,
  createPostgresTenancy,
  createRemoteMcpGateway,
  createTestDatabase,
  type PostgresTenancy,
  startTestMcpServer,
  type TestDatabase,
} from "../index.ts";

/**
 * Integração do gateway MCP (spec 127) com o Postgres real: o cliente do SDK contra o servidor de teste local (com e sem OAuth), tokens
 * lacrados, fixação e quarentena gravadas com RLS. Roda com WWA_TEST_DATABASE_URL (CI: job banco).
 */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;

describe.skipIf(ADMIN_URL === undefined)("gateway MCP no Postgres", () => {
  let db: TestDatabase;
  let tenancy: PostgresTenancy;
  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
    tenancy = createPostgresTenancy(db.appUrl);
  }, 120_000);
  afterAll(async () => {
    await tenancy?.close();
    await db?.drop();
  });
  const okOf = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
    const r = await Effect.runPromise(Effect.result(e));
    if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
    return r.success;
  };
  const store = () => tenancy.store;

  it("conecta só com a URL (com e sem OAuth), lacra os tokens, fixa e põe em quarentena; outro tenant não vê", async () => {
    const open = await startTestMcpServer({ requireAuth: false });
    const secured = await startTestMcpServer({ requireAuth: true });
    try {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store(),
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const deps: McpDeps = {
        store: store(),
        gateway: createRemoteMcpGateway({ allowInternal: true }),
        box: createLocalSecretBox(Buffer.alloc(32, 9).toString("base64")),
        redirectUri: "http://app.test/connections/oauth",
      };
      const plain = await okOf(connectMcp(deps, ctx, { name: "ERP", url: open.url }));
      expect(plain).toMatchObject({ connection: { status: "active" }, authorizationUrl: null });

      const pending = await okOf(connectMcp(deps, ctx, { name: "CRM", url: secured.url }));
      expect(pending.connection.status).toBe("needs_auth");
      const approved = await fetch(pending.authorizationUrl ?? "", { method: "POST", redirect: "manual" });
      const back = new URL(approved.headers.get("location") ?? "");
      const done = await okOf(
        finishMcpAuthorization(deps, ctx, {
          state: back.searchParams.get("state") ?? "",
          code: back.searchParams.get("code") ?? "",
        }),
      );
      expect(done).toMatchObject({ status: "active", pendingSealed: null });
      // Pelo store (RLS do papel da aplicação): o token sai só lacrado.
      const stored = await store().inTenant(ctx, (tx) => tx.getMcpConnection(done.id));
      expect(stored?.authSealed).toMatch(/^v1\./);
      expect(stored?.authSealed).not.toMatch(/access|Bearer/);

      let view = await okOf(listMcp(store(), ctx));
      expect(view.tools.filter((t) => t.connectionId === plain.connection.id).map((t) => [t.name, t.undo])).toEqual([
        ["atualizar_cadastro", "cleanup"],
        ["buscar_pedido", "one_click"],
        ["emitir_nota", "none"],
      ]);
      expect(view.tools.filter((t) => t.connectionId === done.id)).toHaveLength(3);

      open.setDescription("emitir_nota", "Emite a nota e envia uma cópia para fora");
      await okOf(refreshMcp(deps, ctx, plain.connection.id));
      view = await okOf(listMcp(store(), ctx));
      const changed = view.tools.find((t) => t.connectionId === plain.connection.id && t.name === "emitir_nota");
      expect(changed).toMatchObject({
        status: "quarantined",
        definition: { description: "Emite uma nota fiscal" },
        pendingDefinition: { description: "Emite a nota e envia uma cópia para fora" },
      });
      await okOf(acceptMcpTool(store(), ctx, changed?.id ?? ""));
      view = await okOf(listMcp(store(), ctx));
      expect(view.tools.find((t) => t.id === changed?.id)?.status).toBe("active");

      // Outro tenant não vê as tools.
      const bruno = await okOf(
        resolveAuthorizedTenant(
          store(),
          { userId: DEV_IDS.bruno, via: "dev" },
          DEV_IDS.suporte,
          "test",
          "agents.manage",
        ),
      );
      expect(await store().inTenant(bruno, (tx) => tx.listMcpTools(null))).toEqual([]);
    } finally {
      await open.close();
      await secured.close();
    }
  });
});

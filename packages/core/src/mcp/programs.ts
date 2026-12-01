import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import type { SecretBox } from "../web/types.ts";
import { definitionHash, undoFromAnnotations } from "./definitions.ts";
import type { McpConnectionRecord, McpGateway, McpTokens, McpToolDefinition, PendingAuthorization } from "./types.ts";

/** Dependências do gateway MCP (spec 127). `redirectUri` é a página da web que recebe o retorno do OAuth. */
export interface McpDeps {
  readonly store: TenancyStore;
  readonly gateway: McpGateway;
  readonly box: SecretBox;
  readonly redirectUri: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const call = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: (cause) => new Unavailable({ cause }) });

const randomState = () => {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
};

/** Sincroniza as tools anunciadas com as fixadas: nova entra ativa; definição diferente vai para quarentena; sumida fica "missing". */
async function syncTools(tx: TenantTx, connectionId: string, tools: readonly McpToolDefinition[]) {
  const existing = await tx.listMcpTools(connectionId);
  let quarantined = 0;
  for (const definition of tools) {
    const hash = await definitionHash(definition);
    const pinned = existing.find((t) => t.name === definition.name);
    if (pinned === undefined) {
      await tx.insertMcpTool({
        connectionId,
        name: definition.name,
        definition,
        definitionHash: hash,
        undo: undoFromAnnotations(definition.annotations),
      });
    } else if (pinned.definitionHash === hash) {
      if (pinned.status !== "active")
        await tx.updateMcpTool(pinned.id, { status: "active", pendingDefinition: null, pendingHash: null });
    } else if (pinned.pendingHash !== hash) {
      quarantined += 1;
      await tx.updateMcpTool(pinned.id, { status: "quarantined", pendingDefinition: definition, pendingHash: hash });
    }
  }
  for (const gone of existing.filter((t) => !tools.some((d) => d.name === t.name) && t.status !== "missing")) {
    await tx.updateMcpTool(gone.id, { status: "missing", pendingDefinition: null, pendingHash: null });
  }
  return { quarantined };
}

/** Lê as tools e grava o resultado; sem autorização, começa o OAuth e devolve a URL para a pessoa aprovar. */
const check = (deps: McpDeps, ctx: TenantContext, connection: McpConnectionRecord, tokens: McpTokens | null) =>
  Effect.gen(function* () {
    const listed = yield* call(() => deps.gateway.listTools(connection.url, tokens?.accessToken ?? null));
    if (listed.kind === "ok") {
      yield* inTenant(deps.store, ctx, async (tx) => {
        const r = await syncTools(tx, connection.id, listed.tools);
        const at = new Date();
        await tx.updateMcpConnection(connection.id, {
          status: "active",
          lastError: null,
          checkedAt: at,
          lastOkAt: at,
          consecutiveFailures: 0,
        });
        if (r.quarantined > 0)
          await tx.appendAudit({
            action: "mcp.tools_quarantined",
            targetType: "mcp_connection",
            targetId: connection.id,
            data: { count: r.quarantined },
          });
      });
      return { authorizationUrl: null as string | null };
    }
    if (listed.kind === "unauthorized") {
      const state = `${connection.id}.${randomState()}`;
      const started = yield* call(() =>
        deps.gateway.startAuthorization({ url: connection.url, redirectUri: deps.redirectUri, state }),
      );
      const pendingSealed = yield* call(() => deps.box.seal(JSON.stringify(started.pending)));
      yield* inTenant(deps.store, ctx, (tx) =>
        tx.updateMcpConnection(connection.id, {
          status: "needs_auth",
          pendingSealed,
          checkedAt: new Date(),
          consecutiveFailures: connection.consecutiveFailures + 1,
        }),
      );
      return { authorizationUrl: started.authorizationUrl };
    }
    yield* inTenant(deps.store, ctx, (tx) =>
      tx.updateMcpConnection(connection.id, {
        status: "error",
        lastError: listed.message.slice(0, 500),
        checkedAt: new Date(),
        consecutiveFailures: connection.consecutiveFailures + 1,
      }),
    );
    return { authorizationUrl: null as string | null };
  });

const reload = (deps: McpDeps, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    const c = yield* inTenant(deps.store, ctx, (tx) => tx.getMcpConnection(id));
    if (c === null) return yield* Effect.fail(new NotFound());
    return c;
  });

export const listMcp = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => ({
    connections: await tx.listMcpConnections(),
    tools: await tx.listMcpTools(null),
  }));

/**
 * Conecta só com a URL. Do workspace: quem chama já passou por `agents.manage`; pessoal (`connectPersonalMcp`): basta `agents.run`, e a
 * conexão é da pessoa do pedido.
 */
export const connectMcp = (
  deps: McpDeps,
  ctx: TenantContext,
  input: { name: string; url: string; scope?: "workspace" | "personal" },
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    let url: URL;
    try {
      url = new URL(input.url.trim());
    } catch {
      return yield* Effect.fail(new InvalidInput({ field: "url" }));
    }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.href.length > 2048)
      return yield* Effect.fail(new InvalidInput({ field: "url" }));
    const created = yield* inTenant(deps.store, ctx, async (tx) => {
      const c = await tx.insertMcpConnection({ name, url: url.href, scope: input.scope ?? "workspace" });
      await tx.appendAudit({
        action: "mcp.connected",
        targetType: "mcp_connection",
        targetId: c.id,
        data: { url: url.href },
      });
      return c;
    });
    const result = yield* check(deps, ctx, created, null);
    return { connection: yield* reload(deps, ctx, created.id), authorizationUrl: result.authorizationUrl };
  });

/** Retorno do OAuth: confere o `state` contra a conexão, troca o código (PKCE), lacra os tokens e lê as tools. */
export const finishMcpAuthorization = (deps: McpDeps, ctx: TenantContext, input: { state: string; code: string }) =>
  Effect.gen(function* () {
    const id = input.state.split(".")[0] ?? "";
    if (!UUID.test(id) || input.code.length < 1 || input.code.length > 2048) return yield* Effect.fail(new NotFound());
    const connection = yield* reload(deps, ctx, id);
    if (connection.pendingSealed === null) return yield* Effect.fail(new Conflict());
    const sealed = connection.pendingSealed;
    const pending = JSON.parse(yield* call(() => deps.box.open(sealed))) as PendingAuthorization;
    if (pending.state !== input.state) return yield* Effect.fail(new InvalidInput({ field: "state" }));
    const tokens = yield* call(() =>
      deps.gateway.finishAuthorization({
        url: connection.url,
        redirectUri: deps.redirectUri,
        code: input.code,
        pending,
      }),
    );
    const authSealed = yield* call(() => deps.box.seal(JSON.stringify(tokens)));
    yield* inTenant(deps.store, ctx, async (tx) => {
      await tx.updateMcpConnection(id, { authSealed, pendingSealed: null });
      await tx.appendAudit({ action: "mcp.authorized", targetType: "mcp_connection", targetId: id });
    });
    yield* check(deps, ctx, { ...connection, authSealed }, tokens);
    return yield* reload(deps, ctx, id);
  });

export const connectPersonalMcp = (deps: McpDeps, ctx: TenantContext, input: { name: string; url: string }) =>
  connectMcp(deps, ctx, { ...input, scope: "personal" });

/** Lê de novo as tools: definição mudada vai para quarentena. Conexão revogada não volta sozinha: precisa conectar de novo. */
export const refreshMcp = (deps: McpDeps, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const connection = yield* reload(deps, ctx, id);
    if (connection.status === "revoked") return yield* Effect.fail(new Conflict());
    const sealed = connection.authSealed;
    const tokens = sealed === null ? null : (JSON.parse(yield* call(() => deps.box.open(sealed))) as McpTokens);
    const result = yield* check(deps, ctx, connection, tokens);
    return { connection: yield* reload(deps, ctx, id), authorizationUrl: result.authorizationUrl };
  });

/** A pessoa aceita a definição nova de uma tool em quarentena: ela passa a ser a fixada. */
export const acceptMcpTool = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const result = yield* inTenant(store, ctx, async (tx) => {
      const tool = await tx.getMcpTool(id);
      if (tool === null) return "not_found" as const;
      if (tool.status !== "quarantined" || tool.pendingDefinition === null || tool.pendingHash === null)
        return "conflict" as const;
      await tx.updateMcpTool(id, {
        definition: tool.pendingDefinition,
        definitionHash: tool.pendingHash,
        undo: undoFromAnnotations(tool.pendingDefinition.annotations),
        status: "active",
        pendingDefinition: null,
        pendingHash: null,
      });
      await tx.appendAudit({
        action: "mcp.tool_accepted",
        targetType: "mcp_tool",
        targetId: id,
        data: { name: tool.name },
      });
      return "ok" as const;
    });
    if (result === "not_found") return yield* Effect.fail(new NotFound());
    if (result === "conflict") return yield* Effect.fail(new Conflict());
    return { id };
  });

/** "Verificar todas" (spec 129): confere a saúde de cada conexão que não foi revogada, uma por vez. */
export const checkAllMcp = (deps: McpDeps, ctx: TenantContext) =>
  Effect.gen(function* () {
    const connections = yield* inTenant(deps.store, ctx, (tx) => tx.listMcpConnections());
    for (const c of connections.filter((x) => x.status !== "revoked")) {
      const sealed = c.authSealed;
      const tokens = sealed === null ? null : (JSON.parse(yield* call(() => deps.box.open(sealed))) as McpTokens);
      yield* check(deps, ctx, c, tokens);
    }
    return yield* inTenant(deps.store, ctx, (tx) => tx.listMcpConnections());
  });

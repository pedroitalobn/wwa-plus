import { ORPCError } from "@orpc/server";
import type { OwnTool } from "@wwa/contracts";
import {
  ACCESS_PERMISSIONS,
  type ClientRequest,
  cancelTask,
  createTask,
  DEFAULT_TOOLSETS,
  getActionRequest,
  type Identity,
  isSettled,
  listAgents,
  listMemories,
  type McpServerProtocol,
  type McpServerSession,
  maskSecrets,
  myPermissions,
  type Permission,
  readTask,
  requestAction,
  resolveTenant,
  responseId,
  sha256Hex,
  type TaskRefused,
  type TenancyError,
  type TenantContext,
  type Toolset,
  taskResponse,
  type WebError,
} from "@wwa/core";
import { createTranslator, type Locale, type MessageKey, resolveLocale } from "@wwa/i18n";
import { Effect } from "effect";
import { CATALOG, type CatalogTool, isOwnTool, toolNamed } from "./mcp-tools.ts";
import { createLimiter, createOAuth, withCors } from "./oauth.ts";
import { headersFor, type Log, type TenancyDeps } from "./tenancy.ts";

/** Quem está do outro lado: uma conexão aprovada por uma pessoa ou uma chave de API. */
interface Principal {
  readonly identity: Identity;
  readonly name: string;
  readonly workspaceId: string;
  readonly environment: "live" | "test";
  /** Só consulta: nenhuma ferramenta que muda algo aparece nem roda. */
  readonly readOnly: boolean;
  readonly toolsets: readonly Toolset[];
  readonly allowCleanup: boolean;
  readonly locale: Locale;
  readonly connectionId: string | null;
  readonly apiKeyId: string | null;
}
interface Session {
  readonly who: Principal;
  readonly ctx: TenantContext;
  readonly permissions: ReadonlySet<string>;
}

export interface McpServerOptions {
  readonly protocol: McpServerProtocol;
  readonly publicUrl: string;
  readonly clientIpHeader?: string;
  /** Chamadas por minuto de cada conexão ou chave. */
  readonly callsPerMinute?: number;
  /** Espera entre leituras de uma tarefa em andamento; os testes encurtam. */
  readonly pollMs?: number;
}

const DEFAULT_WAIT_SECONDS = 25;
const TEXT_LIMIT = 60_000;
/** Aceita o id da execução ou o `resp_…` da API de tarefas. */
const runIdOf = (id: string) => id.replace(/^resp_/, "");

class ToolFailure extends Error {
  readonly key: MessageKey;
  readonly vars: Record<string, string>;
  constructor(key: MessageKey, vars: Record<string, string> = {}) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}

const connectionIdentity = (c: {
  id: string;
  userId: string;
  workspaceId: string;
  environment: "live" | "test";
  scopes: readonly string[];
  via: "connection" | "api_key";
}): Identity => ({
  userId: c.userId,
  via: c.via === "connection" ? "client" : "api_key",
  apiKey: { id: c.id, scopes: c.scopes, workspaceId: c.workspaceId, environment: c.environment },
  origin: {
    via: "mcp",
    connectionId: c.via === "connection" ? c.id : null,
    apiKeyId: c.via === "api_key" ? c.id : null,
  },
});

/** Servidor MCP do WWA+ (spec 116): autentica, monta as ferramentas da conexão e aplica o preço de desfazer. */
export function createMcpServer(
  deps: { tenancy: TenancyDeps; version: string; log?: Log } & McpServerOptions,
  /** Chama um procedimento da API dentro do processo, com a identidade dada. */
  callRoute: (path: string, headers: Headers, input: unknown) => Promise<unknown>,
) {
  const { store } = deps.tenancy;
  const oauth = createOAuth({
    store,
    publicUrl: deps.publicUrl,
    ...(deps.clientIpHeader ? { clientIpHeader: deps.clientIpHeader } : {}),
    ...(deps.log ? { log: deps.log } : {}),
  });
  const allowed = createLimiter(deps.callsPerMinute ?? 120);

  /** Erro do core vira frase simples; o original fica no log. */
  const run = async <A>(effect: Effect.Effect<A, TenancyError | WebError | TaskRefused>): Promise<A> => {
    const r = await Effect.runPromise(Effect.result(effect));
    if (r._tag === "Success") return r.success;
    if (r.failure._tag === "TaskRefused") throw new ToolFailure(`mcpErro.tarefa.${r.failure.reason}`);
    if (r.failure._tag === "Unavailable")
      deps.log?.({ level: "error", msg: "ferramenta MCP: armazenamento indisponível", cause: String(r.failure.cause) });
    throw new ToolFailure(errorKey(CODE_OF[r.failure._tag] ?? "INTERNAL_SERVER_ERROR"));
  };

  async function identify(request: Request): Promise<Principal | null> {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (token === undefined) return null;
    if (token.startsWith("wwa_at_")) {
      const c = await store.clients.resolve(await sha256Hex(token));
      if (c === null) return null;
      return {
        identity: connectionIdentity({ ...c, scopes: ACCESS_PERMISSIONS[c.access], via: "connection" }),
        name: c.name,
        workspaceId: c.workspaceId,
        environment: c.environment,
        readOnly: c.access === "read",
        toolsets: c.toolsets,
        allowCleanup: c.allowCleanup,
        locale: resolveLocale(c.locale),
        connectionId: c.id,
        apiKeyId: null,
      };
    }
    const key = await store.resolveApiKey(token);
    if (key === null) return null;
    return {
      identity: connectionIdentity({ ...key, via: "api_key" }),
      name: "API",
      workspaceId: key.workspaceId,
      environment: key.environment,
      readOnly: false,
      toolsets: DEFAULT_TOOLSETS,
      allowCleanup: false,
      locale: resolveLocale(request.headers.get("accept-language")),
      connectionId: null,
      apiKeyId: key.id,
    };
  }

  /** Lugar e permissões de agora: quem saiu ou perdeu acesso perde na próxima chamada. */
  const open = (who: Principal) =>
    Effect.gen(function* () {
      const ctx = yield* resolveTenant(store, who.identity, who.workspaceId, who.environment);
      const permissions = yield* myPermissions(store, who.identity, ctx);
      return { who, ctx, permissions: new Set<string>(permissions) } satisfies Session;
    });

  const reaches = (s: Session, tool: CatalogTool) =>
    (tool.permission === null || s.permissions.has(tool.permission)) && !(s.who.readOnly && tool.effect !== "read");
  const visible = (s: Session, tool: CatalogTool) => s.who.toolsets.includes(tool.set) && reaches(s, tool);

  /** O que a pessoa lê na hora de decidir, com nomes no lugar de ids. */
  async function detailsOf(s: Session, tool: CatalogTool, input: Record<string, unknown>) {
    const details: Record<string, string> = {};
    for (const field of ["name", "instructions", "term"])
      if (typeof input[field] === "string") details[field] = maskSecrets(input[field]).slice(0, 600);
    if (typeof input.agentId === "string") {
      const agent = (await run(listAgents(store, s.ctx))).find((a) => a.id === input.agentId);
      if (agent === undefined) throw new ToolFailure("mcpErro.naoEncontrado");
      details.agent = agent.name;
    }
    if (tool.route === "memory.remove") {
      const memory = (await run(listMemories(store, s.ctx, { agentId: null, query: null }))).find(
        (m) => m.id === input.id,
      );
      if (memory === undefined) throw new ToolFailure("mcpErro.naoEncontrado");
      details.content = memory.content.slice(0, 600);
    }
    if (tool.route === "agents.setConnections") {
      const { connections } = (await callRoute("mcp.list", headers(s.who), undefined)) as {
        connections: { id: string; name: string }[];
      };
      const ids = input.connectionIds as string[];
      if (ids.some((id) => !connections.some((c) => c.id === id))) throw new ToolFailure("mcpErro.naoEncontrado");
      details.apps = ids.map((id) => connections.find((c) => c.id === id)?.name).join(", ") || "-";
    }
    return details;
  }

  const headers = (who: Principal) => headersFor(who.identity, who.workspaceId, who.environment);

  async function taskResult(s: Session, runId: string, waitSeconds: number | undefined, signal?: AbortSignal) {
    const until = Date.now() + (waitSeconds ?? DEFAULT_WAIT_SECONDS) * 1000;
    let pause = deps.pollMs ?? 250;
    let view = await run(readTask(store, s.ctx, runId));
    while (!isSettled(view.run.status) && Date.now() < until && signal?.aborted !== true) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(pause, Math.max(1, until - Date.now()))));
      pause = Math.min(pause * 1.5, 2000);
      view = await run(readTask(store, s.ctx, runId));
    }
    const r = taskResponse(view);
    return {
      taskId: responseId(runId),
      agentId: view.run.agentId,
      status: r.status,
      reason: r.incomplete_details?.reason ?? r.error?.code ?? null,
      answer: r.output.flatMap((i) => (i.type === "message" ? i.content.map((c) => c.text) : [])).join("\n\n"),
      waitingForPerson: r.output.flatMap((i) =>
        i.type === "mcp_approval_request" ? [{ tool: i.name, arguments: i.arguments }] : [],
      ),
      files: r.files.map((f) => ({ id: f.id.replace(/^file_/, ""), name: f.filename, bytes: f.bytes })),
      estimatedCostUsd: r.wwa.estimated_cost_usd,
    };
  }

  async function own(s: Session, name: OwnTool, input: Record<string, unknown>): Promise<unknown> {
    const t = createTranslator(s.who.locale);
    const wait = input.waitSeconds as number | undefined;
    switch (name) {
      case "wwa_guide":
        return t(`mcpGuia.${(input.topic as string | undefined) ?? "overview"}` as MessageKey);
      case "connection_info":
        return {
          connection: s.who.name,
          workspaceId: s.ctx.workspaceId,
          environment: s.ctx.environment,
          permissions: [...s.permissions].sort(),
          readOnly: s.who.readOnly,
          toolsets: s.who.toolsets,
          runsCleanupActionsWithoutAsking: s.who.allowCleanup,
        };
      case "search_tools": {
        const words = String(input.query).toLowerCase().split(/\s+/);
        const found = CATALOG.filter((tool) => reaches(s, tool))
          .map((tool) => ({ tool, text: `${tool.name} ${tool.set} ${t(tool.description)}`.toLowerCase() }))
          .map(({ tool, text }) => ({ tool, score: words.filter((w) => text.includes(w)).length }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);
        return found.map(({ tool }) => ({
          name: tool.name,
          description: t(tool.description),
          toolset: tool.set,
          enabled: visible(s, tool),
        }));
      }
      case "tasks_run": {
        const agent = (await run(listAgents(store, s.ctx))).find((a) => a.id === input.agentId);
        if (agent !== undefined && agent.pausedAt !== null) throw new ToolFailure("mcpErro.agenteParado");
        const { runId } = await run(
          createTask(store, s.ctx, {
            agentId: String(input.agentId),
            previousRunId: null,
            parts: [{ kind: "text", text: String(input.task) }],
            metadata: {},
          }),
        );
        return taskResult(s, runId, wait);
      }
      case "tasks_continue": {
        const { runId } = await run(
          createTask(store, s.ctx, {
            agentId: null,
            previousRunId: runIdOf(String(input.taskId)),
            parts: [{ kind: "text", text: String(input.message) }],
            metadata: {},
          }),
        );
        return taskResult(s, runId, wait);
      }
      case "tasks_get":
        return taskResult(s, runIdOf(String(input.taskId)), wait ?? 0);
      case "tasks_cancel": {
        const id = runIdOf(String(input.taskId));
        await run(cancelTask(store, s.ctx, id));
        return taskResult(s, id, 5);
      }
      case "request_status": {
        const r = await run(getActionRequest(store, s.ctx, String(input.requestId)));
        // Uma conexão só acompanha o que ela mesma pediu.
        if (r.connectionId !== s.who.connectionId || r.apiKeyId !== s.who.apiKeyId)
          throw new ToolFailure("mcpErro.naoEncontrado");
        return { requestId: r.id, tool: r.tool, status: requestStatus(r), result: r.outcome };
      }
    }
  }

  const execute = (s: Session, tool: CatalogTool, input: Record<string, unknown>) =>
    isOwnTool(tool.name) ? own(s, tool.name, input) : callRoute(tool.route ?? "", headers(s.who), input);

  function describeFailure(error: unknown, locale: Locale): string {
    const t = createTranslator(locale);
    if (error instanceof ToolFailure) return t(error.key, error.vars);
    if (error instanceof ORPCError) {
      if (error.status >= 500 && error.code !== "SERVICE_UNAVAILABLE")
        deps.log?.({ level: "error", msg: "ferramenta MCP falhou", error: error.code });
      return t(errorKey(error.code));
    }
    deps.log?.({ level: "error", msg: "ferramenta MCP falhou", error: String(error) });
    return t("mcpErro.falha");
  }

  /** Tudo que sai passa por aqui: JSON curto, sem credencial e com aviso quando o conteúdo é de terceiros. */
  function render(result: unknown, tool: CatalogTool, locale: Locale): string[] {
    const t = createTranslator(locale);
    let text = maskSecrets(typeof result === "string" ? result : JSON.stringify(result));
    if (text.length > TEXT_LIMIT) text = `${text.slice(0, TEXT_LIMIT)}\n${t("mcpAviso.cortado")}`;
    return tool.untrusted ? [t("mcpAviso.dado"), text] : [text];
  }

  async function call(s: Session, name: string, args: Readonly<Record<string, unknown>>) {
    const { locale } = s.who;
    const t = createTranslator(locale);
    const failed = (text: string) => ({ texts: [maskSecrets(text)], failed: true });
    const tool = toolNamed(name);
    if (tool === null) return failed(t("mcpErro.semFerramenta", { nome: name.slice(0, 80) }));
    if (!reaches(s, tool)) return failed(t("mcpErro.semPermissao"));
    if (!visible(s, tool)) return failed(t("mcpErro.conjuntoDesligado", { conjunto: tool.set }));
    const input = tool.check(args);
    if (!input.ok) return failed(t("mcpErro.entrada", { problemas: input.problems.slice(0, 500) }));
    try {
      const asks = tool.effect === "none" || (tool.effect === "cleanup" && !s.who.allowCleanup);
      if (asks) {
        const request = await run(
          requestAction(store, s.ctx, {
            connectionId: s.who.connectionId,
            apiKeyId: s.who.apiKeyId,
            tool: tool.name,
            arguments: input.data,
            details: await detailsOf(s, tool, input.data),
          }),
        );
        return {
          texts: [
            JSON.stringify({ status: "pending_approval", requestId: request.id, message: t("mcpAviso.pendente") }),
          ],
          failed: false,
        };
      }
      return { texts: render(await execute(s, tool, input.data), tool, locale), failed: false };
    } catch (error) {
      return failed(describeFailure(error, locale));
    }
  }

  const unauthorized = () =>
    Response.json(
      { error: "invalid_token" },
      {
        status: 401,
        headers: { "www-authenticate": `Bearer resource_metadata="${oauth.metadataUrl}", scope="mcp"` },
      },
    );

  async function serve(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    const who = await identify(request);
    if (who === null) return unauthorized();
    if (!allowed(who.identity.apiKey?.id ?? ""))
      return Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
    const opened = await Effect.runPromise(Effect.result(open(who)));
    if (opened._tag === "Failure") {
      if (opened.failure._tag === "NotFound") return unauthorized();
      if (opened.failure._tag === "TwoFactorRequired")
        return Response.json({ error: "two_factor_required" }, { status: 403 });
      deps.log?.({ level: "error", msg: "servidor MCP indisponível", error: opened.failure._tag });
      return Response.json({ error: "temporarily_unavailable" }, { status: 503 });
    }
    const s = opened.success;
    const t = createTranslator(s.who.locale);
    const session: McpServerSession = {
      instructions: t("mcpServidor.instrucoes"),
      tools: CATALOG.filter((tool) => visible(s, tool)).map((tool) => ({
        name: tool.name,
        description:
          tool.effect === "none" || (tool.effect === "cleanup" && !s.who.allowCleanup)
            ? `${t(tool.description)} ${t("mcpServidor.pergunta")}`
            : t(tool.description),
        inputSchema: tool.inputSchema,
        readOnly: tool.effect === "read",
        destructive: tool.effect === "none" || tool.effect === "cleanup",
      })),
      call: (name, args) => call(s, name, args),
    };
    return deps.protocol(request, session);
  }

  const info = {
    name: "WWA+",
    endpoint: oauth.resource,
    transport: "streamable-http",
    authentication: {
      oauth: { resource_metadata: oauth.metadataUrl, dynamic_client_registration: true },
      pairing: `${deps.publicUrl}/oauth/device`,
      api_key: "Authorization: Bearer wwa_live_… | wwa_test_…",
    },
    stdio: "wwa mcp",
    toolsets: [...new Set(CATALOG.map((tool) => tool.set))].map((set) => ({
      id: set,
      default: DEFAULT_TOOLSETS.includes(set),
      tools: CATALOG.filter((tool) => tool.set === set).map((tool) => tool.name),
    })),
  };

  return {
    url: oauth.resource,
    issuer: deps.publicUrl,
    /** Atende `/mcp`, `/oauth/*` e `/.well-known/*`; `null` quando o caminho não é daqui. */
    async handle(request: Request): Promise<Response | null> {
      const { pathname } = new URL(request.url);
      if (pathname === "/mcp") return withCors(await serve(request));
      if ((pathname === "/mcp/info" || pathname === "/.well-known/mcp.json") && request.method === "GET")
        return withCors(Response.json(info));
      return oauth.handle(request);
    },
    /** Permissão que quem decide um pedido também precisa ter; `null` se a ferramenta saiu do catálogo. */
    permissionOf: (tool: string): Permission | null => toolNamed(tool)?.permission ?? null,
    /**
     * Roda uma ação aprovada, com a conexão ou a chave que pediu, conferida de novo agora. Quem chama já marcou o pedido como aprovado, o que
     * só acontece uma vez.
     */
    async runApproved(ctx: TenantContext, request: ClientRequest): Promise<{ ok: boolean; outcome: string }> {
      const requester = await requesterOf(ctx, request);
      const locale = requester?.locale ?? "pt-BR";
      const t = createTranslator(locale);
      const tool = toolNamed(request.tool);
      if (requester === null || tool === null) return { ok: false, outcome: t("mcpErro.conexaoRevogada") };
      try {
        const s = await run(open(requester));
        if (!reaches(s, tool)) return { ok: false, outcome: t("mcpErro.semPermissao") };
        const input = tool.check(request.arguments);
        if (!input.ok) return { ok: false, outcome: t("mcpErro.entrada", { problemas: input.problems }) };
        return { ok: true, outcome: render(await execute(s, tool, input.data), tool, locale).join("\n") };
      } catch (error) {
        return { ok: false, outcome: describeFailure(error, locale) };
      }
    },
  };

  async function requesterOf(ctx: TenantContext, request: ClientRequest): Promise<Principal | null> {
    const place = { workspaceId: ctx.workspaceId, environment: ctx.environment };
    if (request.connectionId !== null) {
      const c = (await store.inTenant(ctx, (tx) => tx.listClientConnections())).find(
        (x) => x.id === request.connectionId && x.revokedAt === null,
      );
      if (c === undefined) return null;
      return {
        identity: connectionIdentity({
          id: c.id,
          userId: c.createdBy,
          ...place,
          scopes: ACCESS_PERMISSIONS[c.access],
          via: "connection",
        }),
        name: c.name,
        ...place,
        readOnly: c.access === "read",
        toolsets: c.toolsets,
        allowCleanup: c.allowCleanup,
        locale: resolveLocale(c.locale),
        connectionId: c.id,
        apiKeyId: null,
      };
    }
    const k = (await store.inTenant(ctx, (tx) => tx.listApiKeys())).find(
      (x) => x.id === request.apiKeyId && x.revokedAt === null,
    );
    if (k === undefined) return null;
    return {
      identity: connectionIdentity({ id: k.id, userId: k.createdBy, ...place, scopes: k.scopes, via: "api_key" }),
      name: k.name,
      ...place,
      readOnly: false,
      toolsets: DEFAULT_TOOLSETS,
      allowCleanup: false,
      locale: "pt-BR",
      connectionId: null,
      apiKeyId: k.id,
    };
  }
}

/** Pendente fora do prazo aparece vencido: ninguém mais consegue aprovar. */
export const requestStatus = (r: ClientRequest, now = new Date()) =>
  r.status === "pending" && r.expiresAt <= now ? ("expired" as const) : r.status;

const CODE_OF: Partial<Record<(TenancyError | WebError)["_tag"], string>> = {
  NotFound: "NOT_FOUND",
  Forbidden: "FORBIDDEN",
  InvalidInput: "BAD_REQUEST",
  Conflict: "CONFLICT",
  CreditsExhausted: "CREDITS_EXHAUSTED",
  Unavailable: "SERVICE_UNAVAILABLE",
};
function errorKey(code: string): MessageKey {
  switch (code) {
    case "NOT_FOUND":
      return "mcpErro.naoEncontrado";
    case "FORBIDDEN":
      return "mcpErro.semPermissao";
    case "BAD_REQUEST":
      return "mcpErro.dadosInvalidos";
    case "CONFLICT":
      return "mcpErro.conflito";
    case "CREDITS_EXHAUSTED":
      return "mcpErro.semCreditos";
    case "SERVICE_UNAVAILABLE":
      return "mcpErro.indisponivel";
    default:
      return "mcpErro.falha";
  }
}

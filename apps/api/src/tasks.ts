import { type TaskCreateInput, taskCreateInput } from "@wwa/contracts";
import {
  cancelTask,
  canonicalJson,
  createTask,
  getFile,
  isSettled,
  listAgents,
  readTask,
  resolveAuthorizedTenant,
  responseId,
  sha256Hex,
  type TaskEvent,
  type TaskPart,
  type TaskRefusal,
  type TaskRefused,
  type TaskView,
  type TenancyError,
  type TenantContext,
  taskEvents,
  taskResponse,
  toTaskFile,
  type WebError,
  withIdempotency,
} from "@wwa/core";
import { Effect } from "effect";
import type { PublicContext } from "./public.ts";
import type { Log, TenancyDeps } from "./tenancy.ts";

/**
 * API de tarefas (spec 107): `/v1/responses`, `/v1/agents`, `/v1/harnesses` e `/v1/files`. Fica fora do roteador do oRPC porque a mesma
 * rota responde JSON ou SSE. A tarefa segue mesmo que quem pediu desconecte; acompanhar é reler o diário.
 */
export interface TaskApiOptions {
  /** Quanto uma chamada sem `stream` espera pelo fim. Fica abaixo dos 100 s que proxies comuns toleram. */
  readonly waitMs?: number;
  /** Teto de um acompanhamento; depois dele o cliente retoma com `starting_after`. */
  readonly streamMs?: number;
  readonly pollMs?: number;
  /** De quanto em quanto tempo o acompanhamento confere se a chave ainda vale e manda sinal de vida. */
  readonly heartbeatMs?: number;
  /** Esperas abertas ao mesmo tempo por chave. */
  readonly maxOpenPerKey?: number;
}
const DEFAULTS = { waitMs: 90_000, streamMs: 30 * 60_000, pollMs: 250, heartbeatMs: 10_000, maxOpenPerKey: 20 };
const MAX_POLL_MS = 2_000;
const MAX_BODY = 1_000_000;

type Identity = PublicContext["identity"];

/** Erro da API pública: `code` e `status` como sempre, mais `error` no formato que os SDKs de Responses leem. */
export const problem = (status: number, code: string, message = code, param: string | null = null) =>
  Response.json(
    {
      code,
      status,
      error: { message, type: status >= 500 ? "server_error" : "invalid_request_error", code, param },
    },
    { status },
  );

const REFUSALS: Record<TaskRefusal, readonly [status: number, message: string, param: string]> = {
  agent_not_found: [404, "No agent with this id in the key's workspace and environment.", "metadata.agent_id"],
  agent_mismatch: [400, "The previous response belongs to another agent.", "metadata.agent_id"],
  previous_response_not_found: [404, "No response with this id.", "previous_response_id"],
  previous_response_in_progress: [409, "The previous response has not finished yet.", "previous_response_id"],
  previous_response_already_continued: [
    409,
    "The previous response was already continued. Continue from the latest one.",
    "previous_response_id",
  ],
  conversation_with_person: [409, "A person took over this conversation.", "previous_response_id"],
  file_not_found: [404, "No file with this id.", "input"],
  input_empty: [400, "The task has no text.", "input"],
  input_too_large: [400, "The task and its files exceed 20,000 characters.", "input"],
};

type Failure = TenancyError | WebError | TaskRefused;
function failed(failure: Failure, log?: Log): Response {
  switch (failure._tag) {
    case "TaskRefused": {
      const [status, message, param] = REFUSALS[failure.reason];
      return problem(status, failure.reason, message, param);
    }
    case "InvalidInput":
      return problem(400, "missing_required_parameter", `Missing required parameter: ${failure.field}.`, failure.field);
    case "NotFound":
      return problem(404, "NOT_FOUND", "Not found.");
    case "Forbidden":
      return problem(403, "FORBIDDEN", "The key does not have the agents.run scope, or its owner lost it.");
    case "TwoFactorRequired":
      return problem(403, "TWO_FACTOR_REQUIRED", "The organization requires two-factor authentication.");
    case "Unauthenticated":
      return problem(401, "UNAUTHORIZED", "Invalid API key.");
    case "Conflict":
      return problem(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This Idempotency-Key was used with another body, or its first request is still being accepted.",
      );
    default:
      log?.({ level: "error", msg: "api de tarefas indisponível", error: failure._tag });
      return problem(503, "SERVICE_UNAVAILABLE", "Try again in a moment.");
  }
}

class Refused extends Error {
  readonly response: Response;
  constructor(response: Response) {
    super("recusado");
    this.response = response;
  }
}

/** `data:<tipo>;base64,…` de um arquivo de texto. Binário é recusado: virar lixo na mensagem seria pior. */
function decodeText(dataUrl: string): string {
  const refuse = () =>
    new Refused(problem(400, "unsupported_file", "Only UTF-8 text files as a base64 data URL are supported.", "input"));
  const encoded = /^data:[^,]*;base64,([A-Za-z0-9+/=\s]*)$/.exec(dataUrl)?.[1];
  if (encoded === undefined) throw refuse();
  try {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (content.includes("\0")) throw refuse();
    return content;
  } catch {
    throw refuse();
  }
}

const withoutPrefix = (id: string, prefix: string) => (id.startsWith(prefix) ? id.slice(prefix.length) : "");

function toParts(input: TaskCreateInput["input"]): TaskPart[] {
  if (typeof input === "string") return [{ kind: "text", text: input }];
  return input.flatMap(({ content }): TaskPart[] =>
    typeof content === "string"
      ? [{ kind: "text", text: content }]
      : content.map((part): TaskPart => {
          if (part.type === "input_text") return { kind: "text", text: part.text };
          if ("file_id" in part) return { kind: "library", fileId: withoutPrefix(part.file_id, "file_") };
          return { kind: "file", name: part.filename, content: decodeText(part.file_data) };
        }),
  );
}

async function parseBody(request: Request): Promise<TaskCreateInput> {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new Refused(problem(413, "request_too_large", "The request body exceeds 1 MB."));
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Refused(problem(400, "invalid_json", "The request body is not valid JSON."));
  }
  const parsed = taskCreateInput.safeParse(json);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  if (issue?.code === "unrecognized_keys") {
    const param = [...issue.path, issue.keys[0]].join(".");
    throw new Refused(problem(400, "unsupported_parameter", `Unsupported parameter: ${param}.`, param));
  }
  const param = issue?.path.join(".") || null;
  throw new Refused(problem(400, "invalid_request", `Invalid value for ${param ?? "the body"}.`, param));
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createTaskApi(deps: { tenancy: TenancyDeps | undefined; log?: Log; tasks?: TaskApiOptions }) {
  const options = { ...DEFAULTS, ...deps.tasks };
  const open = new Map<string, number>();

  /** Resolve o tenant com `agents.run` a cada chamada: quem perde o acesso para de ver a tarefa na leitura seguinte. */
  async function run<A>(
    t: TenancyDeps,
    identity: Identity,
    program: (ctx: TenantContext) => Effect.Effect<A, Failure>,
  ): Promise<A> {
    const { workspaceId, environment } = identity.apiKey;
    const result = await Effect.runPromise(
      Effect.result(
        Effect.flatMap(
          resolveAuthorizedTenant(t.store, identity, workspaceId, environment, "agents.run"),
          (ctx): Effect.Effect<A, Failure> => program(ctx),
        ),
      ),
    );
    if (result._tag === "Failure") throw new Refused(failed(result.failure, deps.log));
    return result.success;
  }

  /** Reserva uma espera da chave; devolve quem libera. */
  function occupy(keyId: string): () => void {
    const current = open.get(keyId) ?? 0;
    if (current >= options.maxOpenPerKey)
      throw new Refused(
        problem(429, "too_many_open_requests", "Too many open requests for this key. Use background: true and poll."),
      );
    open.set(keyId, current + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (open.get(keyId) ?? 1) - 1;
      if (left <= 0) open.delete(keyId);
      else open.set(keyId, left);
    };
  }

  const read = (t: TenancyDeps, identity: Identity, runId: string) =>
    run(t, identity, (ctx) => readTask(t.store, ctx, runId));

  async function wait(t: TenancyDeps, identity: Identity, runId: string, signal: AbortSignal): Promise<TaskView> {
    const release = occupy(identity.apiKey.id);
    try {
      const deadline = Date.now() + options.waitMs;
      let delay = options.pollMs;
      let view = await read(t, identity, runId);
      while (!isSettled(view.run.status) && !signal.aborted && Date.now() + delay <= deadline) {
        await sleep(delay);
        delay = Math.min(delay * 1.5, MAX_POLL_MS);
        view = await read(t, identity, runId);
      }
      return view;
    } finally {
      release();
    }
  }

  async function follow(
    t: TenancyDeps,
    first: Identity,
    identify: () => Promise<Identity | null>,
    runId: string,
    startingAfter: number,
    background: boolean,
  ): Promise<Response> {
    const release = occupy(first.apiKey.id);
    let view: TaskView;
    try {
      // Antes de abrir o stream: 404 e 403 saem como erro HTTP normal.
      view = await read(t, first, runId);
    } catch (error) {
      release();
      throw error;
    }
    const encoder = new TextEncoder();
    let closed = false;
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (chunk: string) => {
          if (!closed) controller.enqueue(encoder.encode(chunk));
        };
        let last = startingAfter;
        let delay = options.pollMs;
        let identity = first;
        const deadline = Date.now() + options.streamMs;
        let beat = Date.now();
        try {
          while (!closed) {
            const fresh = taskEvents(view).filter((e) => e.sequence_number > last);
            for (const event of fresh) {
              send(`event: ${event.type}\ndata: ${JSON.stringify(withBackground(event, background))}\n\n`);
              last = event.sequence_number;
            }
            if (isSettled(view.run.status) || Date.now() >= deadline) break;
            delay = fresh.length > 0 ? options.pollMs : Math.min(delay * 1.5, MAX_POLL_MS);
            await sleep(delay);
            if (Date.now() - beat >= options.heartbeatMs) {
              beat = Date.now();
              send(": keepalive\n\n");
              const again = await identify();
              if (again === null) break;
              identity = again;
            }
            view = await read(t, identity, runId);
          }
        } catch (error) {
          // O cliente retoma com `starting_after`; aqui só fica o registro.
          if (!(error instanceof Refused))
            deps.log?.({ level: "error", msg: "acompanhamento interrompido", error: String(error) });
        } finally {
          release();
          if (!closed) {
            closed = true;
            controller.close();
          }
        }
      },
      cancel() {
        closed = true;
        release();
      },
    });
    return new Response(body, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
      },
    });
  }

  const withBackground = (event: TaskEvent, background: boolean) =>
    "response" in event ? { ...event, response: { ...(event.response as object), background } } : event;

  async function create(
    t: TenancyDeps,
    request: Request,
    identity: Identity,
    identify: () => Promise<Identity | null>,
  ) {
    const key = request.headers.get("idempotency-key");
    if (key !== null && (key.length === 0 || key.length > 255))
      throw new Refused(problem(400, "BAD_REQUEST", "Idempotency-Key must have 1 to 255 characters."));
    const { stream, background, ...task } = await parseBody(request);
    const metadata = task.metadata ?? {};
    const previous = task.previous_response_id ?? null;
    if (metadata.harness_id !== undefined && metadata.harness_id !== "wwa")
      throw new Refused(problem(404, "harness_not_found", "No harness with this id.", "metadata.harness_id"));
    const input = {
      agentId: metadata.agent_id ?? null,
      previousRunId: previous === null ? null : withoutPrefix(previous, "resp_"),
      parts: toParts(task.input),
      metadata,
    };
    let runId: string;
    let replayed = false;
    if (key === null) runId = (await run(t, identity, (ctx) => createTask(t.store, ctx, input))).runId;
    else {
      // A chave guarda só qual tarefa nasceu: mudar entre esperar, acompanhar e segundo plano ainda é o mesmo pedido.
      const requestHash = await sha256Hex(`POST /v1/responses\n${canonicalJson(task)}`);
      const outcome = await run(t, identity, (ctx) =>
        withIdempotency<Failure>(
          t.store,
          ctx,
          { apiKeyId: identity.apiKey.id, key, requestHash },
          Effect.map(createTask(t.store, ctx, input), (body) => ({ status: 200, body })),
        ),
      );
      runId = (outcome.body as { runId: string }).runId;
      replayed = outcome.replayed;
    }
    let response: Response;
    if (stream === true) response = await follow(t, identity, identify, runId, -1, background === true);
    else {
      const view =
        background === true ? await read(t, identity, runId) : await wait(t, identity, runId, request.signal);
      response = Response.json({ ...taskResponse(view), background: background === true });
    }
    if (replayed) response.headers.set("idempotent-replayed", "true");
    // Se a conexão cair antes do primeiro evento, o cliente ainda sabe qual tarefa procurar.
    response.headers.set("wwa-response-id", responseId(runId));
    return response;
  }

  async function route(
    t: TenancyDeps,
    request: Request,
    url: URL,
    identity: Identity,
    identify: () => Promise<Identity | null>,
  ): Promise<Response | null> {
    const [, , area, rawId, action, extra] = url.pathname.split("/");
    if (area !== "responses" && area !== "agents" && area !== "harnesses" && area !== "files") return null;
    const is = (method: string, shape: boolean) => request.method === method && shape && extra === undefined;

    if (area === "responses") {
      if (is("POST", rawId === undefined)) return create(t, request, identity, identify);
      const runId = withoutPrefix(rawId ?? "", "resp_");
      if (is("GET", rawId !== undefined && action === undefined)) {
        if (url.searchParams.get("stream") !== "true")
          return Response.json(taskResponse(await read(t, identity, runId)));
        const after = url.searchParams.get("starting_after") ?? "-1";
        if (!/^(-1|\d{1,9})$/.test(after))
          throw new Refused(problem(400, "invalid_request", "Invalid value for starting_after.", "starting_after"));
        return follow(t, identity, identify, runId, Number(after), false);
      }
      if (is("POST", action === "cancel")) {
        await run(t, identity, (ctx) => cancelTask(t.store, ctx, runId));
        return Response.json(taskResponse(await read(t, identity, runId)));
      }
    } else if (area === "files" && request.method === "GET" && rawId !== undefined) {
      const id = withoutPrefix(rawId, "file_");
      if (is("GET", action === undefined || action === "content")) {
        const file = await run(t, identity, (ctx) => getFile(t.store, ctx, id));
        if (action === undefined) return Response.json(toTaskFile(file));
        // Sempre como download: o conteúdo é do agente e não pode virar página nesta origem.
        return new Response(file.content, {
          headers: {
            "content-type": `${file.mime}; charset=utf-8`,
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
            "x-content-type-options": "nosniff",
          },
        });
      }
    } else if (is("GET", rawId === undefined)) {
      const agents = await run(t, identity, (ctx) => listAgents(t.store, ctx));
      if (area === "agents")
        return Response.json({
          object: "list",
          data: agents.map((a) => ({
            id: a.id,
            object: "agent",
            name: a.name,
            area: a.area,
            model: a.model,
            harness_id: "wwa",
            created_at: Math.floor(a.createdAt.getTime() / 1000),
          })),
        });
      const capabilities = {
        streaming: true,
        continuation: true,
        cancellation: true,
        file_input: true,
        file_output: true,
        idempotency: true,
        human_approval: true,
      };
      return Response.json({
        object: "list",
        data: [{ id: "wwa", object: "harness", name: "WWA+ Harness", capabilities }],
      });
    }
    return problem(404, "NOT_FOUND", "Not found.");
  }

  return {
    /** `null` se a rota não é da API de tarefas. */
    async handle(
      request: Request,
      url: URL,
      identity: Identity,
      identify: () => Promise<Identity | null>,
    ): Promise<Response | null> {
      if (deps.tenancy === undefined) return problem(503, "SERVICE_UNAVAILABLE");
      try {
        return await route(deps.tenancy, request, url, identity, identify);
      } catch (error) {
        if (error instanceof Refused) return error.response;
        throw error;
      }
    },
  };
}

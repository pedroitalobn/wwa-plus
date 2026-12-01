import { OpenAPIGenerator } from "@orpc/openapi";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { implement, ORPCError } from "@orpc/server";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { API_VERSIONS, publicContract } from "@wwa/contracts";
import {
  createNote,
  type Identity,
  listAudit,
  listNotes,
  myPermissions,
  type Permission,
  removeNote,
  resolveAuthorizedTenant,
  resolveTenant,
  sha256Hex,
  type TenancyError,
  type TenantContext,
  updateNote,
  type WebError,
  withIdempotency,
} from "@wwa/core";
import { Data, Effect } from "effect";
import { type Log, runOrThrow, type TenancyDeps, toAuditEntry, toNote } from "./tenancy.ts";

/** Todo procedimento público e o que ele exige (spec 007): o `satisfies` obriga rota nova a declarar. */
type PublicPath = "me" | `notes.${keyof (typeof publicContract)["notes"] & string}` | "audit.list";
export const PUBLIC_ACCESS = {
  me: "identity",
  "notes.list": "notes.read",
  "notes.create": "notes.write",
  "notes.update": "notes.write",
  "notes.remove": "notes.write",
  "audit.list": "audit.read",
} as const satisfies Record<PublicPath, Permission | "identity">;

interface PublicContext {
  readonly identity: Identity & { readonly apiKey: NonNullable<Identity["apiKey"]> };
}

class ServerFailure extends Data.TaggedError("ServerFailure")<{ readonly response: Response }> {}

const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ code, status }), { status, headers: { "content-type": "application/json" } });

/**
 * API pública em `/v1` (spec 007): chave de API no lugar da sessão, workspace e ambiente da chave, `Idempotency-Key` nas escritas,
 * `WWA-Version` e o documento OpenAPI em `/v1/openapi.json`.
 */
export function createPublicApi(deps: { tenancy: TenancyDeps | undefined; log?: Log }) {
  const os = implement(publicContract).$context<PublicContext>();
  const need = () => {
    if (deps.tenancy === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.tenancy;
  };
  const inTenant = <A>(
    identity: PublicContext["identity"],
    route: Exclude<PublicPath, "me">,
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = need();
    const key = identity.apiKey;
    return runOrThrow(
      Effect.flatMap(
        resolveAuthorizedTenant(t.store, identity, key.workspaceId, key.environment, PUBLIC_ACCESS[route]),
        program(t),
      ),
      deps.log,
    );
  };

  const router = os.router({
    me: os.me.handler(async ({ context }) => {
      const t = need();
      const key = context.identity.apiKey;
      const ctx = await runOrThrow(
        resolveTenant(t.store, context.identity, key.workspaceId, key.environment),
        deps.log,
      );
      const permissions = await runOrThrow(
        myPermissions(t.store, context.identity, { organizationId: ctx.organizationId, workspaceId: ctx.workspaceId }),
        deps.log,
      );
      return {
        userId: ctx.userId,
        organizationId: ctx.organizationId,
        workspaceId: ctx.workspaceId,
        environment: ctx.environment,
        scopes: [...key.scopes],
        permissions,
      };
    }),
    notes: {
      list: os.notes.list.handler(async ({ context }) => ({
        data: (await inTenant(context.identity, "notes.list", (t) => (ctx) => listNotes(t.store, ctx))).map(toNote),
      })),
      create: os.notes.create.handler(async ({ context, input }) =>
        toNote(await inTenant(context.identity, "notes.create", (t) => (ctx) => createNote(t.store, ctx, input))),
      ),
      update: os.notes.update.handler(async ({ context, input }) => {
        const patch = {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        };
        if (Object.keys(patch).length === 0) throw new ORPCError("BAD_REQUEST");
        return toNote(
          await inTenant(context.identity, "notes.update", (t) => (ctx) => updateNote(t.store, ctx, input.id, patch)),
        );
      }),
      remove: os.notes.remove.handler(({ context, input }) =>
        inTenant(context.identity, "notes.remove", (t) => (ctx) => removeNote(t.store, ctx, input.id)),
      ),
    },
    audit: {
      list: os.audit.list.handler(async ({ context, input }) => ({
        data: (
          await inTenant(context.identity, "audit.list", (t) => (ctx) => listAudit(t.store, ctx, input.limit))
        ).map(toAuditEntry),
      })),
    },
  });

  const handler = new OpenAPIHandler(router);
  let document: Promise<unknown> | undefined;
  const openapi = () => {
    document ??= new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] }).generate(publicContract, {
      info: { title: "WWA+ API", version: API_VERSIONS[0] },
      servers: [{ url: "/v1" }],
      security: [{ bearer: [] }],
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    });
    return document;
  };

  async function run(request: Request, identity: PublicContext["identity"]) {
    const { matched, response } = await handler.handle(request, { prefix: "/v1", context: { identity } });
    return matched ? response : problem(404, "NOT_FOUND");
  }

  async function handle(request: Request): Promise<Response> {
    const version = request.headers.get("wwa-version") ?? API_VERSIONS[0];
    if (!(API_VERSIONS as readonly string[]).includes(version)) return problem(400, "UNSUPPORTED_VERSION");
    const url = new URL(request.url);
    if (url.pathname === "/v1/openapi.json" && request.method === "GET") {
      return Response.json(await openapi());
    }
    const t = deps.tenancy;
    if (t === undefined) return problem(503, "SERVICE_UNAVAILABLE");
    const secret = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const key = secret === undefined ? null : await t.store.resolveApiKey(secret);
    if (key === null) return problem(401, "UNAUTHORIZED");
    const identity: PublicContext["identity"] = {
      userId: key.userId,
      via: "api_key",
      apiKey: { id: key.id, scopes: key.scopes, workspaceId: key.workspaceId, environment: key.environment },
    };

    const idempotencyKey = request.headers.get("idempotency-key");
    if (request.method === "GET" || idempotencyKey === null) return run(request, identity);
    if (idempotencyKey.length === 0 || idempotencyKey.length > 255) return problem(400, "BAD_REQUEST");

    const body = await request.text();
    const requestHash = await sha256Hex(`${request.method} ${url.pathname}\n${body}`);
    const replayable = (r: Request) =>
      new Request(r.url, { method: r.method, headers: r.headers, body: body === "" ? null : body });
    const outcome = await Effect.runPromise(
      Effect.result(
        Effect.flatMap(resolveTenant(t.store, identity, key.workspaceId, key.environment), (ctx) =>
          withIdempotency(
            t.store,
            ctx,
            { apiKeyId: key.id, key: idempotencyKey, requestHash },
            Effect.flatMap(
              Effect.promise(() => run(replayable(request), identity)),
              (response) =>
                response.status >= 500
                  ? Effect.fail(new ServerFailure({ response }))
                  : Effect.promise(async () => ({ status: response.status, body: (await response.json()) as unknown })),
            ),
          ),
        ),
      ),
    );
    if (outcome._tag === "Failure") {
      const failure = outcome.failure;
      if (failure._tag === "ServerFailure") return failure.response;
      if (failure._tag === "Conflict") return problem(409, "IDEMPOTENCY_CONFLICT");
      if (failure._tag === "NotFound") return problem(401, "UNAUTHORIZED");
      if (failure._tag === "TwoFactorRequired") return problem(403, "TWO_FACTOR_REQUIRED");
      deps.log?.({ level: "error", msg: "idempotência indisponível", error: failure._tag });
      return problem(503, "SERVICE_UNAVAILABLE");
    }
    const headers = new Headers({ "content-type": "application/json" });
    if (outcome.success.replayed) headers.set("idempotent-replayed", "true");
    return new Response(JSON.stringify(outcome.success.body), { status: outcome.success.status, headers });
  }

  return {
    async handle(request: Request): Promise<Response> {
      const response = await handle(request);
      const withVersion = new Response(response.body, response);
      withVersion.headers.set("wwa-version", request.headers.get("wwa-version") ?? API_VERSIONS[0]);
      return withVersion;
    },
  };
}

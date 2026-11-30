import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract } from "@wwa/contracts";
import {
  createNote,
  getReach,
  type HealthPort,
  listAudit,
  listNotes,
  removeNote,
  runSystemStatus,
  type StatusConfig,
  type TenancyError,
  type TenantContext,
  updateNote,
} from "@wwa/core";
import { Effect } from "effect";
import { Hono } from "hono";
import {
  identityOf,
  type Log,
  type RequestContext,
  runOrThrow,
  type TenancyDeps,
  tenantOf,
  toAuditEntry,
  toNote,
} from "./tenancy.ts";

export interface AppDeps {
  readonly ports: readonly HealthPort[];
  readonly config: StatusConfig;
  readonly log?: Log;
  /** Tenancy (spec 002). Sem ela, os procedimentos de workspace respondem SERVICE_UNAVAILABLE. */
  readonly tenancy?: TenancyDeps;
}

/** Monta a API: oRPC em `/rpc` (contratos de `@wwa/contracts`) e `GET /health` para orquestradores. */
export function createApp(deps: AppDeps): Hono {
  const os = implement(contract).$context<RequestContext>();
  const log = deps.log;
  const needTenancy = (): TenancyDeps => {
    if (deps.tenancy === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.tenancy;
  };
  const inTenant = <A>(
    headers: Headers,
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(tenantOf(t, headers), program(t)), log);
  };

  const router = os.router({
    system: {
      status: os.system.status.handler(() => runSystemStatus(deps.ports, deps.config)),
      echo: os.system.echo.handler(({ input }) => ({
        message: input.message,
        receivedAt: (deps.config.now?.() ?? new Date()).toISOString(),
      })),
    },
    tenancy: {
      context: os.tenancy.context.handler(({ context }) => {
        const t = needTenancy();
        return runOrThrow(
          Effect.flatMap(identityOf(t, context.headers), (identity) => getReach(t.store, identity)),
          log,
        ).then((r) => ({
          user: { ...r.user },
          organizations: r.organizations.map((o) => ({
            ...o,
            enterprise: { ...o.enterprise },
            workspaces: o.workspaces.map((w) => ({ ...w })),
          })),
        }));
      }),
    },
    notes: {
      list: os.notes.list.handler(async ({ context }) =>
        (await inTenant(context.headers, (t) => (ctx) => listNotes(t.store, ctx))).map(toNote),
      ),
      create: os.notes.create.handler(async ({ context, input }) =>
        toNote(await inTenant(context.headers, (t) => (ctx) => createNote(t.store, ctx, input))),
      ),
      update: os.notes.update.handler(async ({ context, input }) => {
        const patch = {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        };
        return toNote(await inTenant(context.headers, (t) => (ctx) => updateNote(t.store, ctx, input.id, patch)));
      }),
      remove: os.notes.remove.handler(({ context, input }) =>
        inTenant(context.headers, (t) => (ctx) => removeNote(t.store, ctx, input.id)),
      ),
    },
    audit: {
      list: os.audit.list.handler(async ({ context, input }) =>
        (await inTenant(context.headers, (t) => (ctx) => listAudit(t.store, ctx, input.limit))).map(toAuditEntry),
      ),
    },
    dev: {
      identities: os.dev.identities.handler(async () => {
        const lister = deps.config.environment === "production" ? null : deps.tenancy?.devIdentities;
        if (lister === null || lister === undefined) throw new ORPCError("NOT_FOUND");
        try {
          return await lister();
        } catch (cause) {
          log?.({ level: "error", msg: "identidades de desenvolvimento indisponíveis", cause: String(cause) });
          throw new ORPCError("SERVICE_UNAVAILABLE");
        }
      }),
    },
  });
  const rpc = new RPCHandler(router);
  const app = new Hono();

  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    log?.({
      level: "info",
      msg: "request",
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });

  app.get("/health", (c) => c.json({ ok: true }));

  app.use("/rpc/*", async (c, next) => {
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      context: { headers: c.req.raw.headers },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}

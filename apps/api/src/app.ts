import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract } from "@wwa/contracts";
import {
  createNote,
  createProxyProfile,
  getReach,
  type HealthPort,
  listAudit,
  listNotes,
  listProxyProfiles,
  type ProxyProfileRecord,
  removeNote,
  removeProxyProfile,
  runSystemStatus,
  type SecretBox,
  type StatusConfig,
  scrapePage,
  setRequireTwoFactor,
  type TenancyError,
  type TenantContext,
  testProxyProfile,
  updateNote,
  type WebError,
  type WebScraper,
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
  /** Auth (spec 003): trata `/api/auth/*` e informa os logins sociais configurados. */
  readonly auth?: {
    readonly handler: (request: Request) => Promise<Response>;
    readonly providers: { readonly google: boolean; readonly microsoft: boolean };
  };
  /** Caixa de saída de desenvolvimento (só fora de produção). */
  readonly devOutbox?: {
    list(to?: string): readonly { id: number; to: string; subject: string; text: string; sentAt: Date }[];
  };
  /** Raspagem e cofre (spec 156). Sem eles, web.* e proxies.* respondem SERVICE_UNAVAILABLE. */
  readonly web?: { readonly scraper: WebScraper; readonly box: SecretBox };
}

const toProxyProfile = (p: ProxyProfileRecord) => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  host: p.host,
  port: p.port,
  hasCredentials: p.hasCredentials,
  isDefault: p.isDefault,
  createdAt: p.createdAt.toISOString(),
});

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
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(tenantOf(t, headers), program(t)), log);
  };
  const needWeb = () => {
    if (deps.web === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.web;
  };

  const router = os.router({
    system: {
      status: os.system.status.handler(() => runSystemStatus(deps.ports, deps.config)),
      echo: os.system.echo.handler(({ input }) => ({
        message: input.message,
        receivedAt: (deps.config.now?.() ?? new Date()).toISOString(),
      })),
    },
    auth: {
      providers: os.auth.providers.handler(() => ({
        google: deps.auth?.providers.google ?? false,
        microsoft: deps.auth?.providers.microsoft ?? false,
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
    organizations: {
      setRequireTwoFactor: os.organizations.setRequireTwoFactor.handler(({ context, input }) => {
        const t = needTenancy();
        return runOrThrow(
          Effect.flatMap(identityOf(t, context.headers), (identity) =>
            setRequireTwoFactor(t.store, identity, input.organizationId, input.required),
          ),
          log,
        );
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
    web: {
      scrape: os.web.scrape.handler(async ({ context, input }) => {
        const web = needWeb();
        const result = await inTenant(
          context.headers,
          (t) => (ctx) =>
            scrapePage({ store: t.store, ...web }, ctx, {
              url: input.url,
              proxyProfileId: input.proxyProfileId,
              timeoutMs: input.timeoutMs,
            }),
        );
        return { ...result, links: { internal: [...result.links.internal], external: [...result.links.external] } };
      }),
    },
    proxies: {
      list: os.proxies.list.handler(async ({ context }) =>
        (await inTenant(context.headers, (t) => (ctx) => listProxyProfiles(t.store, ctx))).map(toProxyProfile),
      ),
      create: os.proxies.create.handler(async ({ context, input }) => {
        const web = needWeb();
        return toProxyProfile(
          await inTenant(
            context.headers,
            (t) => (ctx) => createProxyProfile({ store: t.store, box: web.box }, ctx, input),
          ),
        );
      }),
      remove: os.proxies.remove.handler(({ context, input }) =>
        inTenant(context.headers, (t) => (ctx) => removeProxyProfile(t.store, ctx, input.id)),
      ),
      test: os.proxies.test.handler(({ context, input }) => {
        const web = needWeb();
        return inTenant(context.headers, (t) => (ctx) => testProxyProfile({ store: t.store, ...web }, ctx, input.id));
      }),
    },
    dev: {
      emails: os.dev.emails.handler(({ input }) => {
        if (deps.config.environment === "production" || deps.devOutbox === undefined) throw new ORPCError("NOT_FOUND");
        return deps.devOutbox.list(input.to).map((e) => ({ ...e, sentAt: e.sentAt.toISOString() }));
      }),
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

  app.all("/api/auth/*", async (c): Promise<Response> => {
    if (deps.auth === undefined) return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
    return deps.auth.handler(c.req.raw);
  });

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

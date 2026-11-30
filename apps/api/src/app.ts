import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract } from "@wwa/contracts";
import {
  type Assignment,
  addToTeam,
  assignFunction,
  createDepartment,
  createFunction,
  createNote,
  createProxyProfile,
  createRole,
  createTeam,
  DEFAULT_MEMBER_ROLE,
  deleteDepartment,
  deleteFunction,
  deleteRole,
  deleteTeam,
  getDirectory,
  getReach,
  type HealthPort,
  type Identity,
  listAssignments,
  listAudit,
  listFunctions,
  listMembers,
  listNotes,
  listProxyProfiles,
  listRoles,
  myPermissions,
  PERMISSIONS,
  type ProxyProfileRecord,
  removeFromTeam,
  removeNote,
  removeProxyProfile,
  runSystemStatus,
  type SecretBox,
  type StatusConfig,
  SYSTEM_ROLE_KEYS,
  SYSTEM_ROLES,
  scrapePage,
  setRequireTwoFactor,
  setVisibilityRule,
  systemRoleRef,
  type TenancyError,
  type TenantContext,
  testProxyProfile,
  unassignFunction,
  updateDepartment,
  updateNote,
  type WebError,
  type WebScraper,
} from "@wwa/core";
import { Effect } from "effect";
import { Hono } from "hono";
import type { PermissionRoute } from "./access.ts";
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

const toAssignment = (a: Assignment) => ({
  id: a.id,
  userId: a.userId,
  functionId: a.functionId,
  scope:
    a.scope.type === "workspace"
      ? { type: "workspace" as const, workspaceId: a.scope.workspaceId }
      : { type: "organization" as const },
  createdAt: a.createdAt.toISOString(),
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
    route: PermissionRoute,
    headers: Headers,
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(tenantOf(t, headers, route), program(t)), log);
  };
  /** Procedimentos da organização: o programa do core chama `authorize` com a permissão de `ROUTE_ACCESS`. */
  const asIdentity = <A>(
    headers: Headers,
    program: (t: TenancyDeps) => (identity: Identity) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(identityOf(t, headers), program(t)), log);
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
      setRequireTwoFactor: os.organizations.setRequireTwoFactor.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) => setRequireTwoFactor(t.store, identity, input.organizationId, input.required),
        ),
      ),
      setVisibilityRule: os.organizations.setVisibilityRule.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) => setVisibilityRule(t.store, identity, input.organizationId, input.rule),
        ),
      ),
    },
    notes: {
      list: os.notes.list.handler(async ({ context }) =>
        (await inTenant("notes.list", context.headers, (t) => (ctx) => listNotes(t.store, ctx))).map(toNote),
      ),
      create: os.notes.create.handler(async ({ context, input }) =>
        toNote(await inTenant("notes.create", context.headers, (t) => (ctx) => createNote(t.store, ctx, input))),
      ),
      update: os.notes.update.handler(async ({ context, input }) => {
        const patch = {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        };
        return toNote(
          await inTenant("notes.update", context.headers, (t) => (ctx) => updateNote(t.store, ctx, input.id, patch)),
        );
      }),
      remove: os.notes.remove.handler(({ context, input }) =>
        inTenant("notes.remove", context.headers, (t) => (ctx) => removeNote(t.store, ctx, input.id)),
      ),
    },
    audit: {
      list: os.audit.list.handler(async ({ context, input }) =>
        (await inTenant("audit.list", context.headers, (t) => (ctx) => listAudit(t.store, ctx, input.limit))).map(
          toAuditEntry,
        ),
      ),
    },
    web: {
      scrape: os.web.scrape.handler(async ({ context, input }) => {
        const web = needWeb();
        const result = await inTenant(
          "web.scrape",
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
        (await inTenant("proxies.list", context.headers, (t) => (ctx) => listProxyProfiles(t.store, ctx))).map(
          toProxyProfile,
        ),
      ),
      create: os.proxies.create.handler(async ({ context, input }) => {
        const web = needWeb();
        return toProxyProfile(
          await inTenant(
            "proxies.create",
            context.headers,
            (t) => (ctx) => createProxyProfile({ store: t.store, box: web.box }, ctx, input),
          ),
        );
      }),
      remove: os.proxies.remove.handler(({ context, input }) =>
        inTenant("proxies.remove", context.headers, (t) => (ctx) => removeProxyProfile(t.store, ctx, input.id)),
      ),
      test: os.proxies.test.handler(({ context, input }) => {
        const web = needWeb();
        return inTenant(
          "proxies.test",
          context.headers,
          (t) => (ctx) => testProxyProfile({ store: t.store, ...web }, ctx, input.id),
        );
      }),
    },
    authz: {
      me: os.authz.me.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) =>
            Effect.map(
              myPermissions(t.store, identity, {
                organizationId: input.organizationId,
                workspaceId: input.workspaceId,
              }),
              (permissions) => ({ permissions: [...permissions] }),
            ),
        ),
      ),
      catalog: os.authz.catalog.handler(({ context }) =>
        asIdentity(
          context.headers,
          () => () =>
            Effect.succeed({
              permissions: [...PERMISSIONS],
              systemRoles: SYSTEM_ROLE_KEYS.map((key) => ({
                key,
                ref: systemRoleRef(key),
                permissions: [...SYSTEM_ROLES[key]],
              })),
              defaultMemberRole: DEFAULT_MEMBER_ROLE,
            }),
        ),
      ),
    },
    roles: {
      list: os.roles.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listRoles(t.store, i, input.organizationId))).map((r) => ({
          ...r,
          permissions: [...r.permissions],
        })),
      ),
      create: os.roles.create.handler(async ({ context, input }) => {
        const role = await asIdentity(
          context.headers,
          (t) => (i) =>
            createRole(t.store, i, input.organizationId, { name: input.name, permissions: input.permissions }),
        );
        return { ...role, permissions: [...role.permissions] };
      }),
      remove: os.roles.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteRole(t.store, i, input.organizationId, input.id)),
      ),
    },
    functions: {
      list: os.functions.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listFunctions(t.store, i, input.organizationId))).map((f) => ({
          ...f,
          roles: [...f.roles],
        })),
      ),
      create: os.functions.create.handler(async ({ context, input }) => {
        const fn = await asIdentity(
          context.headers,
          (t) => (i) => createFunction(t.store, i, input.organizationId, { name: input.name, roles: input.roles }),
        );
        return { ...fn, roles: [...fn.roles] };
      }),
      remove: os.functions.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteFunction(t.store, i, input.organizationId, input.id)),
      ),
    },
    assignments: {
      list: os.assignments.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listAssignments(t.store, i, input.organizationId))).map(
          toAssignment,
        ),
      ),
      create: os.assignments.create.handler(async ({ context, input }) =>
        toAssignment(
          await asIdentity(
            context.headers,
            (t) => (i) =>
              assignFunction(t.store, i, input.organizationId, {
                userId: input.userId,
                functionId: input.functionId,
                scope: input.scope,
              }),
          ),
        ),
      ),
      remove: os.assignments.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => unassignFunction(t.store, i, input.organizationId, input.id)),
      ),
    },
    directory: {
      get: os.directory.get.handler(async ({ context, input }) => {
        const d = await asIdentity(context.headers, (t) => (i) => getDirectory(t.store, i, input.organizationId));
        return {
          visibilityRule: d.visibilityRule,
          members: d.members.map((m) => ({ ...m })),
          departments: d.departments.map((x) => ({ ...x })),
          teams: d.teams.map((x) => ({ ...x })),
          memberships: d.memberships.map((x) => ({ ...x })),
        };
      }),
    },
    departments: {
      create: os.departments.create.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            createDepartment(t.store, i, input.organizationId, { name: input.name, parentId: input.parentId }),
        ),
      ),
      update: os.departments.update.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            updateDepartment(t.store, i, input.organizationId, {
              id: input.id,
              ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
              ...(input.leadMemberId === undefined ? {} : { leadMemberId: input.leadMemberId }),
            }),
        ),
      ),
      remove: os.departments.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteDepartment(t.store, i, input.organizationId, input.id)),
      ),
    },
    teams: {
      create: os.teams.create.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            createTeam(t.store, i, input.organizationId, { name: input.name, departmentId: input.departmentId }),
        ),
      ),
      remove: os.teams.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteTeam(t.store, i, input.organizationId, input.id)),
      ),
    },
    memberships: {
      add: os.memberships.add.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            addToTeam(t.store, i, input.organizationId, {
              teamId: input.teamId,
              memberId: input.memberId,
              role: input.role,
            }),
        ),
      ),
      remove: os.memberships.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => removeFromTeam(t.store, i, input.organizationId, input.id)),
      ),
    },
    members: {
      list: os.members.list.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => listMembers(t.store, i, input.organizationId)),
      ),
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

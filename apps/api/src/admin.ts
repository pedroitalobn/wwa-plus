import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { adminContract } from "@wwa/contracts";
import {
  getReach,
  type Identity,
  type IdentityResolver,
  identify,
  staffAudit,
  staffImpersonate,
  staffMe,
  staffOrganizations,
  staffOrganizationView,
  type TenancyError,
  TwoFactorRequired,
} from "@wwa/core";
import { Effect } from "effect";
import { type Log, runOrThrow, type TenancyDeps } from "./tenancy.ts";

/** Todo procedimento do backoffice e quem o alcança (spec 008). O banco confere de novo em cada função. */
export const ADMIN_ACCESS = {
  me: "staff",
  "organizations.list": "staff",
  "impersonation.start": "support",
  "impersonation.view": "support",
  "audit.list": "super_admin",
} as const;

const noIdentity: IdentityResolver = { resolve: async () => null };

/**
 * Backoffice em `/admin/rpc` (spec 008). Mesmas identidades da API (sessão; identidade de desenvolvimento fora de produção). Quem não
 * é staff recebe `FORBIDDEN` em tudo; em produção, staff precisa de 2FA ligado.
 */
export function createAdminApi(deps: { tenancy: TenancyDeps | undefined; production: boolean; log?: Log }) {
  const os = implement(adminContract).$context<{ headers: Headers }>();

  const asStaff = <A>(
    headers: Headers,
    program: (t: TenancyDeps, identity: Identity) => Effect.Effect<A, TenancyError>,
  ): Promise<A> => {
    const t = deps.tenancy;
    if (t === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return runOrThrow(
      Effect.gen(function* () {
        const identity = yield* identify(t.identities ?? noIdentity, headers);
        yield* staffMe(t.store, identity);
        if (deps.production && !(yield* getReach(t.store, identity)).user.twoFactorEnabled) {
          return yield* Effect.fail(new TwoFactorRequired());
        }
        return yield* program(t, identity);
      }),
      deps.log,
    );
  };

  const router = os.router({
    me: os.me.handler(({ context }) => asStaff(context.headers, (t, i) => staffMe(t.store, i))),
    organizations: {
      list: os.organizations.list.handler(({ context, input }) =>
        asStaff(context.headers, (t, i) => staffOrganizations(t.store, i, input.search)),
      ),
    },
    impersonation: {
      start: os.impersonation.start.handler(async ({ context, input }) => {
        const r = await asStaff(context.headers, (t, i) => staffImpersonate(t.store, i, input));
        return { id: r.id, expiresAt: r.expiresAt.toISOString() };
      }),
      view: os.impersonation.view.handler(async ({ context, input }) => {
        const v = await asStaff(context.headers, (t, i) => staffOrganizationView(t.store, i, input.organizationId));
        return {
          ...v,
          expiresAt: v.expiresAt.toISOString(),
          workspaces: v.workspaces.map((w) => ({ ...w })),
          people: v.people.map((p) => ({ ...p })),
          audit: v.audit.map((a) => ({ action: a.action, at: a.at.toISOString() })),
        };
      }),
    },
    audit: {
      list: os.audit.list.handler(async ({ context }) =>
        (await asStaff(context.headers, (t, i) => staffAudit(t.store, i))).map((a) => ({
          ...a,
          at: a.at.toISOString(),
        })),
      ),
    },
  });

  return new RPCHandler(router);
}

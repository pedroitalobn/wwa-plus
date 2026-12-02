import { ORPCError } from "@orpc/server";
import { type AuditEntry, type DevIdentity, type Note, tenantHeaders } from "@wwa/contracts";
import {
  type AuditRecord,
  type EnvironmentName,
  type IdentityResolver,
  identify,
  type NoteRecord,
  resolveAuthorizedTenant,
  type TenancyError,
  type TenancyStore,
  type WebError,
} from "@wwa/core";
import { Effect } from "effect";
import { type PermissionRoute, ROUTE_ACCESS } from "./access.ts";

export interface TenancyDeps {
  readonly store: TenancyStore;
  /** Fonte da identidade: sessão (spec 003) e, fora de produção, a identidade de desenvolvimento. */
  readonly identities: IdentityResolver | null;
  /** Lista para o seletor "Entrar como"; `null` em produção. */
  readonly devIdentities: (() => Promise<DevIdentity[]>) | null;
  /** Pessoa descartável para o e2e (spec 129); `null` em produção. */
  readonly devAddMember?:
    | ((input: { organizationId: string; name: string; email: string }) => Promise<{ id: string }>)
    | null;
}

export interface RequestContext {
  readonly headers: Headers;
}

export type Log = (entry: Record<string, unknown>) => void;

const SCRAPE_STATUS = {
  BLOCKED_URL: 422,
  TIMEOUT: 504,
  PROXY_FAILED: 502,
  FETCH_FAILED: 502,
  SOCKS5_AUTH_UNSUPPORTED: 400,
} as const;

/** Traduz os erros do core para os códigos padronizados do oRPC, sem detalhe técnico no corpo. */
export function toOrpcError(error: TenancyError | WebError, log?: Log): ORPCError<string, unknown> {
  switch (error._tag) {
    case "InvalidUrl":
      return error.reason === "internal" ? new ORPCError("BLOCKED_URL", { status: 422 }) : new ORPCError("BAD_REQUEST");
    case "InvalidProxy":
      return error.reason === "socks5Auth"
        ? new ORPCError("SOCKS5_AUTH_UNSUPPORTED", { status: 400 })
        : new ORPCError("BAD_REQUEST");
    case "Conflict":
      return new ORPCError("CONFLICT");
    case "CreditsExhausted":
      return new ORPCError("CREDITS_EXHAUSTED", { status: 402 });
    case "ScrapeFailed":
      if (error.code === "UNAVAILABLE") return new ORPCError("SERVICE_UNAVAILABLE");
      return new ORPCError(error.code === "TIMEOUT" ? "SCRAPE_TIMEOUT" : error.code, {
        status: SCRAPE_STATUS[error.code],
      });
    case "Unauthenticated":
      return new ORPCError("UNAUTHORIZED");
    case "TwoFactorRequired":
      return new ORPCError("TWO_FACTOR_REQUIRED", { status: 403 });
    case "Forbidden":
      return new ORPCError("FORBIDDEN");
    case "InvalidInput":
      return new ORPCError("BAD_REQUEST");
    case "NotFound":
      return new ORPCError("NOT_FOUND");
    case "Unavailable":
      log?.({ level: "error", msg: "armazenamento indisponível", cause: String(error.cause) });
      return new ORPCError("SERVICE_UNAVAILABLE");
  }
}

export async function runOrThrow<A>(effect: Effect.Effect<A, TenancyError | WebError>, log?: Log): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (result._tag === "Success") return result.success;
  throw toOrpcError(result.failure, log);
}

export function environmentFrom(headers: Headers): EnvironmentName {
  const value = headers.get(tenantHeaders.environment);
  if (value === null || value === "" || value === "live") return "live";
  if (value === "test") return "test";
  throw new ORPCError("BAD_REQUEST");
}

const noIdentity: IdentityResolver = { resolve: async () => null };

/** Identidade, tenant e permissão do pedido (a de `ROUTE_ACCESS`): o único caminho para os procedimentos de workspace. */
export const tenantOf = (deps: TenancyDeps, headers: Headers, route: PermissionRoute) => {
  const environment = environmentFrom(headers);
  return Effect.gen(function* () {
    const identity = yield* identify(deps.identities ?? noIdentity, headers);
    return yield* resolveAuthorizedTenant(
      deps.store,
      identity,
      headers.get(tenantHeaders.workspace) ?? undefined,
      environment,
      ROUTE_ACCESS[route],
    );
  });
};

export const identityOf = (deps: TenancyDeps, headers: Headers) => identify(deps.identities ?? noIdentity, headers);

export const toNote = (n: NoteRecord): Note => ({
  id: n.id,
  title: n.title,
  body: n.body,
  environment: n.environment,
  createdBy: n.createdBy,
  createdAt: n.createdAt.toISOString(),
  updatedAt: n.updatedAt.toISOString(),
});

export const toAuditEntry = (a: AuditRecord): AuditEntry => ({
  id: a.id,
  actorId: a.actorId,
  actorKind: a.actorKind,
  action: a.action,
  targetType: a.targetType,
  targetId: a.targetId,
  at: a.at.toISOString(),
  environment: a.environment,
});

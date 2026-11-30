import { ORPCError } from "@orpc/server";
import { type AuditEntry, type DevIdentity, type Note, tenantHeaders } from "@wwa/contracts";
import {
  type AuditRecord,
  type EnvironmentName,
  type IdentityResolver,
  identify,
  type NoteRecord,
  resolveTenant,
  type TenancyError,
  type TenancyStore,
} from "@wwa/core";
import { Effect } from "effect";

export interface TenancyDeps {
  readonly store: TenancyStore;
  /** Fonte da identidade. Nesta spec só existe fora de produção (identidade de desenvolvimento); a spec 003 traz a sessão. */
  readonly identities: IdentityResolver | null;
  /** Lista para o seletor "Entrar como"; `null` em produção. */
  readonly devIdentities: (() => Promise<DevIdentity[]>) | null;
}

export interface RequestContext {
  readonly headers: Headers;
}

export type Log = (entry: Record<string, unknown>) => void;

/** Traduz os erros do core para os códigos padronizados do oRPC, sem detalhe técnico no corpo. */
export function toOrpcError(error: TenancyError, log?: Log): ORPCError<string, unknown> {
  switch (error._tag) {
    case "Unauthenticated":
      return new ORPCError("UNAUTHORIZED");
    case "NotFound":
      return new ORPCError("NOT_FOUND");
    case "Unavailable":
      log?.({ level: "error", msg: "armazenamento indisponível", cause: String(error.cause) });
      return new ORPCError("SERVICE_UNAVAILABLE");
  }
}

export async function runOrThrow<A>(effect: Effect.Effect<A, TenancyError>, log?: Log): Promise<A> {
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

/** Identidade e tenant do pedido: o único caminho para os procedimentos de workspace. */
export const tenantOf = (deps: TenancyDeps, headers: Headers) => {
  const environment = environmentFrom(headers);
  return Effect.gen(function* () {
    const identity = yield* identify(deps.identities ?? noIdentity, headers.get(tenantHeaders.devUser) ?? undefined);
    return yield* resolveTenant(deps.store, identity, headers.get(tenantHeaders.workspace) ?? undefined, environment);
  });
};

export const identityOf = (deps: TenancyDeps, headers: Headers) =>
  identify(deps.identities ?? noIdentity, headers.get(tenantHeaders.devUser) ?? undefined);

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

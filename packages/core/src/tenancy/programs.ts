import { Effect } from "effect";
import type { Permission } from "../authz/catalog.ts";
import { can } from "../authz/evaluate.ts";
import { authorize } from "../authz/programs.ts";
import { NotFound, TwoFactorRequired, Unauthenticated, Unavailable } from "./errors.ts";
import type {
  AuditRecord,
  EnvironmentName,
  Identity,
  IdentityResolver,
  NoteRecord,
  Reach,
  TenancyStore,
  TenantContext,
  TenantTx,
} from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string | undefined): value is string => value !== undefined && UUID.test(value);

const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new Unavailable({ cause }) });

/** Identidade do pedido; sem ela, `Unauthenticated`. */
export const identify = (resolver: IdentityResolver, headers: Headers) =>
  Effect.gen(function* () {
    const identity = yield* attempt(() => resolver.resolve(headers));
    if (identity === null) return yield* Effect.fail(new Unauthenticated());
    return identity;
  });

/** Organizações e workspaces ao alcance da pessoa. */
export const getReach = (store: TenancyStore, identity: Identity) =>
  Effect.gen(function* () {
    const reach: Reach | null = yield* attempt(() => store.reach(identity.userId));
    if (reach === null) return yield* Effect.fail(new Unauthenticated());
    return reach;
  });

/**
 * Decide se a pessoa alcança o workspace pedido (membresia e 2FA); a permissão de cada procedimento vem de `resolveAuthorizedTenant`.
 * Workspace inválido, de outra organização ou arquivado dá `NotFound`, igual a um inexistente.
 */
export const resolveTenant = (
  store: TenancyStore,
  identity: Identity,
  workspaceId: string | undefined,
  environment: EnvironmentName,
) =>
  Effect.gen(function* () {
    // Chave de API presa a um workspace e ambiente: pedir outro é como pedir um que não existe.
    const pinned = identity.apiKey;
    if (
      pinned !== undefined &&
      ((workspaceId !== undefined && workspaceId !== pinned.workspaceId) || environment !== pinned.environment)
    ) {
      return yield* Effect.fail(new NotFound());
    }
    const target = pinned?.workspaceId ?? workspaceId;
    if (!isUuid(target)) return yield* Effect.fail(new NotFound());
    const placement = yield* attempt(() => store.placement(identity.userId, target));
    if (placement === null) return yield* Effect.fail(new NotFound());
    if (placement.requireTwoFactor && !placement.twoFactorEnabled) return yield* Effect.fail(new TwoFactorRequired());
    const context: TenantContext = {
      userId: identity.userId,
      environment,
      partnerId: placement.partnerId,
      enterpriseId: placement.enterpriseId,
      organizationId: placement.organizationId,
      workspaceId: placement.workspaceId,
      ...(identity.origin === undefined ? {} : { origin: identity.origin }),
    };
    return context;
  });

/**
 * `resolveTenant` + `authz.can()`: o caminho dos procedimentos de workspace (spec 004, FR-005). Membro sem a permissão no workspace →
 * `Forbidden`.
 */
export const resolveAuthorizedTenant = (
  store: TenancyStore,
  identity: Identity,
  workspaceId: string | undefined,
  environment: EnvironmentName,
  permission: Permission,
) =>
  Effect.gen(function* () {
    const context = yield* resolveTenant(store, identity, workspaceId, environment);
    const scope = { organizationId: context.organizationId, workspaceId: context.workspaceId };
    const grants = yield* authorize(store, identity, permission, scope);
    const authorized: TenantContext = { ...context, seesAll: can(grants, "visibility.all", scope) };
    return authorized;
  });

const inTenant = <A>(store: TenancyStore, context: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  attempt(() => store.inTenant(context, work));

/** Marca usada para desfazer a transação quando o alvo não existe no tenant. */
const MISSING = Symbol("missing");

const orNotFound = <A>(effect: Effect.Effect<A | typeof MISSING, Unavailable>) =>
  Effect.flatMap(effect, (value) => (value === MISSING ? Effect.fail(new NotFound()) : Effect.succeed(value)));

export const listNotes = (store: TenancyStore, context: TenantContext, limit = 100) =>
  inTenant(store, context, (tx): Promise<NoteRecord[]> => tx.listNotes(limit));

export const createNote = (store: TenancyStore, context: TenantContext, input: { title: string; body: string }) =>
  inTenant(store, context, async (tx) => {
    const note = await tx.insertNote(input);
    await tx.appendAudit({ action: "note.created", targetType: "note", targetId: note.id });
    await tx.enqueueWebhookEvent({ type: "note.created", data: note });
    return note;
  });

export const updateNote = (
  store: TenancyStore,
  context: TenantContext,
  id: string,
  patch: { title?: string; body?: string },
) =>
  isUuid(id)
    ? orNotFound(
        inTenant(store, context, async (tx) => {
          const note = await tx.updateNote(id, patch);
          if (note === null) return MISSING;
          await tx.appendAudit({
            action: "note.updated",
            targetType: "note",
            targetId: id,
            data: { fields: Object.keys(patch).sort() },
          });
          await tx.enqueueWebhookEvent({ type: "note.updated", data: note });
          return note;
        }),
      )
    : Effect.fail(new NotFound());

export const removeNote = (store: TenancyStore, context: TenantContext, id: string) =>
  isUuid(id)
    ? orNotFound(
        inTenant(store, context, async (tx) => {
          if (!(await tx.deleteNote(id))) return MISSING;
          await tx.appendAudit({ action: "note.deleted", targetType: "note", targetId: id });
          await tx.enqueueWebhookEvent({ type: "note.deleted", data: { id } });
          return { id };
        }),
      )
    : Effect.fail(new NotFound());

export const listAudit = (store: TenancyStore, context: TenantContext, limit = 50) =>
  inTenant(store, context, (tx): Promise<AuditRecord[]> => tx.listAudit(limit));

/** Liga ou desliga o 2FA obrigatório da organização (permissão organization.security, specs 003 e 004). */
export const setRequireTwoFactor = (
  store: TenancyStore,
  identity: Identity,
  organizationId: string,
  required: boolean,
) =>
  Effect.gen(function* () {
    if (!isUuid(organizationId)) return yield* Effect.fail(new NotFound());
    yield* authorize(store, identity, "organization.security", { organizationId });
    const outcome = yield* attempt(() => store.setRequireTwoFactor(identity.userId, organizationId, required));
    if (outcome === null) return yield* Effect.fail(new NotFound());
    return { organizationId, requireTwoFactor: required };
  });

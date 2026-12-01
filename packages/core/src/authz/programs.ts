import { Effect } from "effect";
import { Forbidden, InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { Identity } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { isPermission, type Permission, type RoleRef, systemRoleOf } from "./catalog.ts";
import { can, effectivePermissions } from "./evaluate.ts";
import { AccessNameTaken, type AccessStore, type AccessTx, type AssignmentScope } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | undefined): v is string => v !== undefined && UUID.test(v);
const unavailable = (cause: unknown) => new Unavailable({ cause });

export interface AuthzScope {
  readonly organizationId: string;
  readonly workspaceId?: string | undefined;
}

/**
 * `authz.can()` com efeito: carrega as concessões (sem cache) e decide. Não membro → NotFound (indistinguível de inexistente); membro
 * sem a permissão → Forbidden (spec 004, FR-005).
 */
export const authorize = (access: AccessStore, identity: Identity, permission: Permission, scope: AuthzScope) =>
  Effect.gen(function* () {
    if (!isUuid(scope.organizationId)) return yield* Effect.fail(new NotFound());
    const grants = yield* Effect.tryPromise({
      try: () => access.grants(identity.userId, scope.organizationId),
      catch: unavailable,
    });
    if (!grants.isMember) return yield* Effect.fail(new NotFound());
    if (!can(grants, permission, scope)) return yield* Effect.fail(new Forbidden());
    // Chave de API: o escopo da chave limita o que a pessoa pode (interseção a cada pedido, spec 007).
    if (identity.apiKey !== undefined && !identity.apiKey.scopes.includes(permission)) {
      return yield* Effect.fail(new Forbidden());
    }
    return grants;
  });

/** Permissões efetivas no escopo, para a interface e a CLI esconderem o que a pessoa não pode (FR-006). */
export const myPermissions = (access: AccessStore, identity: Identity, scope: AuthzScope) =>
  Effect.gen(function* () {
    if (!isUuid(scope.organizationId)) return yield* Effect.fail(new NotFound());
    const grants = yield* Effect.tryPromise({
      try: () => access.grants(identity.userId, scope.organizationId),
      catch: unavailable,
    });
    if (!grants.isMember) return yield* Effect.fail(new NotFound());
    const scopes = identity.apiKey?.scopes;
    return [...effectivePermissions(grants, scope)].filter((p) => scopes === undefined || scopes.includes(p)).sort();
  });

const inOrg = <A>(
  access: AccessStore,
  identity: Identity,
  organizationId: string,
  work: (tx: AccessTx) => Promise<A>,
) =>
  Effect.gen(function* () {
    const result = yield* Effect.tryPromise({
      try: () => access.inOrganization(identity.userId, organizationId, work),
      catch: (cause): Conflict | Unavailable =>
        cause instanceof AccessNameTaken ? new Conflict() : unavailable(cause),
    });
    if (result === null) return yield* Effect.fail(new NotFound());
    return result;
  });

/** Gestão de acesso: tudo exige `access.manage` (FR-007) e vai para a auditoria da organização (FR-008). */
const managed = <A, E>(
  access: AccessStore,
  identity: Identity,
  organizationId: string,
  run: () => Effect.Effect<A, E>,
) => Effect.flatMap(authorize(access, identity, "access.manage", { organizationId }), run);

export const listAccess = (access: AccessStore, identity: Identity, organizationId: string) =>
  managed(access, identity, organizationId, () =>
    inOrg(access, identity, organizationId, async (tx) => ({
      roles: await tx.listRoles(),
      functions: await tx.listFunctions(),
      assignments: await tx.listAssignments(),
      members: await tx.listMembers(),
    })),
  );

export const listRoles = (access: AccessStore, identity: Identity, organizationId: string) =>
  managed(access, identity, organizationId, () => inOrg(access, identity, organizationId, (tx) => tx.listRoles()));

export const listFunctions = (access: AccessStore, identity: Identity, organizationId: string) =>
  managed(access, identity, organizationId, () => inOrg(access, identity, organizationId, (tx) => tx.listFunctions()));

export const listAssignments = (access: AccessStore, identity: Identity, organizationId: string) =>
  managed(access, identity, organizationId, () =>
    inOrg(access, identity, organizationId, (tx) => tx.listAssignments()),
  );

export const listMembers = (access: AccessStore, identity: Identity, organizationId: string) =>
  Effect.flatMap(authorize(access, identity, "members.read", { organizationId }), () =>
    inOrg(access, identity, organizationId, (tx) => tx.listMembers()),
  );

const validName = (name: string) => {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= 80 ? trimmed : null;
};

export const createRole = (
  access: AccessStore,
  identity: Identity,
  organizationId: string,
  input: { name: string; permissions: readonly string[] },
) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      const name = validName(input.name);
      const permissions = [...new Set(input.permissions)];
      if (name === null || permissions.length === 0 || !permissions.every(isPermission)) {
        return yield* Effect.fail(new InvalidInput({ field: name === null ? "name" : "permissions" }));
      }
      return yield* inOrg(access, identity, organizationId, async (tx) => {
        const role = await tx.createRole({ name, permissions: permissions as Permission[] });
        await tx.appendAudit({
          action: "access.role_created",
          targetType: "role",
          targetId: role.id,
          data: { permissions },
        });
        return role;
      });
    }),
  );

export const deleteRole = (access: AccessStore, identity: Identity, organizationId: string, id: string) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const outcome = yield* inOrg(access, identity, organizationId, async (tx) => {
        const r = await tx.deleteRole(id);
        if (r === "ok") await tx.appendAudit({ action: "access.role_deleted", targetType: "role", targetId: id });
        return r;
      });
      if (outcome === "not_found") return yield* Effect.fail(new NotFound());
      if (outcome === "in_use") return yield* Effect.fail(new Conflict());
      return { id };
    }),
  );

export const createFunction = (
  access: AccessStore,
  identity: Identity,
  organizationId: string,
  input: { name: string; roles: readonly string[] },
) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      const name = validName(input.name);
      const roles = [...new Set(input.roles)] as RoleRef[];
      const roleOk = (r: string) => systemRoleOf(r) !== null || isUuid(r);
      if (name === null || roles.length === 0 || !roles.every(roleOk) || roles.includes("system:owner")) {
        return yield* Effect.fail(new InvalidInput({ field: name === null ? "name" : "roles" }));
      }
      const created = yield* inOrg(access, identity, organizationId, async (tx) => {
        const fn = await tx.createFunction({ name, roles });
        if (fn !== null) {
          await tx.appendAudit({
            action: "access.function_created",
            targetType: "function",
            targetId: fn.id,
            data: { roles },
          });
        }
        return fn;
      });
      if (created === null) return yield* Effect.fail(new NotFound());
      return created;
    }),
  );

export const deleteFunction = (access: AccessStore, identity: Identity, organizationId: string, id: string) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const removed = yield* inOrg(access, identity, organizationId, async (tx) => {
        const ok = await tx.deleteFunction(id);
        if (ok) await tx.appendAudit({ action: "access.function_deleted", targetType: "function", targetId: id });
        return ok;
      });
      if (!removed) return yield* Effect.fail(new NotFound());
      return { id };
    }),
  );

export const assignFunction = (
  access: AccessStore,
  identity: Identity,
  organizationId: string,
  input: { userId: string; functionId: string; scope: AssignmentScope },
) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      const ws = input.scope.type === "workspace" ? input.scope.workspaceId : undefined;
      if (!isUuid(input.userId) || !isUuid(input.functionId) || (input.scope.type === "workspace" && !isUuid(ws))) {
        return yield* Effect.fail(new NotFound());
      }
      const outcome = yield* inOrg(access, identity, organizationId, async (tx) => {
        const a = await tx.assign(input);
        if (typeof a !== "string") {
          await tx.appendAudit({
            action: "access.function_assigned",
            targetType: "assignment",
            targetId: a.id,
            data: { userId: input.userId, functionId: input.functionId, scope: input.scope },
          });
        }
        return a;
      });
      if (typeof outcome === "string") return yield* Effect.fail(new NotFound());
      return outcome;
    }),
  );

export const unassignFunction = (access: AccessStore, identity: Identity, organizationId: string, id: string) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const removed = yield* inOrg(access, identity, organizationId, async (tx) => {
        const ok = await tx.unassign(id);
        if (ok) await tx.appendAudit({ action: "access.function_unassigned", targetType: "assignment", targetId: id });
        return ok;
      });
      if (!removed) return yield* Effect.fail(new NotFound());
      return { id };
    }),
  );

/** Desliga uma pessoa da organização (spec 129): exige `access.manage`; a dona e a própria pessoa não podem ser desligadas. */
export const offboardMember = (access: AccessStore, identity: Identity, organizationId: string, userId: string) =>
  managed(access, identity, organizationId, () =>
    Effect.gen(function* () {
      if (!isUuid(userId)) return yield* Effect.fail(new NotFound());
      const result = yield* inOrg(access, identity, organizationId, (tx) => tx.offboard(userId));
      if (result === "not_found") return yield* Effect.fail(new NotFound());
      if (result === "conflict") return yield* Effect.fail(new Conflict());
      return result;
    }),
  );

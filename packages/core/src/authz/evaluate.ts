import { DEFAULT_MEMBER_ROLE, type Permission, type RoleRef, SYSTEM_ROLES, systemRoleOf } from "./catalog.ts";

/** Uma atribuição de função já resolvida para os roles que ela agrupa. */
export interface GrantAssignment {
  readonly scope: { readonly type: "organization" } | { readonly type: "workspace"; readonly workspaceId: string };
  readonly roles: readonly RoleRef[];
}

/** Tudo que a pessoa tem numa organização, carregado a cada pedido (sem cache, SC-002). */
export interface Grants {
  readonly isMember: boolean;
  readonly isOwner: boolean;
  readonly assignments: readonly GrantAssignment[];
  /** Permissões de cada role customizado da organização. */
  readonly customRoles: Readonly<Record<string, readonly Permission[]>>;
}

/**
 * Permissões efetivas num escopo (spec 004, R2): dona → todas; atribuições que cobrem o escopo (organização cobre tudo, workspace só o
 * próprio); sem atribuição → role padrão de membro. Não membro → nenhuma.
 */
export function effectivePermissions(
  grants: Grants,
  scope: { workspaceId?: string | undefined },
): ReadonlySet<Permission> {
  if (!grants.isMember) return new Set();
  if (grants.isOwner) return new Set(SYSTEM_ROLES.owner);
  const result = new Set<Permission>();
  const add = (ref: RoleRef) => {
    const system = systemRoleOf(ref);
    for (const p of system !== null ? SYSTEM_ROLES[system] : (grants.customRoles[ref] ?? [])) result.add(p);
  };
  const applicable = grants.assignments.filter(
    (a) =>
      a.scope.type === "organization" || (scope.workspaceId !== undefined && a.scope.workspaceId === scope.workspaceId),
  );
  if (grants.assignments.length === 0) {
    for (const p of SYSTEM_ROLES[DEFAULT_MEMBER_ROLE]) result.add(p);
  }
  for (const assignment of applicable) for (const ref of assignment.roles) add(ref);
  return result;
}

/** `authz.can()` puro: a decisão única de autorização (constitution art. V). */
export const can = (grants: Grants, permission: Permission, scope: { workspaceId?: string | undefined } = {}) =>
  effectivePermissions(grants, scope).has(permission);

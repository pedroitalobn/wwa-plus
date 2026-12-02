import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Funções, roles e permissões (spec 004). O catálogo fechado mora no core; aqui as permissões são `recurso.ação` e o core recusa
 * (BAD_REQUEST) o que não existe. Gerir exige `access.manage`; listar membros, `members.read`. Não membro → NOT_FOUND; membro sem a
 * permissão → FORBIDDEN.
 */
const id = z.uuid();
const isoDate = z.iso.datetime({ offset: true });

export const permissionKey = z.string().regex(/^[a-z]+\.[a-z_]+$/);
/** Role de sistema (`system:operator`) ou customizado (UUID). */
export const roleRef = z.string().min(1).max(64);
const accessName = z.string().trim().min(1).max(80);
const orgInput = z.object({ organizationId: z.string() });

export const assignmentScope = z.discriminatedUnion("type", [
  z.object({ type: z.literal("organization") }),
  z.object({ type: z.literal("workspace"), workspaceId: z.string() }),
]);

export const customRole = z.object({ id, name: z.string(), permissions: z.array(z.string()) });
export const jobFunction = z.object({ id, name: z.string(), roles: z.array(z.string()) });
export const functionAssignment = z.object({
  id,
  userId: id,
  functionId: id,
  scope: assignmentScope,
  createdAt: isoDate,
});
export const member = z.object({ userId: id, name: z.string(), email: z.string(), isOwner: z.boolean() });

export const permissionCatalog = z.object({
  permissions: z.array(z.string()),
  systemRoles: z.array(z.object({ key: z.string(), ref: z.string(), permissions: z.array(z.string()) })),
  defaultMemberRole: z.string(),
});

export type AssignmentScope = z.infer<typeof assignmentScope>;
export type CustomRole = z.infer<typeof customRole>;
export type JobFunction = z.infer<typeof jobFunction>;
export type FunctionAssignment = z.infer<typeof functionAssignment>;
export type Member = z.infer<typeof member>;
export type PermissionCatalog = z.infer<typeof permissionCatalog>;

export const authzContract = {
  /** Permissões efetivas da pessoa na organização (e no workspace, se dado), para esconder o que ela não pode (FR-006). */
  me: oc
    .input(z.object({ organizationId: z.string(), workspaceId: z.string().optional() }))
    .output(z.object({ permissions: z.array(z.string()) })),
  catalog: oc.output(permissionCatalog),
};

export const rolesContract = {
  list: oc.input(orgInput).output(z.array(customRole)),
  create: oc
    .input(orgInput.extend({ name: accessName, permissions: z.array(permissionKey).min(1).max(64) }))
    .output(customRole),
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

export const functionsContract = {
  list: oc.input(orgInput).output(z.array(jobFunction)),
  create: oc.input(orgInput.extend({ name: accessName, roles: z.array(roleRef).min(1).max(32) })).output(jobFunction),
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

export const assignmentsContract = {
  list: oc.input(orgInput).output(z.array(functionAssignment)),
  create: oc
    .input(orgInput.extend({ userId: z.string(), functionId: z.string(), scope: assignmentScope }))
    .output(functionAssignment),
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

/** O que mudou ao desligar uma pessoa (spec 129). */
export const offboardResult = z.object({
  revokedConnections: z.number().int(),
  transferredAgents: z.number().int(),
  releasedConversations: z.number().int(),
  removedAssignments: z.number().int(),
});
export type OffboardResult = z.infer<typeof offboardResult>;

export const membersContract = {
  list: oc.input(orgInput).output(z.array(member)),
  /** Desliga a pessoa da organização (`access.manage`): conexões pessoais revogadas, atribuições removidas, agentes e conversas repassados. */
  offboard: oc.input(orgInput.extend({ userId: z.string() })).output(offboardResult),
};

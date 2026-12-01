import type { Permission, RoleRef } from "./catalog.ts";
import type { Grants } from "./evaluate.ts";

export type AssignmentScope =
  | { readonly type: "organization" }
  | { readonly type: "workspace"; readonly workspaceId: string };

export interface CustomRole {
  readonly id: string;
  readonly name: string;
  readonly permissions: readonly Permission[];
}

export interface JobFunction {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly RoleRef[];
}

export interface Assignment {
  readonly id: string;
  readonly userId: string;
  readonly functionId: string;
  readonly scope: AssignmentScope;
  readonly createdAt: Date;
}

export interface Member {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly isOwner: boolean;
}

/** Operações de acesso numa transação presa à organização (o banco aplica o RLS com a pessoa e a organização do contexto). */
export interface OffboardResult {
  readonly revokedConnections: number;
  readonly transferredAgents: number;
  readonly releasedConversations: number;
  readonly removedAssignments: number;
}

export interface AccessTx {
  listRoles(): Promise<CustomRole[]>;
  /** Lança `AccessNameTaken` se o nome já existe na organização. */
  createRole(input: { name: string; permissions: readonly Permission[] }): Promise<CustomRole>;
  deleteRole(id: string): Promise<"ok" | "in_use" | "not_found">;
  listFunctions(): Promise<JobFunction[]>;
  /** Roles customizados precisam existir na organização (senão `null`). Lança `AccessNameTaken`. */
  createFunction(input: { name: string; roles: readonly RoleRef[] }): Promise<JobFunction | null>;
  deleteFunction(id: string): Promise<boolean>;
  listAssignments(): Promise<Assignment[]>;
  assign(input: {
    userId: string;
    functionId: string;
    scope: AssignmentScope;
  }): Promise<Assignment | "not_member" | "not_found">;
  unassign(id: string): Promise<boolean>;
  listMembers(): Promise<Member[]>;
  /**
   * Desliga a pessoa da organização (spec 129): conexões pessoais revogadas, atribuições removidas, agentes passam para quem desliga,
   * conversas assumidas voltam ao agente. `conflict` para a dona ou a própria pessoa.
   */
  offboard(userId: string): Promise<OffboardResult | "not_found" | "conflict">;
  appendAudit(entry: {
    action: string;
    targetType: string;
    targetId: string;
    data?: Readonly<Record<string, unknown>>;
  }): Promise<void>;
}

/** Porta de acesso (spec 004), implementada junto do armazenamento de tenancy. */
export interface AccessStore {
  /** Concessões da pessoa na organização, lidas a cada pedido (sem cache, SC-002). */
  grants(userId: string, organizationId: string): Promise<Grants>;
  /** Roda `work` com o contexto da organização; `null` se a pessoa não é membro. */
  inOrganization<A>(userId: string, organizationId: string, work: (tx: AccessTx) => Promise<A>): Promise<A | null>;
}

export class AccessNameTaken extends Error {
  constructor() {
    super("nome já usado na organização");
  }
}

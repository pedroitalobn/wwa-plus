/** Diretório de membros, departamentos e times (spec 133, fase E1). */

export type VisibilityRule = "team" | "open";

export interface DirectoryMember {
  readonly id: string;
  readonly kind: "person" | "agent";
  readonly userId: string | null;
  readonly name: string;
  readonly email: string | null;
  /** Função (cargo) no organograma (spec 133). */
  readonly title: string | null;
  /** Pessoa que responde pelo agente; `null` em pessoas. */
  readonly responsibleUserId: string | null;
}

export interface Department {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly leadMemberId: string | null;
}

export interface Team {
  readonly id: string;
  readonly name: string;
  readonly departmentId: string;
}

export interface TeamMembership {
  readonly id: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly role: "member" | "lead";
}

export interface Directory {
  readonly visibilityRule: VisibilityRule;
  readonly members: readonly DirectoryMember[];
  readonly departments: readonly Department[];
  readonly teams: readonly Team[];
  readonly memberships: readonly TeamMembership[];
}

/** Operações numa transação presa à organização (o banco aplica o RLS com a pessoa e a organização do contexto). */
export interface DirectoryTx {
  read(): Promise<Directory>;
  /** Lança `AccessNameTaken` se o nome já existe sob o mesmo pai. `not_found` se o pai não é da organização. */
  createDepartment(input: { name: string; parentId: string | null }): Promise<Department | "not_found">;
  /** Troca o pai e/ou o líder. `cycle` se o novo pai está abaixo dele; `not_person` se o líder não é pessoa. */
  updateDepartment(input: {
    id: string;
    parentId?: string | null;
    leadMemberId?: string | null;
  }): Promise<Department | "not_found" | "cycle" | "not_person">;
  /** `in_use` se tem subdepartamentos ou times. */
  deleteDepartment(id: string): Promise<"ok" | "not_found" | "in_use">;
  /** Lança `AccessNameTaken` se o nome já existe no departamento. */
  createTeam(input: { name: string; departmentId: string }): Promise<Team | "not_found">;
  /** Apaga o time e as participações nele. */
  deleteTeam(id: string): Promise<boolean>;
  /** Põe o membro no time (ou muda o papel, se já está). `not_person` se for agente como líder. */
  addToTeam(input: {
    teamId: string;
    memberId: string;
    role: "member" | "lead";
  }): Promise<TeamMembership | "not_found" | "not_person">;
  removeFromTeam(id: string): Promise<boolean>;
  /** Função e responsável de um agente; muda só o que veio. `not_person` se o responsável não é uma pessoa da organização. */
  updateAgentMember(input: {
    memberId: string;
    title?: string | null;
    responsibleUserId?: string;
  }): Promise<"ok" | "not_found" | "not_person">;
  setVisibilityRule(rule: VisibilityRule): Promise<void>;
  appendAudit(entry: {
    action: string;
    targetType: string;
    targetId: string;
    data?: Readonly<Record<string, unknown>>;
  }): Promise<void>;
}

export interface DirectoryStore {
  /** Roda `work` com o contexto da organização; `null` se a pessoa não é membro. */
  inDirectory<A>(userId: string, organizationId: string, work: (tx: DirectoryTx) => Promise<A>): Promise<A | null>;
}

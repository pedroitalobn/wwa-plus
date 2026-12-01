/** Backoffice da plataforma (spec 008). */

export type StaffRole = "super_admin" | "support" | "finance";

export interface StaffOrganization {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly country: string;
  readonly enterpriseName: string;
  readonly planKey: string;
  readonly people: number;
  readonly workspaces: number;
}

export interface ImpersonationView {
  readonly organization: {
    readonly id: string;
    readonly name: string;
    readonly country: string;
    readonly enterprise: string;
  };
  readonly expiresAt: Date;
  readonly reason: string;
  readonly plan: string;
  readonly workspaces: readonly { readonly id: string; readonly name: string; readonly slug: string }[];
  readonly people: readonly { readonly name: string; readonly email: string; readonly role: string }[];
  readonly audit: readonly { readonly action: string; readonly at: Date }[];
}

export interface StaffAuditEntry {
  readonly id: string;
  readonly actorName: string;
  readonly action: string;
  readonly targetId: string | null;
  readonly reason: string | null;
  readonly at: Date;
}

/**
 * Porta do backoffice. No Postgres, cada operação é uma função do banco que confere o staff da pessoa (defesa em profundidade);
 * `forbidden` quando o papel não alcança a operação.
 */
export interface StaffStore {
  staffRole(userId: string): Promise<StaffRole | null>;
  staffOrganizations(userId: string, search: string): Promise<StaffOrganization[] | "forbidden">;
  staffImpersonate(
    userId: string,
    input: { organizationId: string; reason: string; minutes: number },
  ): Promise<{ id: string; expiresAt: Date } | "forbidden" | "not_found">;
  staffOrganizationView(userId: string, organizationId: string): Promise<ImpersonationView | "forbidden">;
  staffAudit(userId: string, limit: number): Promise<StaffAuditEntry[] | "forbidden">;
}

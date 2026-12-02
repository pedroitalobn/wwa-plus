import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Backoffice da plataforma (spec 008), servido em `/admin/rpc`. Só staff; quem decide é o banco. Impersonação é somente leitura, com
 * motivo e prazo de até 60 minutos, registrada no staff e na organização.
 */
const id = z.uuid();
const isoDate = z.iso.datetime({ offset: true });

export const staffRole = z.enum(["super_admin", "support", "finance"]);
export const staffOrganization = z.object({
  id,
  name: z.string(),
  slug: z.string(),
  country: z.string(),
  enterpriseName: z.string(),
  planKey: z.string(),
  people: z.number().int(),
  workspaces: z.number().int(),
});
export const impersonationView = z.object({
  organization: z.object({ id, name: z.string(), country: z.string(), enterprise: z.string() }),
  expiresAt: isoDate,
  reason: z.string(),
  plan: z.string(),
  workspaces: z.array(z.object({ id, name: z.string(), slug: z.string() })),
  people: z.array(z.object({ name: z.string(), email: z.string(), role: z.string() })),
  audit: z.array(z.object({ action: z.string(), at: isoDate })),
});
export const staffAuditEntry = z.object({
  id,
  actorName: z.string(),
  action: z.string(),
  targetId: id.nullable(),
  reason: z.string().nullable(),
  at: isoDate,
});

export type StaffRole = z.infer<typeof staffRole>;
export type StaffOrganization = z.infer<typeof staffOrganization>;
export type ImpersonationView = z.infer<typeof impersonationView>;
export type StaffAuditEntry = z.infer<typeof staffAuditEntry>;

export const adminContract = {
  me: oc.output(z.object({ userId: id, role: staffRole })),
  organizations: {
    list: oc.input(z.object({ search: z.string().max(80).default("") })).output(z.array(staffOrganization)),
  },
  impersonation: {
    start: oc
      .input(
        z.object({
          organizationId: z.string(),
          reason: z.string().trim().min(10).max(500),
          minutes: z.number().int().min(5).max(60).default(15),
        }),
      )
      .output(z.object({ id, expiresAt: isoDate })),
    view: oc.input(z.object({ organizationId: z.string() })).output(impersonationView),
  },
  audit: { list: oc.output(z.array(staffAuditEntry)) },
};

export type AdminContract = typeof adminContract;

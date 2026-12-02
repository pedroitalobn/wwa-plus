import { oc } from "@orpc/contract";
import { z } from "zod";
import { devEmailsContract } from "./auth.ts";
import { devPaymentsContract } from "./billing.ts";
import { visibilityRule } from "./directory.ts";

/** Cabeçalhos com que as superfícies dizem onde operam (spec 002, contracts/tenancy-api.md). */
export const tenantHeaders = {
  devUser: "x-wwa-dev-user",
  workspace: "x-wwa-workspace",
  environment: "x-wwa-environment",
} as const;

export const tenantEnvironment = z.enum(["live", "test"]);

const id = z.uuid();
const isoDate = z.iso.datetime({ offset: true });

export const reach = z.object({
  user: z.object({ id, name: z.string(), email: z.string(), twoFactorEnabled: z.boolean() }),
  organizations: z.array(
    z.object({
      id,
      name: z.string(),
      role: z.enum(["owner", "member"]),
      requireTwoFactor: z.boolean(),
      /** Acesso de leitura do suporte WWA em andamento (spec 008). */
      supportAccess: z.object({ until: isoDate, reason: z.string() }).nullable(),
      enterprise: z.object({ id, name: z.string() }),
      workspaces: z.array(z.object({ id, name: z.string(), slug: z.string() })),
    }),
  ),
});

export const note = z.object({
  id,
  title: z.string(),
  body: z.string(),
  environment: tenantEnvironment,
  createdBy: id,
  createdAt: isoDate,
  updatedAt: isoDate,
});

export const noteTitle = z.string().trim().min(1).max(200);
export const noteBody = z.string().max(10000);

export const auditEntry = z.object({
  id,
  actorId: id,
  actorKind: z.enum(["person", "agent"]),
  action: z.string(),
  targetType: z.string(),
  targetId: id,
  at: isoDate,
  environment: tenantEnvironment,
});

export const devIdentity = z.object({
  id,
  name: z.string(),
  email: z.string(),
  organizations: z.array(z.string()),
});

export type TenantEnvironment = z.infer<typeof tenantEnvironment>;
export type Reach = z.infer<typeof reach>;
export type Note = z.infer<typeof note>;
export type AuditEntry = z.infer<typeof auditEntry>;
export type DevIdentity = z.infer<typeof devIdentity>;

export const tenancyContract = {
  context: oc.output(reach),
};

/** Política da organização (specs 003 e 004): exige `organization.security`; `FORBIDDEN` sem ela, `NOT_FOUND` para quem não é membro. */
export const organizationsContract = {
  setRequireTwoFactor: oc
    .input(z.object({ organizationId: z.string(), required: z.boolean() }))
    .output(z.object({ organizationId: z.string(), requireTwoFactor: z.boolean() })),
  /** Régua de visibilidade da organização (spec 133): `team` (padrão) ou `open`; exige `access.manage`. */
  setVisibilityRule: oc
    .input(z.object({ organizationId: z.string(), rule: visibilityRule }))
    .output(z.object({ organizationId: z.string(), visibilityRule })),
};

export const notesContract = {
  list: oc.output(z.array(note)),
  create: oc.input(z.object({ title: noteTitle, body: noteBody.default("") })).output(note),
  update: oc
    .input(
      z
        .object({ id: z.string(), title: noteTitle.optional(), body: noteBody.optional() })
        .refine((v) => v.title !== undefined || v.body !== undefined, { message: "nada para alterar" }),
    )
    .output(note),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};

export const auditContract = {
  list: oc
    .input(z.object({ limit: z.number().int().min(1).max(100).default(50) }).default({ limit: 50 }))
    .output(z.array(auditEntry)),
};

/** Só fora de produção, até a spec 003 (contracts/dev-identity.md). */
export const devContract = {
  identities: oc.output(z.array(devIdentity)),
  /** Pessoa descartável para testes ponta a ponta (spec 129); só fora de produção. */
  addMember: oc
    .input(
      z.object({
        organizationId: z.string(),
        name: z.string().trim().min(1).max(120),
        email: z.email().max(254),
      }),
    )
    .output(z.object({ id: z.uuid() })),
  emails: devEmailsContract,
  payCheckout: devPaymentsContract,
};

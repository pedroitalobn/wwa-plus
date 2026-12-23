import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Diretório de membros, departamentos e times (spec 133, fase E1). Ver exige `members.read`; gerir, `teams.manage`; mudar a régua
 * de visibilidade da organização, `access.manage`. Não membro → NOT_FOUND; membro sem a permissão → FORBIDDEN.
 */
const id = z.uuid();
const name = z.string().trim().min(1).max(80);
const orgInput = z.object({ organizationId: z.string() });

export const visibilityRule = z.enum(["team", "open"]);
export const teamRole = z.enum(["member", "lead"]);

export const directoryMember = z.object({
  id,
  kind: z.enum(["person", "agent"]),
  userId: id.nullable(),
  name: z.string(),
  email: z.string().nullable(),
  /** Função (cargo) no organograma. */
  title: z.string().nullable(),
  /** Pessoa que responde pelo agente; `null` em pessoas. */
  responsibleUserId: id.nullable(),
});
export const department = z.object({ id, name: z.string(), parentId: id.nullable(), leadMemberId: id.nullable() });
export const team = z.object({ id, name: z.string(), departmentId: id });
export const teamMembership = z.object({ id, teamId: id, memberId: id, role: teamRole });
export const directory = z.object({
  visibilityRule,
  members: z.array(directoryMember),
  departments: z.array(department),
  teams: z.array(team),
  memberships: z.array(teamMembership),
});

export type VisibilityRule = z.infer<typeof visibilityRule>;
export type DirectoryMember = z.infer<typeof directoryMember>;
export type Department = z.infer<typeof department>;
export type Team = z.infer<typeof team>;
export type TeamMembership = z.infer<typeof teamMembership>;
export type Directory = z.infer<typeof directory>;

export const directoryContract = {
  get: oc.input(orgInput).output(directory),
};

export const departmentsContract = {
  create: oc.input(orgInput.extend({ name, parentId: z.string().nullable().default(null) })).output(department),
  /** Muda o pai e/ou o líder (`null` tira). Pai abaixo dele (ciclo) ou líder que não é pessoa → BAD_REQUEST. */
  update: oc
    .input(
      orgInput
        .extend({
          id: z.string(),
          parentId: z.string().nullable().optional(),
          leadMemberId: z.string().nullable().optional(),
        })
        .refine((v) => v.parentId !== undefined || v.leadMemberId !== undefined, { message: "nada para alterar" }),
    )
    .output(department),
  /** Com subdepartamentos ou times → CONFLICT. */
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

export const teamsContract = {
  create: oc.input(orgInput.extend({ name, departmentId: z.string() })).output(team),
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

export const membershipsContract = {
  /** Põe no time ou muda o papel de quem já está. Agente como líder → BAD_REQUEST. */
  add: oc
    .input(orgInput.extend({ teamId: z.string(), memberId: z.string(), role: teamRole.default("member") }))
    .output(teamMembership),
  remove: oc.input(orgInput.extend({ id: z.string() })).output(z.object({ id: z.string() })),
};

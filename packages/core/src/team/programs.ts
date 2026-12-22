import { TEXTS } from "../builder/texts.ts";
import type { BuilderLocale } from "../builder/types.ts";
import type { DirectoryTx } from "../directory/types.ts";
import type { AgentArea } from "../harness/types.ts";
import { SHARED_DEPARTMENTS, TEAM_AREAS } from "./areas.ts";

/** Agentes que servem a empresa toda, e não uma área (doc 26). */
export const TRANSVERSAL_AREAS: readonly AgentArea[] = ["assistente", "tarefas", "comunicacoes"];

/** Instruções de um agente do time base: missão, o que faz e as regras, na língua de quem ativou. */
export function areaInstructions(area: AgentArea, locale: BuilderLocale): string {
  const d = TEAM_AREAS[locale][area];
  const t = TEXTS[locale];
  const list = (items: readonly string[]) => items.map((x) => `- ${x}`).join("\n");
  return [
    `${t.role(d.name)} ${d.mission}`,
    `## ${t.how}\n${list(d.does)}`,
    `## ${t.limits}\n${list([...d.rules, ...t.rules])}`,
  ].join("\n\n");
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Põe agentes no organograma (specs 103 e 133): departamento e time da área (criados se faltarem), função e responsável. Quem já está num
 * time fica onde está. O responsável é o líder do departamento, se houver um; senão, quem já respondia pelo agente.
 */
export async function placeInTeam(
  tx: DirectoryTx,
  agents: readonly { readonly memberId: string | null; readonly area: AgentArea }[],
  locale: BuilderLocale,
): Promise<number> {
  const dir = await tx.read();
  const departments = [...dir.departments];
  const teams = [...dir.teams];
  let placed = 0;
  for (const agent of agents) {
    const memberId = agent.memberId;
    if (memberId === null || dir.memberships.some((m) => m.memberId === memberId)) continue;
    const d = TEAM_AREAS[locale][agent.area];
    const { board, shared } = SHARED_DEPARTMENTS[locale];
    const common = agent.area === "chefe" ? board : TRANSVERSAL_AREAS.includes(agent.area) ? shared : null;
    const departmentName = common ?? d.name;
    let department = departments.find((x) => same(x.name, departmentName));
    if (department === undefined) {
      const created = await tx.createDepartment({ name: departmentName, parentId: null });
      if (created === "not_found") continue;
      department = created;
      departments.push(created);
      await tx.appendAudit({ action: "directory.department_created", targetType: "department", targetId: created.id });
    }
    const departmentId = department.id;
    // Quem já tem times no departamento recebe o agente no que tem o nome da área, ou no único que existe.
    const inside = teams.filter((x) => x.departmentId === departmentId);
    const only = common === null && inside.length === 1 ? inside[0] : undefined;
    let team = inside.find((x) => same(x.name, d.name)) ?? only;
    if (team === undefined) {
      const created = await tx.createTeam({ name: d.name, departmentId });
      if (created === "not_found") continue;
      team = created;
      teams.push(created);
      await tx.appendAudit({ action: "directory.team_created", targetType: "team", targetId: created.id });
    }
    await tx.addToTeam({ teamId: team.id, memberId, role: "member" });
    const lead = dir.members.find((m) => m.id === department.leadMemberId)?.userId ?? null;
    await tx.updateAgentMember({ memberId, title: d.title, ...(lead === null ? {} : { responsibleUserId: lead }) });
    await tx.appendAudit({
      action: "directory.team_member_added",
      targetType: "member",
      targetId: memberId,
      data: { teamId: team.id, title: d.title },
    });
    placed += 1;
  }
  return placed;
}

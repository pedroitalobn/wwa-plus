import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { agentState, areaOrDefault } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { Agent, Directory, DirectoryMember } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { AgentAvatar } from "./agent-avatar.tsx";
import { api } from "./api.ts";
import { BASE_TEAM } from "./base-team.ts";
import { Failure } from "./gate.tsx";
import { usePermissions } from "./permissions.ts";
import { useAgents, useRuns } from "./queries.ts";
import { card, field, input, label, primary, secondary } from "./styles.ts";

/** Diretório da organização: quem chama já sabe qual é. */
export function useDirectory(organizationId: string | undefined) {
  return useQuery({
    queryKey: ["directory", organizationId],
    queryFn: () => api.directory.get({ organizationId: organizationId ?? "" }),
    enabled: organizationId !== undefined,
    retry: false,
  });
}

/** Os agentes do workspace por departamento, cada um com a função e a pessoa que responde por ele (specs 102 e 133). */
export function OrgChart({ directory }: { directory: Directory }) {
  const { t } = usePreferences();
  const { can } = usePermissions();
  const agents = useAgents().data?.agents ?? [];
  const canManage = can("agents.manage");
  const placed = agents.flatMap((agent) => {
    const member = directory.members.find((m) => m.kind === "agent" && m.id === agent.memberId);
    if (member === undefined) return [];
    const teamIds = directory.memberships.filter((m) => m.memberId === member.id).map((m) => m.teamId);
    const departmentId = directory.teams.find((x) => teamIds.includes(x.id))?.departmentId ?? null;
    return [{ agent, member, departmentId }];
  });
  const board = placed.find((p) => p.agent.area === "chefe")?.departmentId;
  const departments = directory.departments
    .filter((d) => placed.some((p) => p.departmentId === d.id))
    // A diretoria, onde fica o Chefe, abre o organograma.
    .sort((a, b) => Number(b.id === board) - Number(a.id === board));
  const groups = [
    ...departments.map((d) => ({ id: d.id, name: d.name })),
    ...(placed.some((p) => p.departmentId === null) ? [{ id: null, name: t("time.semTime") }] : []),
  ];

  return (
    <div className="flex flex-col gap-4" data-testid="organograma">
      {canManage && !agents.some((a) => a.area === "chefe") && <AssembleTeam />}
      <h2 className="m-0 text-xl font-medium">{t("time.organograma")}</h2>
      {placed.length === 0 && <p className="m-0 text-[var(--text2)]">{t("time.vazio")}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <section key={g.id ?? "fora"} data-testid="organograma-departamento" className={card}>
            <h3 className={`m-0 ${label} text-[var(--text2)]`}>{g.name}</h3>
            <ul className="m-0 flex list-none flex-col gap-4 p-0">
              {placed
                .filter((p) => p.departmentId === g.id)
                .map((p) => (
                  <Seat
                    key={p.agent.id}
                    agent={p.agent}
                    member={p.member}
                    people={directory.members.filter((m) => m.kind === "person")}
                    canManage={canManage}
                  />
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Seat({
  agent,
  member,
  people,
  canManage,
}: {
  agent: Agent;
  member: DirectoryMember;
  people: DirectoryMember[];
  canManage: boolean;
}) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const runs = useRuns().data ?? [];
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [responsible, setResponsible] = useState("");
  const { state, expression } = agentState(runs.filter((r) => r.agentId === agent.id));
  const save = useMutation({
    mutationFn: () =>
      api.agents.setProfile({
        agentId: agent.id,
        title: title.trim() || null,
        ...(responsible === "" ? {} : { responsibleUserId: responsible }),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["directory"] });
      setEditing(false);
    },
  });
  const open = () => {
    setTitle(member.title ?? "");
    setResponsible(member.responsibleUserId ?? "");
    setEditing(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <li data-testid="organograma-agente" data-area={agent.area} className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <AgentAvatar
          area={areaOrDefault(agent.area)}
          expression={expression}
          label={t("agentes.avatar", { nome: agent.name, estado: t(`estado.${state}` as MessageKey) })}
          size={56}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <Link to="/agents/$id" params={{ id: agent.id }} className="font-medium text-[var(--text1)] no-underline">
            {agent.name}
          </Link>
          <span data-testid="organograma-funcao" className="text-sm text-[var(--text2)]">
            {member.title ?? t("time.semFuncao")}
          </span>
          <span data-testid="organograma-responsavel" className="text-sm text-[var(--text3)]">
            {t("time.responsavel", { nome: people.find((p) => p.userId === member.responsibleUserId)?.name ?? "" })}
          </span>
        </div>
        {canManage && !editing && (
          <button
            type="button"
            data-testid="organograma-editar"
            aria-label={`${t("time.editar")}: ${agent.name}`}
            className={secondary}
            onClick={open}
          >
            {t("time.editarBotao")}
          </button>
        )}
      </div>
      {editing && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className={field}>
            {t("time.funcao")}
            <input
              data-testid="organograma-campo-funcao"
              className={input}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className={field}>
            {t("time.responsavelRotulo")}
            <select
              data-testid="organograma-campo-responsavel"
              className={input}
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
            >
              {people.map((p) => (
                <option key={p.id} value={p.userId ?? ""}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" data-testid="organograma-salvar" className={secondary} disabled={save.isPending}>
              {t("time.salvar")}
            </button>
            <button type="button" className={secondary} onClick={() => setEditing(false)}>
              {t("time.cancelar")}
            </button>
          </div>
          <Failure error={save.error} />
        </form>
      )}
    </li>
  );
}

/** Quem já tinha organização monta o time base de uma vez; agentes que já existem ficam como estão. */
function AssembleTeam() {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const assemble = useMutation({
    mutationFn: () => api.onboarding.activate({ areas: [...BASE_TEAM], locale }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["agents"] });
      await client.invalidateQueries({ queryKey: ["directory"] });
    },
  });
  return (
    <div className={`${card} sm:flex-row sm:items-center sm:justify-between`}>
      <p className="m-0 max-w-[52ch] text-[var(--text2)]">{t("time.montarDica")}</p>
      <button
        type="button"
        data-testid="time-montar"
        className={primary}
        disabled={assemble.isPending}
        onClick={() => assemble.mutate()}
      >
        {t(assemble.isPending ? "time.montando" : "time.montar")}
      </button>
      <Failure error={assemble.error} />
    </div>
  );
}

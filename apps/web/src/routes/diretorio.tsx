import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MessageKey } from "@wwa/i18n";
import type { Department, Directory, VisibilityRule } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { errorKey } from "../errors.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

const directoryError = (error: unknown): MessageKey =>
  typeof error === "object" && error !== null && "code" in error && error.code === "CONFLICT"
    ? "diretorio.erro.conflito"
    : errorKey(error);

/**
 * Departamentos e times (spec 133): árvore, líderes e quem está em cada time; a régua de visibilidade da organização só para quem gere
 * acessos. Exige `teams.manage` e `members.read` (quem chega aqui já tem os dois).
 */
export function DirectorySection({
  organizationId,
  canChangeRule,
}: {
  organizationId: string;
  canChangeRule: boolean;
}) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const directory = useQuery({
    queryKey: ["directory", organizationId],
    queryFn: () => api.directory.get({ organizationId }),
    retry: false,
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["directory"] });
    await client.invalidateQueries({ queryKey: ["notes"] });
  };
  const run = useMutation({ mutationFn: (work: () => Promise<unknown>) => work(), onSuccess: refresh });
  const input0 = { organizationId };

  if (directory.error) {
    return (
      <p role="alert" className={`m-0 ${card} text-[var(--error)]`}>
        {t(errorKey(directory.error))}
      </p>
    );
  }
  const d = directory.data;
  if (d === undefined) return null;

  const people = d.members.filter((m) => m.kind === "person");
  const nameOf = (memberId: string | null) => d.members.find((m) => m.id === memberId)?.name ?? "";
  const children = (parentId: string | null) => d.departments.filter((x) => x.parentId === parentId);

  const renderDepartment = (dept: Department, depth: number): React.ReactNode => (
    <li key={dept.id} className="flex flex-col gap-2" style={{ marginLeft: `${depth * 1.25}rem` }}>
      <div data-testid="diretorio-dept" className={row}>
        <span className="font-medium">{dept.name}</span>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-[var(--text2)]">
            {t("diretorio.dept.lider")}
            <select
              data-testid="dept-lider"
              className={`${input} h-8 w-auto py-0`}
              value={dept.leadMemberId ?? ""}
              onChange={(e) =>
                run.mutate(() =>
                  api.departments.update({ ...input0, id: dept.id, leadMemberId: e.target.value || null }),
                )
              }
            >
              <option value="">{t("diretorio.semLider")}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={secondary}
            onClick={() => run.mutate(() => api.departments.remove({ ...input0, id: dept.id }))}
          >
            {t("acessos.remover")}
          </button>
        </div>
      </div>
      {d.teams
        .filter((team) => team.departmentId === dept.id)
        .map((team) => {
          const inTeam = d.memberships.filter((m) => m.teamId === team.id);
          return (
            <div
              key={team.id}
              data-testid="diretorio-time"
              className={`${row} items-start border border-[var(--border)] bg-transparent`}
              style={{ marginLeft: "1.25rem" }}
            >
              <div className="flex flex-col gap-1">
                <span className="font-medium">{team.name}</span>
                {inTeam.length === 0 && (
                  <span className="text-sm text-[var(--text3)]">{t("diretorio.time.vazio")}</span>
                )}
                {inTeam.map((m) => (
                  <span key={m.id} data-testid="diretorio-participacao" className="flex items-center gap-2 text-sm">
                    {nameOf(m.memberId)} · {t(`diretorio.papel.${m.role}`)}
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => run.mutate(() => api.memberships.remove({ ...input0, id: m.id }))}
                    >
                      {t("acessos.remover")}
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="button"
                className={secondary}
                onClick={() => run.mutate(() => api.teams.remove({ ...input0, id: team.id }))}
              >
                {t("acessos.remover")}
              </button>
            </div>
          );
        })}
      {children(dept.id).length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {children(dept.id).map((c) => renderDepartment(c, 1))}
        </ul>
      )}
    </li>
  );

  return (
    <div className={card} data-testid="diretorio">
      <h2 className="m-0 text-xl font-medium">{t("diretorio.titulo")}</h2>
      {canChangeRule && <RuleSwitch organizationId={organizationId} rule={d.visibilityRule} refresh={refresh} />}
      {d.departments.length === 0 && <p className="m-0 text-[var(--text2)]">{t("diretorio.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">{children(null).map((x) => renderDepartment(x, 0))}</ul>
      <CreateForms directory={d} organizationId={organizationId} run={(work) => run.mutate(work)} />
      {run.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(directoryError(run.error))}
        </p>
      )}
    </div>
  );
}

function RuleSwitch(props: { organizationId: string; rule: VisibilityRule; refresh: () => Promise<void> }) {
  const { t } = usePreferences();
  const change = useMutation({
    mutationFn: (rule: VisibilityRule) =>
      api.organizations.setVisibilityRule({ organizationId: props.organizationId, rule }),
    onSuccess: props.refresh,
  });
  return (
    <label className={label}>
      {t("diretorio.regua.titulo")}
      <select
        data-testid="regua"
        className={input}
        value={props.rule}
        onChange={(e) => change.mutate(e.target.value === "open" ? "open" : "team")}
      >
        <option value="team">{t("diretorio.regua.team")}</option>
        <option value="open">{t("diretorio.regua.open")}</option>
      </select>
    </label>
  );
}

function CreateForms(props: {
  directory: Directory;
  organizationId: string;
  run: (work: () => Promise<unknown>) => void;
}) {
  const { t } = usePreferences();
  const d = props.directory;
  const input0 = { organizationId: props.organizationId };
  const [deptName, setDeptName] = useState("");
  const [parentId, setParentId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [teamDept, setTeamDept] = useState("");
  const [person, setPerson] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState<"member" | "lead">("member");
  const submit = (event: FormEvent, ok: boolean, work: () => Promise<unknown>, reset: () => void) => {
    event.preventDefault();
    if (!ok) return;
    props.run(work);
    reset();
  };
  const deptLabel = (id: string) => {
    const path: string[] = [];
    const seen = new Set<string>(); // o banco recusa ciclos; isto só garante que a tela nunca trava
    for (let at = d.departments.find((x) => x.id === id); at !== undefined && !seen.has(at.id); ) {
      seen.add(at.id);
      path.unshift(at.name);
      const parent = at.parentId;
      at = parent === null ? undefined : d.departments.find((x) => x.id === parent);
    }
    return path.join(" › ");
  };

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) =>
          submit(
            e,
            deptName.trim() !== "",
            () => api.departments.create({ ...input0, name: deptName, parentId: parentId || null }),
            () => setDeptName(""),
          )
        }
      >
        <label className={label}>
          {t("diretorio.dept.nome")}
          <input
            data-testid="dept-nome"
            className={input}
            maxLength={80}
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
          />
        </label>
        <label className={label}>
          {t("diretorio.dept.pai")}
          <select
            data-testid="dept-pai"
            className={input}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">{t("diretorio.dept.raiz")}</option>
            {d.departments.map((x) => (
              <option key={x.id} value={x.id}>
                {deptLabel(x.id)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" data-testid="dept-criar" className={primary} disabled={deptName.trim() === ""}>
          {t("diretorio.dept.criar")}
        </button>
      </form>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) =>
          submit(
            e,
            teamName.trim() !== "" && teamDept !== "",
            () => api.teams.create({ ...input0, name: teamName, departmentId: teamDept }),
            () => setTeamName(""),
          )
        }
      >
        <label className={label}>
          {t("diretorio.time.nome")}
          <input
            data-testid="time-nome"
            className={input}
            maxLength={80}
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
          />
        </label>
        <label className={label}>
          {t("diretorio.time.dept")}
          <select
            data-testid="time-dept"
            className={input}
            value={teamDept}
            onChange={(e) => setTeamDept(e.target.value)}
          >
            <option value="" />
            {d.departments.map((x) => (
              <option key={x.id} value={x.id}>
                {deptLabel(x.id)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          data-testid="time-criar"
          className={primary}
          disabled={teamName.trim() === "" || teamDept === ""}
        >
          {t("diretorio.time.criar")}
        </button>
      </form>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) =>
          submit(
            e,
            person !== "" && team !== "",
            () => api.memberships.add({ ...input0, teamId: team, memberId: person, role }),
            () => setPerson(""),
          )
        }
      >
        <label className={label}>
          {t("diretorio.colocar.pessoa")}
          <select
            data-testid="colocar-pessoa"
            className={input}
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          >
            <option value="" />
            {d.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t("diretorio.colocar.time")}
          <select data-testid="colocar-time" className={input} value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="" />
            {d.teams.map((x) => (
              <option key={x.id} value={x.id}>
                {deptLabel(x.departmentId)} › {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t("diretorio.colocar.papel")}
          <select
            data-testid="colocar-papel"
            className={input}
            value={role}
            onChange={(e) => setRole(e.target.value === "lead" ? "lead" : "member")}
          >
            <option value="member">{t("diretorio.papel.member")}</option>
            <option value="lead">{t("diretorio.papel.lead")}</option>
          </select>
        </label>
        <button type="submit" data-testid="colocar-botao" className={primary} disabled={person === "" || team === ""}>
          {t("diretorio.colocar.botao")}
        </button>
      </form>
    </div>
  );
}

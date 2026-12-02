import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, formatNumber, type MessageKey } from "@wwa/i18n";
import type { DoneForMeItem } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const row = "flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3";
const chip = "rounded-full bg-[var(--surface1)] px-2 py-0.5 text-xs";

const usd = (micros: number, locale: Parameters<typeof formatNumber>[1]) =>
  formatNumber(micros / 1_000_000, locale, { style: "currency", currency: "USD", maximumFractionDigits: 4 });

/** Moldura comum das visões (spec 134): identidade, workspace e `agents.run`. */
function Frame({
  titleKey,
  subtitleKey,
  testId,
  children,
}: {
  titleKey: MessageKey;
  subtitleKey: MessageKey;
  testId: string;
  children: React.ReactNode;
}) {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = children;
  return (
    <section className="flex flex-col gap-6" data-testid={testId}>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t(titleKey)} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t(subtitleKey)}</p>
      </div>
      {body}
    </section>
  );
}

function Plain({ text }: { text: string }) {
  return (
    <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
      {text}
    </p>
  );
}

/** Feito para mim (spec 134): tudo o que agentes fizeram a pedido da pessoa, com a evidência, o recibo e o custo. */
export function DoneForMePage() {
  return (
    <Frame titleKey="paraMim.titulo" subtitleKey="paraMim.subtitulo" testId="para-mim">
      <DoneForMe />
    </Frame>
  );
}

function DoneForMe() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const view = useQuery({
    queryKey: ["doneForMe", selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => api.views.doneForMe(),
    retry: false,
    refetchInterval: 2000,
  });
  if (view.error) return <Plain text={t(errorKey(view.error))} />;
  const groups = ["waiting", "in_progress", "done", "other"] as const;
  return (
    <>
      {view.data && (
        <p data-testid="para-mim-totais" className="m-0 text-sm text-[var(--text2)]">
          {t("paraMim.totais", {
            entregues: view.data.totals.done,
            andamento: view.data.totals.inProgress,
            esperando: view.data.totals.waiting,
            custo: usd(view.data.totals.spentMicros, locale),
          })}
        </p>
      )}
      {view.data?.items.length === 0 && <Plain text={t("paraMim.vazio")} />}
      {groups.map((group) => {
        const items = view.data?.items.filter((i) => i.group === group) ?? [];
        if (items.length === 0) return null;
        return (
          <div key={group} className={card} data-testid={`para-mim-${group}`}>
            <h2 className="m-0 text-xl font-medium">{t(`paraMim.grupo.${group}` as MessageKey)}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {items.map((item) => (
                <Item key={item.run.id} item={item} />
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

function Item({ item }: { item: DoneForMeItem }) {
  const { t, locale } = usePreferences();
  const run = item.run;
  return (
    <li data-testid="para-mim-item" className={row}>
      <span className="flex flex-wrap items-center gap-2">
        <strong>{item.agentName}</strong>
        <span className={chip}>{t(`agentes.status.${run.status}` as MessageKey)}</span>
        {run.closing !== null && (
          <span data-testid="para-mim-fechamento" className={chip}>
            {t(`agentes.fechamento.${run.closing}` as MessageKey)}
          </span>
        )}
        {item.hasReceipt && <span className={chip}>{t("paraMim.recibo")}</span>}
        {run.parentRunId !== null && <span className={chip}>{t("paraMim.delegada")}</span>}
      </span>
      <span className="text-sm text-[var(--text2)]">{run.input}</span>
      {run.output !== null && <span className="text-sm">{run.output}</span>}
      {run.evidence !== null && (
        <span data-testid="para-mim-evidencia" className="text-xs text-[var(--text3)]">
          {t("agentes.evidencia", { ferramenta: run.evidence.tool })}: {run.evidence.output}
        </span>
      )}
      <span className="text-xs text-[var(--text3)]">
        {formatDate(run.createdAt, locale)} · {usd(run.spentMicros, locale)}
      </span>
    </li>
  );
}

/** Meus agentes (spec 134): os agentes pelos quais a pessoa responde, com entregas, falhas, escaladas e custo. */
export function MyAgentsPage() {
  return (
    <Frame titleKey="meusAgentes.titulo" subtitleKey="meusAgentes.subtitulo" testId="meus-agentes">
      <MyAgents />
    </Frame>
  );
}

function MyAgents() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const view = useQuery({
    queryKey: ["myAgents", selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => api.views.myAgents(),
    retry: false,
  });
  if (view.error) return <Plain text={t(errorKey(view.error))} />;
  if (view.data?.length === 0) return <Plain text={t("meusAgentes.vazio")} />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {view.data?.map((s) => (
        <div key={s.agentId} data-testid="meus-agentes-item" className={card}>
          <h2 className="m-0 text-xl font-medium">{s.name}</h2>
          <span data-testid="meus-agentes-numeros" className="text-sm text-[var(--text2)]">
            {t("meusAgentes.numeros", {
              entregues: s.delivered,
              andamento: s.active,
              falhas: s.failed,
              escaladas: s.escalated,
            })}
          </span>
          <span className="text-xs text-[var(--text3)]">
            {s.lastStatus === null
              ? t("meusAgentes.semTarefas")
              : t("meusAgentes.ultima", { estado: t(`agentes.status.${s.lastStatus}` as MessageKey) })}{" "}
            · {usd(s.spentMicros, locale)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Página do time (spec 134): pessoas e agentes lado a lado, o que cada um está fazendo e "pedir a um agente do time". */
export function TeamPage() {
  return (
    <Frame titleKey="paginaTime.titulo" subtitleKey="paginaTime.subtitulo" testId="pagina-time">
      <Team />
    </Frame>
  );
}

function Team() {
  const { t } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const organizationId = useReach().data?.organizations.find((o) =>
    o.workspaces.some((w) => w.id === selection.workspaceId),
  )?.id;
  const directory = useQuery({
    queryKey: ["directory", organizationId],
    queryFn: () => api.directory.get({ organizationId: organizationId ?? "" }),
    enabled: organizationId !== undefined,
    retry: false,
  });
  const activity = useQuery({
    queryKey: ["activity", selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => api.views.activity(),
    retry: false,
    refetchInterval: 1500,
  });
  const [teamId, setTeamId] = useState("");
  const [askAgent, setAskAgent] = useState("");
  const [task, setTask] = useState("");
  const ask = useMutation({
    mutationFn: () => api.runs.start({ agentId: askAgent, input: task }),
    onSuccess: async () => {
      setTask("");
      await client.invalidateQueries({ queryKey: ["activity"] });
    },
  });
  const d = directory.data;
  const team = d?.teams.find((x) => x.id === teamId) ?? d?.teams[0];
  const inTeam = d?.memberships.filter((m) => m.teamId === team?.id) ?? [];
  const memberOf = (id: string) => d?.members.find((m) => m.id === id);
  const actOf = (id: string) => activity.data?.find((a) => a.memberId === id);
  const people = inTeam.filter((m) => memberOf(m.memberId)?.kind === "person");
  const agents = inTeam.filter((m) => memberOf(m.memberId)?.kind === "agent");
  const agentChoices = agents.map((m) => ({
    name: memberOf(m.memberId)?.name ?? "",
    id: actOf(m.memberId)?.agentId ?? null,
  }));
  const chosenAgent = askAgent !== "" ? askAgent : (agentChoices.find((a) => a.id !== null)?.id ?? "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (chosenAgent !== "" && task.trim() !== "") {
      setAskAgent(chosenAgent);
      ask.mutate();
    }
  };
  const failure = directory.error ?? activity.error ?? ask.error;

  return (
    <>
      {failure && <Plain text={t(errorKey(failure))} />}
      {d?.teams.length === 0 && <Plain text={t("paginaTime.semTimes")} />}
      {(d?.teams.length ?? 0) > 0 && (
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("paginaTime.time")}
          <select
            data-testid="time-escolha"
            className={`${input} w-auto`}
            value={team?.id ?? ""}
            onChange={(e) => setTeamId(e.target.value)}
          >
            {d?.teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {team !== undefined && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className={card} data-testid="time-pessoas">
            <h2 className="m-0 text-xl font-medium">{t("paginaTime.pessoas")}</h2>
            {people.map((m) => {
              const a = actOf(m.memberId);
              return (
                <div key={m.id} data-testid="time-pessoa" className={row}>
                  <strong>{memberOf(m.memberId)?.name}</strong>
                  <span className="text-xs text-[var(--text2)]">
                    {t("paginaTime.pessoaNumeros", {
                      andamento: a?.inProgress ?? 0,
                      esperando: a?.waiting ?? 0,
                      hoje: a?.deliveredToday ?? 0,
                    })}
                  </span>
                  {a?.current != null && (
                    <span className="text-sm">{t("paginaTime.pediu", { pedido: a.current })}</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className={card} data-testid="time-agentes">
            <h2 className="m-0 text-xl font-medium">{t("paginaTime.agentes")}</h2>
            {agents.map((m) => {
              const a = actOf(m.memberId);
              return (
                <div key={m.id} data-testid="time-agente" className={row}>
                  <strong>{memberOf(m.memberId)?.name}</strong>
                  <span data-testid="time-agente-numeros" className="text-xs text-[var(--text2)]">
                    {t("paginaTime.agenteNumeros", { andamento: a?.inProgress ?? 0, hoje: a?.deliveredToday ?? 0 })}
                  </span>
                  <span data-testid="time-agente-agora" className="text-sm">
                    {a?.current != null ? t("paginaTime.fazendo", { tarefa: a.current }) : t("paginaTime.livre")}
                  </span>
                </div>
              );
            })}
            {agentChoices.some((a) => a.id !== null) && (
              <form onSubmit={submit} className="flex flex-col gap-2">
                <h3 className="m-0 text-base font-medium">{t("paginaTime.pedir")}</h3>
                <select
                  data-testid="time-pedir-agente"
                  className={input}
                  value={chosenAgent}
                  onChange={(e) => setAskAgent(e.target.value)}
                >
                  {agentChoices
                    .filter((a) => a.id !== null)
                    .map((a) => (
                      <option key={a.id} value={a.id ?? ""}>
                        {a.name}
                      </option>
                    ))}
                </select>
                <textarea
                  data-testid="time-pedir-tarefa"
                  className={`${input} min-h-16`}
                  value={task}
                  maxLength={20000}
                  onChange={(e) => setTask(e.target.value)}
                />
                <button
                  type="submit"
                  data-testid="time-pedir"
                  className={primary}
                  disabled={ask.isPending || task.trim() === ""}
                >
                  {t("paginaTime.pedirBotao")}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

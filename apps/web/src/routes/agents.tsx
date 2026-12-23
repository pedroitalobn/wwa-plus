import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AREAS, type Area, agentState, areaOrDefault, areaSwatch, type RunStatusLike } from "@wwa/agents-render";
import { formatDate, formatNumber, type Locale, type MessageKey } from "@wwa/i18n";
import type { Agent, AgentRun } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useRef, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { StopEveryone } from "../emergency.tsx";
import { errorKey } from "../errors.ts";
import { ModelSelect } from "../model-choice.tsx";
import { usePermissions } from "../permissions.ts";
import { ReviewOpinions } from "../review.tsx";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** Tela "Agentes" (spec 010): agentes do workspace e ambiente, tarefas na fila e o diário de cada execução. */
export function AgentsPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Agents canManage={can("agents.manage")} />;

  return (
    <section className="flex flex-col gap-6" data-testid="agentes">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("agentes.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("agentes.subtitulo")}</p>
      </div>
      {can("agents.manage") && (
        <Link to="/new-agent" data-testid="agentes-novo" className={`${primary} no-underline inline-flex items-center`}>
          {t("agentes.novo")}
        </Link>
      )}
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

function Agents({ canManage }: { canManage: boolean }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const runs = useQuery({
    queryKey: ["runs", ...scope],
    queryFn: () => api.runs.list(),
    retry: false,
    refetchInterval: 1000,
  });
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [model, setModel] = useState("team/default");
  // Vazio = o padrão do workspace (spec 147).
  const [area, setArea] = useState<Area | "">("");
  const [agentId, setAgentId] = useState("");
  const [task, setTask] = useState("");
  const [budget, setBudget] = useState("");
  const [criterionTool, setCriterionTool] = useState("check");
  const [criterionText, setCriterionText] = useState("");
  const create = useMutation({
    mutationFn: () => api.agents.create({ name, instructions, model, area: area === "" ? null : area }),
    onSuccess: async (a) => {
      setName("");
      setInstructions("");
      setAgentId(a.id);
      await client.invalidateQueries({ queryKey: ["agents"] });
    },
  });
  const chosen = agentId !== "" ? agentId : (agents.data?.agents[0]?.id ?? "");
  const start = useMutation({
    mutationFn: (sent: { task: string; budget: string; criterion: string }) =>
      api.runs.start({
        agentId: chosen,
        input: sent.task,
        budgetUsd: sent.budget.trim() === "" ? null : Number(sent.budget),
        doneWhen: sent.criterion.trim() === "" ? null : { tool: criterionTool, contains: sent.criterion.trim() },
      }),
    onSuccess: async (_, sent) => {
      // Só limpa o que foi enviado: a próxima tarefa pode já estar sendo escrita.
      setTask((now) => (now === sent.task ? "" : now));
      setBudget((now) => (now === sent.budget ? "" : now));
      setCriterionText((now) => (now === sent.criterion ? "" : now));
      await client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
  const failure = create.error ?? start.error ?? agents.error ?? runs.error;
  const submitAgent = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "") create.mutate();
  };
  const submitRun = (event: FormEvent) => {
    event.preventDefault();
    if (chosen !== "" && task.trim() !== "") start.mutate({ task, budget, criterion: criterionText });
  };
  const agentName = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  const me = useReach().data?.user.id;
  // Cadeia de quem pediu (spec 152): só aparece na delegação, quando há mais de um elo.
  const chainOf = (r: AgentRun) =>
    r.parentRunId === null
      ? null
      : r.requesterChain
          .map((l) =>
            l.kind === "agent" ? agentName(l.id) : l.id === me ? t("agentes.cadeia.voce") : t("agentes.cadeia.pessoa"),
          )
          .join(" → ");

  return (
    <>
      <StopEveryone agents={agents.data?.agents ?? []} canManage={canManage} />
      <TeamNow agents={agents.data?.agents ?? []} runs={runs.data ?? []} />

      {canManage ? (
        <details className={card} data-testid="agente-avancado">
          <summary data-testid="agente-avancado-abrir" className="cursor-pointer text-xl font-medium">
            {t("agentes.avancado")}
          </summary>
          <form onSubmit={submitAgent} className="mt-4 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.nome")}
              <input
                data-testid="agente-nome"
                className={input}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.area")}
              <select
                data-testid="agente-area"
                className={input}
                value={area}
                onChange={(e) => setArea(e.target.value === "" ? "" : areaOrDefault(e.target.value))}
              >
                <option value="">{t("agentes.areaPadrao")}</option>
                {AREAS.map((a) => (
                  <option key={a} value={a}>
                    {t(`area.${a}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.instrucoes")}
              <textarea
                className={`${input} min-h-20`}
                maxLength={20000}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.modelo")}
              <ModelSelect testId="agente-modelo" value={model} onChange={setModel} />
            </div>
            <button
              type="submit"
              data-testid="agente-criar"
              className={primary}
              disabled={create.isPending || name.trim() === ""}
            >
              {t("agentes.criar")}
            </button>
          </form>
        </details>
      ) : (
        <Plain text={t("agentes.semPermissaoCriar")} />
      )}

      <form onSubmit={submitRun} className={card}>
        {agents.data?.agents.length === 0 ? (
          <p className="m-0 text-[var(--text2)]">{t("agentes.vazio")}</p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("nav.agentes")}
              <select
                data-testid="agente-escolha"
                className={input}
                value={chosen}
                onChange={(e) => setAgentId(e.target.value)}
              >
                {agents.data?.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.tarefa")}
              <textarea
                data-testid="agente-tarefa"
                className={`${input} min-h-20`}
                maxLength={20000}
                value={task}
                onChange={(e) => setTask(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("agentes.teto")}
              <input
                data-testid="agente-teto"
                className={input}
                type="number"
                min="0.000001"
                max="1000"
                step="any"
                inputMode="decimal"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </label>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-1 text-sm text-[var(--text2)]">{t("agentes.concluidoQuando")}</legend>
              <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text2)]">
                <span>{t("agentes.criterioFerramenta")}</span>
                <select
                  data-testid="criterio-ferramenta"
                  className={`${input} w-auto`}
                  value={criterionTool}
                  onChange={(e) => setCriterionTool(e.target.value)}
                >
                  {agents.data?.tools.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name}
                    </option>
                  ))}
                </select>
                <span>{t("agentes.criterioContem")}</span>
                <input
                  data-testid="criterio-texto"
                  className={`${input} w-40`}
                  maxLength={200}
                  value={criterionText}
                  onChange={(e) => setCriterionText(e.target.value)}
                />
              </div>
              {criterionText.trim() === "" && (
                <span className="text-xs text-[var(--text3)]">{t("agentes.semCriterio")}</span>
              )}
            </fieldset>
            <button
              type="submit"
              data-testid="agente-executar"
              className={primary}
              disabled={start.isPending || chosen === "" || task.trim() === ""}
            >
              {t("agentes.executar")}
            </button>
          </>
        )}
      </form>

      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}

      <Approvals canManage={canManage} />

      <div className={card}>
        <h2 className="m-0 text-xl font-medium">{t("agentes.execucoes")}</h2>
        {runs.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("agentes.semExecucoes")}</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {runs.data?.map((r) => (
            <Run key={r.id} run={r} agentName={agentName(r.agentId)} chain={chainOf(r)} />
          ))}
        </ul>
      </div>
    </>
  );
}

const TEAM_LIMIT = 12;

/** Faixa "Seu time agora" (spec 119): cada agente com a forma da área e a expressão do estado real, sempre com o estado em texto. */
function TeamNow({ agents, runs }: { agents: Agent[]; runs: AgentRun[] }) {
  const { t } = usePreferences();
  // Aprovação concedida = Combinado por alguns segundos: a execução saiu de "aguardando aprovação" para a fila ou o trabalho.
  const seen = useRef(new Map<string, RunStatusLike>());
  const agreed = useRef(new Map<string, number>());
  const now = Date.now();
  for (const r of runs) {
    const before = seen.current.get(r.id);
    if (before === "awaiting_approval" && (r.status === "running" || r.status === "queued")) {
      agreed.current.set(r.id, now + 4000);
    }
    seen.current.set(r.id, r.status);
  }
  const previous = (id: string): RunStatusLike | null =>
    (agreed.current.get(id) ?? 0) > now ? "awaiting_approval" : null;
  // Os mais recentes primeiro (ordem da API); acima de 12, o resto fica atrás de "Ver todos".
  const [all, setAll] = useState(false);
  const shown = all ? agents : agents.slice(0, TEAM_LIMIT);

  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("agentes.time.titulo")}</h2>
      {agents.length === 0 && <p className="m-0 text-[var(--text2)]">{t("agentes.time.vazio")}</p>}
      <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
        {shown.map((a) => {
          const area = areaOrDefault(a.area);
          const { state, expression } = agentState(
            runs.filter((r) => r.agentId === a.id),
            previous,
          );
          const label = a.pausedAt === null ? t(`estado.${state}` as MessageKey) : t("parada.parado");
          return (
            <li
              key={a.id}
              data-testid="time-agente"
              data-agent={a.id}
              className="flex w-36 flex-col items-center gap-1 rounded-[20px] bg-[var(--surface2)] px-3 pt-2 pb-3 text-center"
            >
              <AgentAvatar
                area={area}
                expression={expression}
                label={t("agentes.avatar", { nome: a.name, estado: label })}
                still={shown.length > TEAM_LIMIT}
              />
              <Link
                to="/agents/$id"
                params={{ id: a.id }}
                className="w-full truncate font-medium text-[var(--text1)] no-underline"
              >
                {a.name}
              </Link>
              <span data-testid="time-agente-estado" data-state={state} className="text-sm text-[var(--text2)]">
                {label}
              </span>
              <span className="flex items-center gap-1 text-xs text-[var(--text3)]">
                <span
                  aria-hidden="true"
                  className="inline-block size-2 rotate-45"
                  style={{ background: areaSwatch(area) }}
                />
                {t(`area.${area}` as MessageKey)}
              </span>
            </li>
          );
        })}
      </ul>
      {agents.length > TEAM_LIMIT && (
        <button type="button" data-testid="time-todos" className={secondary} onClick={() => setAll(!all)}>
          {all ? t("agentes.time.menos") : t("agentes.time.todos", { n: String(agents.length) })}
        </button>
      )}
    </div>
  );
}

function Run({ run, agentName, chain }: { run: AgentRun; agentName: string; chain: string | null }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const active = run.status === "queued" || run.status === "running";
  const detail = useQuery({
    queryKey: ["run", run.id, run.status],
    queryFn: () => api.runs.get({ id: run.id }),
    enabled: open,
    retry: false,
    refetchInterval: active ? 1000 : false,
  });
  const cancel = useMutation({
    mutationFn: () => api.runs.cancel({ id: run.id }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["runs"] }),
  });

  return (
    <li data-testid="execucao" data-status={run.status} className={row}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-medium">
            {agentName} · <span data-testid="execucao-status">{t(`agentes.status.${run.status}` as MessageKey)}</span>
            {run.closing !== null && (
              <span
                data-testid="execucao-fechamento"
                className="ml-2 rounded-full bg-[var(--surface1)] px-2 py-0.5 text-xs tracking-wide"
              >
                {t(`agentes.fechamento.${run.closing}` as MessageKey)}
              </span>
            )}
          </span>
          <span className="text-xs text-[var(--text3)]">
            {formatDate(run.createdAt, locale)}
            {run.claims > 1 ? ` · ${t("agentes.retomadas", { n: run.claims - 1 })}` : ""}
            {" · "}
            <span data-testid="execucao-gasto">
              {run.budgetMicros === null
                ? t("agentes.gasto", { gasto: usd(run.spentMicros, locale) })
                : t("agentes.gastoDeTeto", {
                    gasto: usd(run.spentMicros, locale),
                    teto: usd(run.budgetMicros, locale),
                  })}
            </span>
          </span>
        </div>
        <span className="flex gap-2">
          <button type="button" className={secondary} onClick={() => setOpen(!open)}>
            {t("agentes.diario")}
          </button>
          {active && (
            <button type="button" className={secondary} disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              {t("agentes.cancelar")}
            </button>
          )}
        </span>
      </div>
      <p className="m-0 whitespace-pre-wrap text-sm text-[var(--text2)]">{run.input}</p>
      {chain !== null && (
        <p data-testid="execucao-cadeia" className="m-0 text-xs text-[var(--text3)]">
          {t("agentes.cadeia", { cadeia: chain })}
        </p>
      )}
      {run.doneWhen !== null && (
        <p className="m-0 text-xs text-[var(--text3)]">
          {t("agentes.criterio", { ferramenta: run.doneWhen.tool, texto: run.doneWhen.contains })}
        </p>
      )}
      {run.evidence !== null && (
        <div
          data-testid="execucao-evidencia"
          className="flex flex-col gap-1 rounded-[14px] bg-[var(--surface1)] px-3 py-2"
        >
          <span className="text-xs text-[var(--text3)]">
            {t("agentes.evidencia", { ferramenta: run.evidence.tool })}
          </span>
          <code className="break-all text-sm">{run.evidence.output}</code>
        </div>
      )}
      {run.output !== null && (
        <p data-testid="execucao-saida" className="m-0 whitespace-pre-wrap">
          {run.output}
        </p>
      )}
      {run.review !== null && <ReviewOpinions review={run.review} />}
      {run.error !== null && <p className="m-0 text-[var(--error)]">{run.error}</p>}
      {run.escalation !== null && (
        <div
          data-testid="execucao-escalada"
          className="flex flex-col gap-2 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]"
        >
          {run.escalation.reason === "budget" ? (
            <span>
              {t("agentes.escalada.budget", {
                gasto: usd(run.escalation.spentMicros, locale),
                teto: usd(run.escalation.budgetMicros, locale),
              })}
            </span>
          ) : run.escalation.reason === "verification_failed" ? (
            <>
              <span>{t("agentes.escalada.verification_failed", { n: run.escalation.attempts })}</span>
              <span className="text-xs">
                {t("agentes.escalada.esperado")}: {run.escalation.expected}
              </span>
              <span className="text-xs">
                {t("agentes.escalada.visto")}: {run.escalation.seen}
              </span>
            </>
          ) : run.escalation.reason === "conduct" ? (
            <span>{t("agentes.escalada.conduct", { n: run.escalation.attempts, regra: run.escalation.rule })}</span>
          ) : (
            <>
              <span>
                {t("agentes.escalada.repeated_result", {
                  n: run.escalation.attempts,
                  ferramenta: run.escalation.tool,
                })}
              </span>
              <span className="text-xs">{t("agentes.escalada.resultado")}</span>
              <code className="break-all text-sm text-[var(--text1)]">{run.escalation.result}</code>
            </>
          )}
        </div>
      )}
      {open && (
        <ol data-testid="execucao-diario" className="m-0 flex flex-col gap-1 pl-5 text-xs text-[var(--text3)]">
          {detail.data?.events.map((e) => (
            <li key={e.seq} data-testid={`diario-${e.kind}`}>
              {t(`agentes.evento.${e.kind}` as MessageKey)} · {formatDate(e.at, locale)}
              {e.verified === null
                ? ""
                : ` · ${t(e.verified ? "agentes.recibo.conferido" : "agentes.recibo.naoConferido")}`}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** Micro-dólares (spec 043) em dólares, formatados no idioma da pessoa. */
function usd(micros: number, locale: Locale) {
  return formatNumber(micros / 1_000_000, locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: micros < 10_000 ? 6 : 4,
  });
}

/** Pedidos de aprovação de ações sem desfazer (spec 111): quem tem `agents.manage` aprova ou recusa; os demais só veem. */
export function Approvals({ canManage }: { canManage: boolean }) {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const approvals = useQuery({
    queryKey: ["approvals", ...scope],
    queryFn: () => api.approvals.list(),
    retry: false,
    refetchInterval: 1000,
  });
  const decide = useMutation({
    mutationFn: (input: { id: string; decision: "approved" | "refused" }) => api.approvals.decide(input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["approvals"] });
      await client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
  if ((approvals.data?.length ?? 0) === 0) return null;
  return (
    <div className={card} data-testid="aprovacoes">
      <h2 className="m-0 text-xl font-medium">{t("agentes.aprovacoes")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("agentes.aprovacoesExplica")}</p>
      {decide.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(decide.error))}
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {approvals.data?.map((a) => (
          <li key={a.id} data-testid="aprovacao" className={row}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-medium">
                <code>{a.tool}</code> · {formatDate(a.requestedAt, locale)}
              </span>
              {canManage ? (
                <span className="flex gap-2">
                  <button
                    type="button"
                    data-testid="aprovar"
                    className={secondary}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: a.id, decision: "approved" })}
                  >
                    {t("agentes.aprovar")}
                  </button>
                  <button
                    type="button"
                    data-testid="recusar"
                    className={secondary}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: a.id, decision: "refused" })}
                  >
                    {t("agentes.recusar")}
                  </button>
                </span>
              ) : (
                <span className="text-xs text-[var(--text3)]">{t("agentes.aprovacaoSemPermissao")}</span>
              )}
            </div>
            <code className="break-all text-sm text-[var(--text2)]">{JSON.stringify(a.arguments)}</code>
            {a.review !== null && <ReviewOpinions review={a.review} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { agentState, areaOrDefault } from "@wwa/agents-render";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { Agent, AgentRun, AgentRunEvent, Exchange, RunApproval, SendOutcome } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { useEffect, useRef, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { Composer } from "../composer.tsx";
import { Failure, Gate } from "../gate.tsx";
import { Markdown } from "../markdown.tsx";
import { dollars, ModelSelect } from "../model-choice.tsx";
import { usePermissions } from "../permissions.ts";
import { modelName, useAgents, useModels, useScope } from "../queries.ts";
import { ReviewOpinions } from "../review.tsx";
import { human, input, label, secondary } from "../styles.ts";

/** O que dizer depois de enviar (spec 152): começou, direcionada ou na fila, com o motivo quando não deu para direcionar. */
const noticeKey = (o: SendOutcome): MessageKey =>
  o.outcome === "held"
    ? "conversas.aviso.held"
    : o.outcome === "started"
      ? "conversas.aviso.started"
      : o.outcome === "steered"
        ? "conversas.aviso.steered"
        : o.reason === "awaiting_approval"
          ? "conversas.aviso.awaiting_approval"
          : o.reason === "not_running"
            ? "conversas.aviso.not_running"
            : "conversas.aviso.queued";

const ACTIVE: readonly string[] = ["queued", "running", "awaiting_approval"];

/** Conversa em tela cheia (spec 118): os turnos com os passos do agente, a aprovação ali mesmo, a fila e o campo de mensagem à vista. */
export function ConversationPage({ id }: { id: string }) {
  return (
    <Gate permission="agents.run">
      <Conversation key={id} id={id} />
    </Gate>
  );
}

function Conversation({ id }: { id: string }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const scope = useScope();
  const { can } = usePermissions();
  const canManage = can("agents.manage");
  const agents = useAgents();
  const models = useModels();
  const view = useQuery({
    queryKey: ["conversation", id, ...scope],
    queryFn: () => api.conversations.get({ id }),
    retry: false,
    refetchInterval: 1000,
  });
  const approvals = useQuery({
    queryKey: ["approvals", ...scope],
    queryFn: () => api.approvals.list(),
    retry: false,
    refetchInterval: 1000,
  });
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"queue" | "steer" | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["conversation", id] });
  const conversation = view.data?.conversation;
  const send = useMutation({
    mutationFn: () =>
      api.conversations.send({ conversationId: id, body, mode: mode ?? conversation?.delivery ?? null }),
    onSuccess: async (o) => {
      setBody("");
      setNotice(noticeKey(o));
      await refresh();
    },
  });
  const cancel = useMutation({ mutationFn: (runId: string) => api.runs.cancel({ id: runId }), onSuccess: refresh });
  const setModel = useMutation({
    mutationFn: (input: { agentId: string; model: string }) => api.agents.setModel(input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["agents"] });
      await client.invalidateQueries({ queryKey: ["models"] });
    },
  });

  const runs = view.data?.runs ?? [];
  const exchanges = view.data?.exchanges ?? [];
  const agent = agents.data?.agents.find((a) => a.id === conversation?.agentId);
  const current = runs.findLast((r) => ACTIVE.includes(r.status));
  const items = [
    ...runs.map((run) => ({ at: run.createdAt, key: run.id, run, exchange: null })),
    ...exchanges.map((exchange) => ({ at: exchange.createdAt, key: exchange.id, run: null, exchange })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  // Acompanha o fim da conversa, a não ser que a pessoa tenha subido para ler.
  const end = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const page = document.documentElement;
      near.current = page.scrollHeight - page.scrollTop - page.clientHeight < 160;
    };
    globalThis.addEventListener("scroll", onScroll, { passive: true });
    return () => globalThis.removeEventListener("scroll", onScroll);
  }, []);
  const last = runs.at(-1);
  const mark = `${items.length}:${last?.status}:${last?.output?.length ?? 0}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `mark` muda quando chega algo novo
  useEffect(() => {
    if (near.current) end.current?.scrollIntoView({ block: "end" });
  }, [mark]);

  if (view.error !== null && view.data === undefined)
    return (
      <div className="p-8">
        <Failure error={view.error} />
      </div>
    );

  return (
    <div className="flex flex-1 flex-col" data-testid="conversa">
      <Header
        title={conversation?.title ?? ""}
        agent={agent}
        runs={runs}
        canManage={canManage}
        teams={models.data?.agents.find((a) => a.id === agent?.id)?.teams ?? []}
        onModel={(model) => agent !== undefined && setModel.mutate({ agentId: agent.id, model })}
        busy={setModel.isPending}
      />

      <ol className="mx-auto flex w-full max-w-[52rem] flex-1 list-none flex-col gap-8 px-4 py-8 sm:px-8">
        {items.map((item) =>
          item.run !== null ? (
            <Turn
              key={item.key}
              run={item.run}
              agent={agent}
              latest={item.run.id === last?.id}
              approvals={(approvals.data ?? []).filter((a) => a.runId === item.run?.id)}
              canManage={canManage}
            />
          ) : (
            <Reply key={item.key} exchange={item.exchange} />
          ),
        )}
      </ol>
      <div ref={end} />

      <div className="sticky bottom-0 z-10 bg-[var(--background)] px-4 pt-2 pb-4 sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
          <Queue id={id} queue={view.data?.queue ?? []} onNotice={setNotice} />
          {conversation != null && conversation.handledBy !== null && (
            <p className="m-0 rounded-[20px] bg-[var(--surface2)] px-4 py-3 text-sm text-[var(--text2)]">
              {t("conversa.comPessoa")}{" "}
              <Link to="/inbox" className="text-[var(--accent)]">
                {t("conversa.abrirInbox")}
              </Link>
            </p>
          )}
          <Composer
            value={body}
            onChange={setBody}
            onSend={() => {
              near.current = true;
              send.mutate();
            }}
            busy={send.isPending}
            label={t("inicio.mensagem")}
            placeholder={t("inicio.escreva", { nome: agent?.name ?? "" })}
            testId="conversa-mensagem"
            sendTestId="conversa-enviar"
          >
            {current !== undefined && (
              <>
                <select
                  data-testid="conversa-modo"
                  aria-label={t("conversas.comOcupado")}
                  className="h-9 rounded-full border border-[var(--border-visible)] bg-[var(--surface1)] px-3 text-sm text-[var(--text1)]"
                  value={mode ?? conversation?.delivery ?? "queue"}
                  onChange={(e) => setMode(e.target.value === "steer" ? "steer" : "queue")}
                >
                  <option value="queue">{t("conversas.modo.queue")}</option>
                  <option value="steer">{t("conversas.modo.steer")}</option>
                </select>
                <button
                  type="button"
                  data-testid="conversa-parar"
                  className={secondary}
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate(current.id)}
                >
                  {t("conversa.parar")}
                </button>
              </>
            )}
          </Composer>
          {notice !== null && (
            <p role="status" data-testid="conversa-aviso" className="m-0 px-3 text-xs text-[var(--text3)]">
              {t(notice)}
            </p>
          )}
          <Failure error={send.error ?? cancel.error ?? setModel.error} />
        </div>
      </div>
    </div>
  );
}

function Header({
  title,
  agent,
  runs,
  canManage,
  teams,
  onModel,
  busy,
}: {
  title: string;
  agent: Agent | undefined;
  runs: AgentRun[];
  canManage: boolean;
  teams: Parameters<typeof ModelSelect>[0]["teams"];
  onModel: (model: string) => void;
  busy: boolean;
}) {
  const { t } = usePreferences();
  const { state, expression } = agentState(runs);
  const text = t(`estado.${state}` as MessageKey);
  return (
    <header className="sticky top-14 z-10 border-b border-[var(--border)] bg-[var(--background)] px-4 py-2 sm:px-8 lg:top-0">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {agent !== undefined && (
            <AgentAvatar
              area={areaOrDefault(agent.area)}
              expression={expression}
              label={t("agentes.avatar", { nome: agent.name, estado: text })}
              size={48}
            />
          )}
          <div className="min-w-0">
            <h1 className="m-0 truncate text-base font-medium">{title}</h1>
            {agent !== undefined && (
              <p className="m-0 truncate text-sm text-[var(--text2)]">
                <Link to="/agents/$id" params={{ id: agent.id }} className="text-[var(--text2)]">
                  {agent.name}
                </Link>{" "}
                · <span data-testid="conversa-estado">{text}</span>
              </p>
            )}
          </div>
        </div>
        {agent !== undefined && canManage && (
          <span className="flex max-w-[40%] shrink-0 justify-end">
            <ModelSelect
              compact
              testId="conversa-modelo"
              value={agent.model}
              teams={teams ?? []}
              disabled={busy}
              onChange={onModel}
            />
          </span>
        )}
      </div>
    </header>
  );
}

const bubble = "m-0 max-w-[85%] self-end whitespace-pre-wrap break-words rounded-[20px] bg-[var(--surface2)] px-4 py-3";

/** Mensagem trocada com uma pessoa enquanto ela esteve no lugar do agente (spec 015). */
function Reply({ exchange }: { exchange: Exchange }) {
  const { t } = usePreferences();
  if (exchange.kind === "inbound")
    return (
      <li className="flex flex-col">
        <p className={bubble}>{exchange.body}</p>
      </li>
    );
  return (
    <li className="flex flex-col gap-1">
      <span className={`${label} text-[var(--human)]`}>{t("conversa.pessoa")}</span>
      <p className="m-0 whitespace-pre-wrap">{exchange.body}</p>
    </li>
  );
}

function Turn({
  run,
  agent,
  latest,
  approvals,
  canManage,
}: {
  run: AgentRun;
  agent: Agent | undefined;
  latest: boolean;
  approvals: RunApproval[];
  canManage: boolean;
}) {
  const { t, locale } = usePreferences();
  const running = run.status === "queued" || run.status === "running";
  return (
    <li data-testid="turno" data-status={run.status} className="flex flex-col gap-4">
      <p className={bubble}>{run.input}</p>
      <div className="flex flex-col gap-3">
        <Steps run={run} latest={latest} />
        {approvals.map((a) => (
          <Approval key={a.id} approval={a} agent={agent} canManage={canManage} />
        ))}
        {run.output !== null ? (
          <div data-testid="turno-resposta" className="flex flex-col gap-3 break-words">
            <Markdown text={run.output} />
            {run.review !== null && run.closing !== null && (
              <p data-testid="turno-fechamento" className={`m-0 ${label} text-[var(--text2)]`}>
                {t(`agentes.fechamento.${run.closing}` as MessageKey)}
              </p>
            )}
            {run.review !== null && <ReviewOpinions review={run.review} />}
          </div>
        ) : (
          <p className="m-0 flex items-center gap-3 text-[var(--text2)]">
            {running && (
              <span aria-hidden="true" className="wwa-dots flex gap-1.5 text-[var(--accent)]">
                <span />
                <span />
                <span />
              </span>
            )}
            <span data-testid="turno-resposta">{t(`agentes.status.${run.status}` as MessageKey)}</span>
          </p>
        )}
        {run.error !== null && <p className="m-0 text-sm text-[var(--error)]">{run.error}</p>}
        {run.escalation !== null && (
          <p className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--warning)]">
            {run.escalation.reason === "budget"
              ? t("agentes.escalada.budget", {
                  gasto: dollars(run.escalation.spentMicros / 1e6, locale),
                  teto: dollars(run.escalation.budgetMicros / 1e6, locale),
                })
              : run.escalation.reason === "verification_failed"
                ? t("agentes.escalada.verification_failed", { n: run.escalation.attempts })
                : t("agentes.escalada.repeated_result", {
                    n: run.escalation.attempts,
                    ferramenta: run.escalation.tool,
                  })}
          </p>
        )}
      </div>
    </li>
  );
}

interface Call {
  readonly id: string;
  readonly name: string;
  readonly arguments: unknown;
}
/** O que cada evento do diário diz para quem lê a conversa. `data` vem do diário e pode mudar: tudo é conferido antes de usar. */
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
const text = (value: unknown) => (typeof value === "string" ? value : "");
const callsOf = (event: AgentRunEvent): Call[] => {
  const calls = record(record(event.data).turn).calls;
  if (!Array.isArray(calls)) return [];
  return calls.map((c) => {
    const call = record(c);
    return { id: text(call.id), name: text(call.name), arguments: call.arguments };
  });
};

function Steps({ run, latest }: { run: AgentRun; latest: boolean }) {
  const { t, locale } = usePreferences();
  const models = useModels();
  const [open, setOpen] = useState(false);
  const active = ACTIVE.includes(run.status);
  const detail = useQuery({
    queryKey: ["run", run.id, run.status],
    queryFn: () => api.runs.get({ id: run.id }),
    enabled: open || latest,
    retry: false,
    refetchInterval: active ? 1000 : false,
  });
  const events = detail.data?.events ?? [];
  const results = new Map(events.filter((e) => e.kind === "tool_result").map((e) => [text(record(e.data).callId), e]));
  const steps = events.filter((e) =>
    ["model_turn", "review", "approval", "steer", "verification", "receipt"].includes(e.kind),
  );
  const count = steps.reduce((n, e) => n + Math.max(1, callsOf(e).length), 0);
  const nameOf = (id: string) =>
    id.startsWith("simulated/") ? t("modelos.demonstracao") : (modelName(models.data, id) ?? id.split("/")[1] ?? id);
  const used = [...new Set(events.map((e) => text(record(e.data).model)).filter((m) => m !== ""))].map(nameOf);
  const summary = [
    detail.data === undefined ? t("conversa.verPassos") : t("conversa.passos", { count }),
    ...used,
    ...(run.spentMicros > 0 ? [dollars(run.spentMicros / 1e6, locale)] : []),
  ].join(" · ");
  if (detail.data !== undefined && steps.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        data-testid="turno-passos"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-fit cursor-pointer rounded-full border-0 bg-transparent p-0 text-left text-sm text-[var(--text3)] hover:text-[var(--text1)]"
      >
        {summary}
      </button>
      {open && (
        <ol
          data-testid="turno-diario"
          className="m-0 flex list-none flex-col gap-2 border-l border-[var(--border-visible)] p-0 pl-4 text-sm text-[var(--text2)]"
        >
          {steps.map((e) => (
            <Step key={e.seq} event={e} results={results} nameOf={nameOf} />
          ))}
        </ol>
      )}
    </div>
  );
}

function Step({
  event,
  results,
  nameOf,
}: {
  event: AgentRunEvent;
  results: ReadonlyMap<string, AgentRunEvent>;
  nameOf: (id: string) => string;
}) {
  const { t } = usePreferences();
  const data = record(event.data);
  if (event.kind === "model_turn") {
    const model = text(data.model);
    const effort = text(data.effort);
    const said = text(record(data.turn).text);
    const calls = callsOf(event);
    return (
      <li className="flex flex-col gap-2">
        <span>
          {model === "" || model.startsWith("simulated/")
            ? t("conversa.pensou")
            : effort === ""
              ? t("conversa.pensouCom", { modelo: nameOf(model) })
              : t("conversa.pensouComEsforco", {
                  modelo: nameOf(model),
                  esforco: t(`modelos.esforco.${effort}` as MessageKey),
                })}
        </span>
        {calls.length > 0 && said !== "" && <span className="whitespace-pre-wrap text-[var(--text1)]">{said}</span>}
        {calls.map((call) => {
          const result = record(results.get(call.id)?.data);
          return (
            <details key={call.id}>
              <summary className="cursor-pointer">
                {t(result.refused === true ? "conversa.naoUsou" : "conversa.usou", { ferramenta: call.name })}
              </summary>
              <pre className="m-0 mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-[14px] bg-[var(--surface2)] p-3 text-xs">
                {JSON.stringify(call.arguments, null, 2)}
                {result.output === undefined ? "" : `\n\n${text(result.output)}`}
              </pre>
            </details>
          );
        })}
      </li>
    );
  }
  if (event.kind === "approval")
    return <li>{t(data.decision === "approved" ? "conversa.aprovou" : "conversa.recusou")}</li>;
  if (event.kind === "review")
    return (
      <li data-testid="passo-revisao">
        {t(data.outcome === "unavailable" ? "conversa.semRevisao" : "conversa.revisou", {
          resultado: t(`revisao.curto.${text(data.outcome)}` as MessageKey),
        })}
      </li>
    );
  if (event.kind === "steer") return <li>{t("conversa.direcionou", { texto: text(data.body) })}</li>;
  if (event.kind === "receipt")
    return (
      <li>
        {t("agentes.evento.receipt")} ·{" "}
        {t(event.verified === true ? "agentes.recibo.conferido" : "agentes.recibo.naoConferido")}
      </li>
    );
  return <li>{t("agentes.evento.verification")}</li>;
}

/** O momento em que a pessoa decide: a única parte laranja da conversa. */
function Approval({
  approval,
  agent,
  canManage,
}: {
  approval: RunApproval;
  agent: Agent | undefined;
  canManage: boolean;
}) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (decision: "approved" | "refused") => api.approvals.decide({ id: approval.id, decision }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["approvals"] });
      await client.invalidateQueries({ queryKey: ["conversation"] });
    },
  });
  return (
    <div
      data-testid="aprovacao"
      className="flex flex-col gap-3 rounded-[20px] border border-[var(--human)] bg-[var(--surface1)] p-4"
    >
      <span className={`${label} text-[var(--human)]`}>{t("conversa.suaDecisao")}</span>
      <p className="m-0">
        {t("conversa.querUsar", { nome: agent?.name ?? "", ferramenta: approval.tool })}{" "}
        <span className="text-sm text-[var(--text3)]">{formatDate(approval.requestedAt, locale)}</span>
      </p>
      <dl className="m-0 flex flex-col gap-1 text-sm">
        {Object.entries(approval.arguments).map(([key, value]) => (
          <div key={key} className="flex flex-wrap gap-x-2">
            <dt className="text-[var(--text3)]">{key}</dt>
            <dd className="m-0 min-w-0 whitespace-pre-wrap break-words">
              {typeof value === "string" ? value : JSON.stringify(value)}
            </dd>
          </div>
        ))}
      </dl>
      {approval.review !== null && <ReviewOpinions review={approval.review} />}
      {canManage ? (
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="aprovar"
            className={human}
            disabled={decide.isPending}
            onClick={() => decide.mutate("approved")}
          >
            {t("agentes.aprovar")}
          </button>
          <button
            type="button"
            data-testid="recusar"
            className={secondary}
            disabled={decide.isPending}
            onClick={() => decide.mutate("refused")}
          >
            {t("agentes.recusar")}
          </button>
        </div>
      ) : (
        <p className="m-0 text-sm text-[var(--text3)]">{t("agentes.aprovacaoSemPermissao")}</p>
      )}
      <Failure error={decide.error} />
    </div>
  );
}

type Queued = { id: string; body: string; status: "queued" | "steer_pending" };

function Queue({ id, queue, onNotice }: { id: string; queue: Queued[]; onNotice: (key: MessageKey) => void }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const act = useMutation({
    mutationFn: async (
      action:
        | { kind: "move"; id: string; direction: "up" | "down" }
        | { kind: "remove"; id: string }
        | { kind: "edit"; id: string; body: string }
        | { kind: "now"; id: string },
    ) => {
      if (action.kind === "move") await api.conversations.moveMessage({ id: action.id, direction: action.direction });
      else if (action.kind === "remove") await api.conversations.removeMessage({ id: action.id });
      else if (action.kind === "edit") await api.conversations.editMessage({ id: action.id, body: action.body });
      else onNotice(noticeKey(await api.conversations.sendNow({ id: action.id })));
    },
    onSuccess: async () => {
      setEditing(null);
      await client.invalidateQueries({ queryKey: ["conversation", id] });
    },
  });
  const small =
    "h-8 shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-2.5 text-sm text-[var(--text2)] hover:bg-[var(--surface3)] hover:text-[var(--text1)]";
  if (queue.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-[20px] bg-[var(--surface2)] p-3" data-testid="fila">
      <h2 className={`${label} m-0 px-1 text-[var(--text3)]`}>{t("conversas.fila")}</h2>
      <ol className="m-0 flex max-h-48 list-none flex-col gap-1 overflow-y-auto p-0">
        {queue.map((m) => (
          <li key={m.id} data-testid="fila-item" className="flex flex-wrap items-center justify-between gap-2 px-1">
            {editing?.id === m.id ? (
              <input
                data-testid="fila-edicao"
                aria-label={t("conversas.editar")}
                className={`${input} min-w-0 flex-1`}
                value={editing.body}
                maxLength={20000}
                onChange={(e) => setEditing({ id: m.id, body: e.target.value })}
              />
            ) : (
              <span data-testid="fila-texto" className="min-w-0 flex-1 truncate text-sm">
                {m.body}
                {m.status === "steer_pending" ? ` · ${t("conversas.direcionando")}` : ""}
              </span>
            )}
            {m.status === "queued" && (
              <span className="flex flex-wrap">
                <button
                  type="button"
                  className={small}
                  aria-label={t("conversas.subir")}
                  data-testid="fila-subir"
                  onClick={() => act.mutate({ kind: "move", id: m.id, direction: "up" })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={small}
                  aria-label={t("conversas.descer")}
                  data-testid="fila-descer"
                  onClick={() => act.mutate({ kind: "move", id: m.id, direction: "down" })}
                >
                  ↓
                </button>
                {editing?.id === m.id ? (
                  <button
                    type="button"
                    className={small}
                    data-testid="fila-salvar"
                    onClick={() => act.mutate({ kind: "edit", id: m.id, body: editing.body })}
                  >
                    {t("conversas.salvar")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={small}
                    data-testid="fila-editar"
                    onClick={() => setEditing({ id: m.id, body: m.body })}
                  >
                    {t("conversas.editar")}
                  </button>
                )}
                <button
                  type="button"
                  className={small}
                  data-testid="fila-agora"
                  onClick={() => act.mutate({ kind: "now", id: m.id })}
                >
                  {t("conversas.enviarAgora")}
                </button>
                <button
                  type="button"
                  className={small}
                  data-testid="fila-apagar"
                  onClick={() => act.mutate({ kind: "remove", id: m.id })}
                >
                  {t("conversas.apagar")}
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
      <Failure error={act.error} />
    </div>
  );
}

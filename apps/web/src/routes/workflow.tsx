import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type {
  WorkflowDefinition,
  WorkflowDetail,
  WorkflowRun,
  WorkflowSimulation,
  WorkflowStep,
  WorkflowTrigger,
} from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { api } from "../api.ts";
import { errorKey } from "../errors.ts";
import { Failure, Gate, Notice } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useAgents, useScope } from "../queries.ts";
import { card, field, input, label, primary, secondary } from "../styles.ts";
import { addStep, allSteps, freeId, moveStep, patchStep, removeStep, type Side } from "../workflow-steps.ts";
import { startsText, WorkflowState } from "./workflows.tsx";

type Simulated = Extract<WorkflowSimulation, { state: "step" }>["step"];
interface Editor {
  readonly editable: boolean;
  readonly definition: WorkflowDefinition;
  readonly missing: ReadonlySet<string | null>;
  readonly simulated: ReadonlyMap<string, Simulated>;
  readonly simulating: string | null;
  readonly stoppedAt: string | null;
  edit(change: (steps: readonly WorkflowStep[]) => readonly WorkflowStep[]): void;
}
const EditorContext = createContext<Editor | null>(null);
const useEditor = () => {
  const editor = useContext(EditorContext);
  if (editor === null) throw new Error("cartão fora do editor");
  return editor;
};

/** Texto que cresce com o conteúdo e grava ao sair do campo; vazio volta ao que era. */
function EditableText({
  value,
  onSave,
  name,
  testId,
  className = "",
}: {
  value: string;
  onSave: (text: string) => void;
  name: string;
  testId: string;
  className?: string;
}) {
  const { editable } = useEditor();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <textarea
      rows={1}
      aria-label={name}
      data-testid={testId}
      readOnly={!editable}
      maxLength={testId === "workflow-nome" ? 120 : 2000}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        const text = (draft ?? value).trim();
        setDraft(null);
        if (text !== "" && text !== value) onSave(text);
      }}
      className={`[field-sizing:content] w-full resize-none rounded-[14px] border border-transparent bg-transparent px-2 py-1 font-[inherit] text-[var(--text1)] transition-colors duration-200 ${
        editable ? "hover:border-[var(--border-visible)] focus:border-[var(--accent)] focus:outline-none" : ""
      } ${className}`}
    />
  );
}

export function WorkflowScreen({ id }: { id: string }) {
  return (
    <section className="flex flex-col gap-6" data-testid="workflow">
      <Gate permission="agents.run">
        <Loaded id={id} />
      </Gate>
    </section>
  );
}

function Loaded({ id }: { id: string }) {
  const key = ["workflow", id, ...useScope()];
  const view = useQuery({
    queryKey: key,
    queryFn: () => api.workflows.get({ id }),
    retry: false,
    refetchInterval: (q) => (q.state.data?.runs.some((r) => r.status === "running") ? 1500 : 15_000),
  });
  if (view.data === undefined) return <Failure error={view.error} />;
  return <Workspace key={id} saved={view.data} queryKey={key} />;
}

function Workspace({ saved, queryKey }: { saved: WorkflowDetail; queryKey: unknown[] }) {
  const { t } = usePreferences();
  const { can } = usePermissions();
  const client = useQueryClient();
  const editable = can("agents.manage");
  const { id } = saved;
  // O que a pessoa vê agora. As gravações vão em fila, cada uma sobre a versão que a anterior deixou.
  const [local, setLocal] = useState<{ name: string; definition: WorkflowDefinition } | null>(null);
  const now = useRef({ name: saved.name, definition: saved.definition, version: saved.version, waiting: 0 });
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [simulated, setSimulated] = useState<ReadonlyMap<string, Simulated>>(new Map());
  const [simulating, setSimulating] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Exclude<WorkflowSimulation, { state: "step" }> | null>(null);
  if (now.current.waiting === 0 && saved.version >= now.current.version)
    now.current = { name: saved.name, definition: saved.definition, version: saved.version, waiting: 0 };

  const keep = (detail: WorkflowDetail) => {
    now.current.version = detail.version;
    client.setQueryData(queryKey, detail);
  };
  const queue = (work: () => Promise<WorkflowDetail>) => {
    now.current.waiting += 1;
    setProblem(null);
    setSimulated(new Map());
    setOutcome(null);
    chain.current = chain.current.then(async () => {
      try {
        keep(await work());
      } catch (error) {
        const conflict = (error as { code?: string }).code === "CONFLICT";
        setProblem(conflict ? "fluxo.outraPessoa" : errorKey(error));
        const fresh = await api.workflows.get({ id }).catch(() => null);
        if (fresh !== null) {
          keep(fresh);
          now.current.name = fresh.name;
          now.current.definition = fresh.definition;
        }
      } finally {
        now.current.waiting -= 1;
        if (now.current.waiting === 0) setLocal(null);
      }
    });
  };
  const change = (patch: { name?: string; definition?: WorkflowDefinition }) => {
    const next = { name: now.current.name, definition: now.current.definition, ...patch };
    now.current = { ...now.current, ...next };
    setLocal(next);
    queue(() => api.workflows.save({ id, version: now.current.version, ...next }));
  };
  const shown = local ?? saved;

  const simulate = useMutation({
    mutationFn: async (data: string) => {
      await chain.current;
      const { version } = now.current;
      const steps = new Map<string, Simulated>();
      setSimulated(new Map());
      setOutcome(null);
      for (;;) {
        const results = [...steps.values()].map(({ stepId, output }) => ({ stepId, output }));
        setSimulating(results.at(-1)?.stepId ?? "");
        const r = await api.workflows.simulate({ id, version, data, results });
        // A pessoa editou no meio: esta simulação não vale mais.
        if (now.current.version !== version || now.current.waiting > 0) return;
        if (r.state !== "step") {
          setOutcome(r);
          return client.invalidateQueries({ queryKey });
        }
        steps.set(r.step.stepId, r.step);
        setSimulated(new Map(steps));
      }
    },
    onSettled: () => setSimulating(null),
  });

  const editor: Editor = {
    editable,
    definition: shown.definition,
    missing: new Set(local === null ? saved.issues.map((i) => i.stepId) : []),
    simulated,
    simulating,
    stoppedAt: outcome?.state === "stopped" ? outcome.stop.stepId : null,
    edit: (work) =>
      change({ definition: { ...now.current.definition, steps: [...work(now.current.definition.steps)] } }),
  };
  const setTrigger = (trigger: WorkflowTrigger) => change({ definition: { ...now.current.definition, trigger } });

  return (
    <EditorContext value={editor}>
      <div className="flex flex-col gap-2">
        <Link to="/workflows" className="self-start text-sm text-[var(--text2)]">
          {t("fluxo.todos")}
        </Link>
        <h1 className="m-0 text-3xl font-medium leading-tight tracking-tight sm:text-4xl">
          <EditableText
            value={shown.name}
            onSave={(name) => change({ name })}
            name={t("fluxo.nome")}
            testId="workflow-nome"
            className="-mx-2 leading-tight tracking-tight"
          />
        </h1>
        <Bar saved={saved} settled={() => chain.current} onUndo={queue} queryKey={queryKey} />
        {problem !== null && <Notice text={t(problem)} tone="error" />}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col" data-testid="workflow-cartoes">
          <TriggerCard id={id} trigger={shown.definition.trigger} hasAddress={saved.hasAddress} onChange={setTrigger} />
          <StepList steps={shown.definition.steps} at={null} depth={1} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6">
          {editable && (
            <SimulatePanel
              saved={saved}
              busy={simulate.isPending}
              error={simulate.error}
              outcome={outcome}
              demo={[...simulated.values()].some((s) => s.demo)}
              onRun={(data) => simulate.mutate(data)}
            />
          )}
          <Runs saved={saved} queryKey={queryKey} />
        </div>
      </div>
      <details className={card}>
        <summary className="cursor-pointer font-medium" data-testid="workflow-codigo-abrir">
          {t("fluxo.verCodigo")}
        </summary>
        <p className="m-0 text-sm text-[var(--text2)]">{t("fluxo.codigoExplica")}</p>
        <pre
          data-testid="workflow-codigo"
          className="m-0 max-h-96 overflow-auto rounded-[14px] bg-[var(--surface2)] p-4 font-[family-name:var(--font-mono)] text-xs leading-relaxed"
        >
          {saved.code}
        </pre>
      </details>
    </EditorContext>
  );
}

/** Estado, ligar e desligar, desfazer e versões. */
function Bar({
  saved,
  settled,
  onUndo,
  queryKey,
}: {
  saved: WorkflowDetail;
  settled: () => Promise<unknown>;
  onUndo: (work: () => Promise<WorkflowDetail>) => void;
  queryKey: unknown[];
}) {
  const { t, locale } = usePreferences();
  const { editable } = useEditor();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const { id, version, activeVersion } = saved;
  const act = useMutation({
    mutationFn: async (action: "activate" | "deactivate" | "delete") => {
      await settled();
      await api.workflows.change({ id, action });
      return action;
    },
    onSuccess: async (action) => {
      client.invalidateQueries({ queryKey: ["workflows"] });
      if (action === "delete") return navigate({ to: "/workflows" });
      return client.invalidateQueries({ queryKey });
    },
  });
  const ready = saved.simulatedVersion === version && saved.issues.length === 0;
  const back = (to: number) => onUndo(() => api.workflows.revert({ id, version, to }));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <WorkflowState workflow={saved} />
        {saved.nextRunAt !== null && (
          <span className="text-sm text-[var(--text2)]">
            {t("agenda.proxima", { data: formatDate(saved.nextRunAt, locale) })}
          </span>
        )}
        {editable && (
          <span className="ml-auto flex flex-wrap gap-2">
            {version > 1 && (
              <button
                type="button"
                data-testid="workflow-desfazer"
                className={secondary}
                onClick={() => back(version - 1)}
              >
                {t("fluxo.desfazer")}
              </button>
            )}
            {activeVersion !== null && (
              <button
                type="button"
                data-testid="workflow-desligar"
                className={secondary}
                onClick={() => act.mutate("deactivate")}
              >
                {t("fluxo.desligar")}
              </button>
            )}
            {activeVersion !== version && (
              <button
                type="button"
                data-testid="workflow-ligar"
                className={ready ? primary : secondary}
                disabled={!ready || act.isPending}
                title={ready ? undefined : t("fluxo.simuleAntes")}
                onClick={() => act.mutate("activate")}
              >
                {t(activeVersion === null ? "fluxo.ligar" : "fluxo.ligarNova")}
              </button>
            )}
          </span>
        )}
      </div>
      <Failure error={act.error} />
      <details className="text-sm text-[var(--text2)]">
        <summary className="cursor-pointer" data-testid="workflow-versoes">
          {t("fluxo.versao", { n: version })}
        </summary>
        <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
          {saved.versions.map((v) => (
            <li key={v.version} className="flex flex-wrap items-center gap-3">
              <span>
                {t("fluxo.versao", { n: v.version })} · {formatDate(v.createdAt, locale)}
              </span>
              {editable && v.version !== version && (
                <button type="button" className={secondary} onClick={() => back(v.version)}>
                  {t("fluxo.voltar")}
                </button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <button
            type="button"
            data-testid="workflow-apagar"
            className={`${secondary} mt-3 text-[var(--error)]`}
            onClick={() => (confirming ? act.mutate("delete") : setConfirming(true))}
          >
            {t(confirming ? "fluxo.apagarConfirma" : "fluxo.apagar")}
          </button>
        )}
      </details>
    </div>
  );
}

const Wire = () => <span aria-hidden="true" className="ml-8 h-5 w-px shrink-0 bg-[var(--border-visible)]" />;
const shell = "flex min-w-0 flex-col gap-3 rounded-[20px] border bg-[var(--surface1)] p-4 shadow-[var(--shadow-1)]";

function TriggerCard({
  id,
  trigger,
  hasAddress,
  onChange,
}: {
  id: string;
  trigger: WorkflowTrigger;
  hasAddress: boolean;
  onChange: (trigger: WorkflowTrigger) => void;
}) {
  const { t } = usePreferences();
  const { editable } = useEditor();
  const base = { text: trigger.text, subject: trigger.subject };
  const pick = (kind: WorkflowTrigger["kind"]) =>
    onChange(
      kind === "schedule"
        ? {
            ...base,
            kind,
            schedule: {
              kind: "daily",
              atTime: "08:00",
              weekday: null,
              everyHours: null,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            },
          }
        : { ...base, kind },
    );
  return (
    <div className={`${shell} border-[var(--border)]`} data-testid="workflow-comeco">
      <span className={`${label} text-[var(--text3)]`}>{t("fluxo.comeca")}</span>
      <EditableText
        value={trigger.text}
        onSave={(text) => onChange({ ...trigger, text })}
        name={t("fluxo.comeca")}
        testId="workflow-comeco-texto"
        className="-mx-2 text-lg font-medium"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={field}>
          {t("fluxo.jeito")}
          <select
            data-testid="workflow-jeito"
            className={input}
            disabled={!editable}
            value={trigger.kind}
            onChange={(e) => pick(e.target.value as WorkflowTrigger["kind"])}
          >
            {(["manual", "schedule", "event"] as const).map((k) => (
              <option key={k} value={k}>
                {t(`fluxo.jeito.${k}`)}
              </option>
            ))}
          </select>
        </label>
        {trigger.kind === "schedule" && <ScheduleFields trigger={trigger} onChange={onChange} />}
      </div>
      {trigger.kind === "schedule" && (
        <p className="m-0 text-sm text-[var(--text2)]">{startsText({ definition: { trigger, steps: [] } }, t)}</p>
      )}
      {trigger.kind === "event" && editable && <Address id={id} hasAddress={hasAddress} />}
    </div>
  );
}

function ScheduleFields({
  trigger,
  onChange,
}: {
  trigger: Extract<WorkflowTrigger, { kind: "schedule" }>;
  onChange: (trigger: WorkflowTrigger) => void;
}) {
  const { t } = usePreferences();
  const { editable } = useEditor();
  const s = trigger.schedule;
  const set = (patch: Partial<typeof s>) => onChange({ ...trigger, schedule: { ...s, ...patch } });
  return (
    <>
      <label className={field}>
        {t("agenda.frequencia")}
        <select
          className={input}
          disabled={!editable}
          data-testid="workflow-frequencia"
          value={s.kind}
          onChange={(e) => {
            const kind = e.target.value as typeof s.kind;
            set({
              kind,
              atTime: kind === "hourly" ? null : (s.atTime ?? "08:00"),
              weekday: kind === "weekly" ? (s.weekday ?? 1) : null,
              everyHours: kind === "hourly" ? (s.everyHours ?? 4) : null,
            });
          }}
        >
          {(["daily", "weekly", "hourly"] as const).map((k) => (
            <option key={k} value={k}>
              {t(`agenda.tipo.${k}`)}
            </option>
          ))}
        </select>
      </label>
      {s.kind === "weekly" && (
        <label className={field}>
          {t("agenda.diaDaSemana")}
          <select
            className={input}
            disabled={!editable}
            value={s.weekday ?? 1}
            onChange={(e) => set({ weekday: Number(e.target.value) })}
          >
            {([0, 1, 2, 3, 4, 5, 6] as const).map((d) => (
              <option key={d} value={d}>
                {t(`agenda.dia.${d}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {s.kind === "hourly" ? (
        <label className={field}>
          {t("agenda.horas")}
          <input
            type="number"
            min={1}
            max={168}
            className={input}
            disabled={!editable}
            value={s.everyHours ?? 4}
            onChange={(e) => {
              const everyHours = Math.floor(Number(e.target.value));
              if (everyHours >= 1 && everyHours <= 168) set({ everyHours });
            }}
          />
        </label>
      ) : (
        <label className={field}>
          {t("agenda.hora")}
          <input
            type="time"
            className={input}
            disabled={!editable}
            data-testid="workflow-hora"
            value={s.atTime ?? "08:00"}
            onChange={(e) => {
              if (e.target.value !== "") set({ atTime: e.target.value.slice(0, 5) });
            }}
          />
        </label>
      )}
    </>
  );
}

/** O endereço que outro sistema chama. O segredo aparece uma vez. */
function Address({ id, hasAddress }: { id: string; hasAddress: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: () => api.workflows.createAddress({ id }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["workflow", id] }),
  });
  const url = create.data === undefined ? null : `${globalThis.location.origin}/api/hooks/${create.data.secret}`;
  return (
    <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-3 text-sm text-[var(--text2)]">
      <span>{t(hasAddress ? "fluxo.endereco.tem" : "fluxo.endereco.falta")}</span>
      {url !== null && (
        <>
          <code
            data-testid="workflow-endereco"
            className="block break-all rounded-[14px] bg-[var(--surface2)] p-3 font-[family-name:var(--font-mono)] text-xs text-[var(--text1)]"
          >
            {url}
          </code>
          <span>{t("fluxo.endereco.guarde")}</span>
        </>
      )}
      <button
        type="button"
        data-testid="workflow-endereco-criar"
        className={`${secondary} self-start`}
        disabled={create.isPending}
        onClick={() => create.mutate()}
      >
        {t(hasAddress ? "fluxo.endereco.trocar" : "fluxo.endereco.criar")}
      </button>
      <Failure error={create.error} />
    </div>
  );
}

function StepList({
  steps,
  at,
  depth,
}: {
  steps: readonly WorkflowStep[];
  at: { id: string; side: Side } | null;
  depth: number;
}) {
  const { editable } = useEditor();
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {steps.map((step, i) => (
        <li key={step.id} className="flex flex-col">
          {(at === null || i > 0) && <Wire />}
          <StepCard step={step} first={i === 0} last={i === steps.length - 1} depth={depth} />
        </li>
      ))}
      {editable && (
        <li className="flex flex-col">
          {(at === null || steps.length > 0) && <Wire />}
          <AddStep at={at} depth={depth} agentId={steps.at(-1)?.agentId ?? null} />
        </li>
      )}
    </ol>
  );
}

function StepCard({ step, first, last, depth }: { step: WorkflowStep; first: boolean; last: boolean; depth: number }) {
  const { t } = usePreferences();
  const { editable, edit, missing, simulated, stoppedAt } = useEditor();
  const agents = useAgents().data?.agents ?? [];
  const lacks = missing.has(step.id);
  const result = simulated.get(step.id);
  const known = agents.some((a) => a.id === step.agentId);
  return (
    <div
      className={`${shell} ${lacks || stoppedAt === step.id ? "border-[var(--warning)]" : result ? "border-[var(--accent)]" : "border-[var(--border)]"}`}
      data-testid="workflow-passo"
      data-step={step.id}
      data-kind={step.kind}
    >
      <div className="flex items-center gap-1">
        <span className={`${label} flex-1 text-[var(--text3)]`}>
          {t(step.kind === "decision" ? "fluxo.se" : "fluxo.passo")}
        </span>
        {editable && (
          <>
            <Small name={t("fluxo.subir")} disabled={first} onClick={() => edit((s) => moveStep(s, step.id, -1))}>
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
            </Small>
            <Small name={t("fluxo.descer")} disabled={last} onClick={() => edit((s) => moveStep(s, step.id, 1))}>
              <path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />
            </Small>
            <Small
              name={t("fluxo.tirar")}
              testId="workflow-passo-tirar"
              onClick={() => edit((s) => removeStep(s, step.id))}
            >
              <path d="m4 4 8 8M12 4l-8 8" />
            </Small>
          </>
        )}
      </div>
      <EditableText
        value={step.text}
        onSave={(text) => edit((s) => patchStep(s, step.id, { text }))}
        name={t(step.kind === "decision" ? "fluxo.se" : "fluxo.passo")}
        testId="workflow-passo-texto"
        className="-mx-2 text-lg font-medium"
      />
      <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--text2)]">
        {t(step.kind === "decision" ? "fluxo.quemDecide" : "fluxo.quemFaz")}
        <select
          data-testid="workflow-passo-agente"
          className="min-w-0 max-w-full rounded-full border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-1 font-[inherit] text-[var(--text1)]"
          disabled={!editable}
          value={known ? (step.agentId ?? "") : ""}
          onChange={(e) => edit((s) => patchStep(s, step.id, { agentId: e.target.value }))}
        >
          {!known && <option value="">{t("fluxo.escolhaAgente")}</option>}
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {lacks && <p className="m-0 text-sm text-[var(--text2)]">{t("fluxo.semAgente")}</p>}
      {result !== undefined && <Result step={result} />}
      {step.kind === "decision" && (
        <div className="grid gap-4 border-t border-[var(--border)] pt-3 md:grid-cols-2">
          {(["yes", "no"] as const).map((side) => (
            <div key={side} className="flex min-w-0 flex-col gap-2" data-testid={`workflow-lado-${side}`}>
              <span className="text-sm font-medium">{t(side === "yes" ? "fluxo.seSim" : "fluxo.seNao")}</span>
              <StepList steps={step[side]} at={{ id: step.id, side }} depth={depth + 1} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Small({
  name,
  testId,
  disabled = false,
  onClick,
  children,
}: {
  name: string;
  testId?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--text2)] transition-colors duration-200 hover:bg-[var(--surface2)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  );
}

/** Os dados da ferramenta em palavras, nunca em JSON (doc 36). */
const readable = (args: Readonly<Record<string, unknown>>) =>
  Object.entries(args)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");

const Ruled = ({ rule }: { rule: string }) => (
  <span className="text-[var(--warning)]">{usePreferences().t("fluxo.porRegra", { regra: rule })}</span>
);

/** O que a simulação mostrou neste cartão. */
function Result({ step }: { step: Simulated }) {
  const { t } = usePreferences();
  return (
    <div
      data-testid="workflow-simulado"
      className="flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] p-3 text-sm text-[var(--text1)]"
    >
      <span className={`${label} text-[var(--text3)]`}>{t("fluxo.simulou")}</span>
      <p className="m-0 line-clamp-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{step.output}</p>
      {step.barred.map((b) => (
        <Ruled key={b.text} rule={b.conduct.hits[0]?.rule ?? ""} />
      ))}
      {step.actions.map((a, i) => (
        <p
          // biome-ignore lint/suspicious/noArrayIndexKey: a lista não muda depois de chegar.
          key={i}
          className="m-0 flex flex-col gap-1"
          data-testid="workflow-faria"
        >
          <span>
            {t("fluxo.faria")} <span className="font-[family-name:var(--font-mono)] text-xs">{a.tool}</span>
          </span>
          <span className="text-xs text-[var(--text2)] [overflow-wrap:anywhere]">{readable(a.arguments)}</span>
          {a.conduct !== null && <Ruled rule={a.conduct.hits[0]?.rule ?? ""} />}
          {a.approval && <span className="font-medium text-[var(--human)]">{t("fluxo.pediria")}</span>}
        </p>
      ))}
    </div>
  );
}

function AddStep({
  at,
  depth,
  agentId,
}: {
  at: { id: string; side: Side } | null;
  depth: number;
  agentId: string | null;
}) {
  const { t } = usePreferences();
  const { edit, definition } = useEditor();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const full = allSteps(definition.steps).length >= 30;
  const add = (kind: "task" | "decision") => {
    const said = text.trim();
    if (said === "") return;
    const base = { id: freeId(definition), text: said, agentId };
    edit((s) => addStep(s, at, kind === "task" ? { ...base, kind } : { ...base, kind, yes: [], no: [] }));
    setText("");
    setOpen(false);
  };
  if (full) return <p className="m-0 text-sm text-[var(--text2)]">{t("fluxo.cheio")}</p>;
  if (!open)
    return (
      <button
        type="button"
        data-testid="workflow-novo"
        className="inline-flex h-9 cursor-pointer items-center gap-2 self-start rounded-full border border-dashed border-[var(--border-visible)] bg-transparent px-4 text-sm font-medium text-[var(--text2)] transition-colors duration-200 hover:bg-[var(--surface2)] hover:text-[var(--text1)]"
        onClick={() => setOpen(true)}
      >
        {t("fluxo.mais")}
      </button>
    );
  return (
    <form
      className="flex flex-col gap-2 rounded-[20px] border border-dashed border-[var(--border-visible)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        add("task");
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: a pessoa acabou de abrir este campo para escrever nele.
        autoFocus
        aria-label={t("fluxo.depois")}
        data-testid="workflow-novo-texto"
        placeholder={t("fluxo.depois")}
        className={input}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      />
      <span className="flex flex-wrap gap-2">
        <button type="submit" data-testid="workflow-novo-passo" className={secondary} disabled={text.trim() === ""}>
          {t("fluxo.maisPasso")}
        </button>
        {depth < 3 && (
          <button
            type="button"
            data-testid="workflow-novo-se"
            className={secondary}
            disabled={text.trim() === ""}
            onClick={() => add("decision")}
          >
            {t("fluxo.maisSe")}
          </button>
        )}
      </span>
    </form>
  );
}

function SimulatePanel({
  saved,
  busy,
  error,
  outcome,
  demo,
  onRun,
}: {
  saved: WorkflowDetail;
  busy: boolean;
  error: unknown;
  outcome: Exclude<WorkflowSimulation, { state: "step" }> | null;
  demo: boolean;
  onRun: (data: string) => void;
}) {
  const { t } = usePreferences();
  const [data, setData] = useState("");
  const { subject } = saved.definition.trigger;
  const blocked = saved.issues.length > 0;
  return (
    <form
      className={card}
      data-testid="workflow-simular-painel"
      onSubmit={(e) => {
        e.preventDefault();
        onRun(data);
      }}
    >
      <h2 className="m-0 text-xl font-medium">{t("fluxo.simular.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("fluxo.simular.explica")}</p>
      <label className={field}>
        {t("fluxo.simular.dados", { assunto: subject })}
        <textarea
          data-testid="workflow-dados"
          className={`${input} min-h-24 resize-y`}
          maxLength={20_000}
          placeholder={t("fluxo.simular.exemplo")}
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
      </label>
      {blocked && (
        <p className="m-0 text-sm text-[var(--text2)]">
          {t(saved.issues.some((i) => i.kind === "no_steps") ? "fluxo.semPassos" : "fluxo.faltaAgente")}
        </p>
      )}
      <button
        type="submit"
        data-testid="workflow-simular"
        className={`${saved.simulatedVersion === saved.version ? secondary : primary} self-start`}
        disabled={busy || blocked}
      >
        {t(busy ? "fluxo.simulando" : "fluxo.simular")}
      </button>
      <Failure error={error} />
      {outcome?.state === "finished" && (
        <p role="status" className="m-0 text-sm" data-testid="workflow-simulacao-fim">
          {t("fluxo.simular.pronto")}
        </p>
      )}
      {outcome?.state === "stopped" && (
        <p role="alert" className="m-0 text-sm" data-testid="workflow-simulacao-parou">
          {t(`fluxo.parou.${outcome.stop.reason}`)}
        </p>
      )}
      {demo && <p className="m-0 text-sm text-[var(--text2)]">{t("fluxo.simular.demo")}</p>}
    </form>
  );
}

/** Começar à mão e as últimas vezes. */
function Runs({ saved, queryKey }: { saved: WorkflowDetail; queryKey: unknown[] }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [data, setData] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey });
  const start = useMutation({
    mutationFn: () => api.workflows.start({ id: saved.id, data }),
    onSuccess: () => {
      setData("");
      return refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: (runId: string) => api.workflows.cancelRun({ runId }),
    onSuccess: refresh,
  });
  if (saved.activeVersion === null && saved.runs.length === 0) return null;
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("fluxo.vezes")}</h2>
      {saved.activeVersion !== null && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate();
          }}
        >
          <label className={field}>
            {t("fluxo.comecar.dados", { assunto: saved.definition.trigger.subject })}
            <textarea
              data-testid="workflow-comecar-dados"
              className={`${input} min-h-16 resize-y`}
              maxLength={20_000}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          </label>
          <button
            type="submit"
            data-testid="workflow-comecar"
            className={`${secondary} self-start`}
            disabled={start.isPending}
          >
            {t("fluxo.comecar")}
          </button>
          <Failure error={start.error} />
        </form>
      )}
      <Failure error={cancel.error} />
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {saved.runs.map((r) => (
          <RunRow key={r.id} run={r} onCancel={() => cancel.mutate(r.id)} />
        ))}
      </ul>
    </div>
  );
}

function RunRow({ run, onCancel }: { run: WorkflowRun; onCancel: () => void }) {
  const { t, locale } = usePreferences();
  const textOf = (stepId: string) => allSteps(run.definition.steps).find((s) => s.id === stepId)?.text ?? "";
  const open = run.steps.at(-1);
  const waiting = run.status === "running" && open?.status === "awaiting_approval";
  return (
    <li
      data-testid="workflow-vez"
      data-status={run.status}
      className="flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] p-3 text-sm"
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t(`fluxo.vez.${run.status}`)}</span>
        <span className="text-xs text-[var(--text2)]">
          {t(`fluxo.origem.${run.startedBy}`)} · {formatDate(run.createdAt, locale)}
        </span>
      </span>
      {run.status === "running" && open !== undefined && <span>{textOf(open.stepId)}</span>}
      {waiting && (
        <Link to="/inbox" className="font-medium text-[var(--human)]" data-testid="workflow-vez-aprovar">
          {t("fluxo.esperaVoce")}
        </Link>
      )}
      {run.stop !== null && (
        <span>
          {t(`fluxo.parou.${run.stop.reason}`)} ({textOf(run.stop.stepId)})
        </span>
      )}
      {run.output !== null && <span className="[overflow-wrap:anywhere]">{run.output.slice(0, 400)}</span>}
      {run.steps.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[var(--text2)]">{t("fluxo.detalhes")}</summary>
          <ol className="m-0 mt-2 flex flex-col gap-2 pl-5">
            {run.steps.map((s) => (
              <li key={s.stepId}>
                <span className="font-medium">{textOf(s.stepId)}</span>
                {s.output !== null && (
                  <span className="block text-[var(--text2)] [overflow-wrap:anywhere]">{s.output.slice(0, 400)}</span>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      {run.status === "running" && (
        <button
          type="button"
          data-testid="workflow-vez-cancelar"
          className={`${secondary} self-start`}
          onClick={onCancel}
        >
          {t("fluxo.cancelar")}
        </button>
      )}
    </li>
  );
}

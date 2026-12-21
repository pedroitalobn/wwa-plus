import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { AREAS, areaOrDefault } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { AgentDraft, Audience, Autonomy, ModelRecommendation, ModelTeam } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { AppList } from "../app-list.tsx";
import { Composer } from "../composer.tsx";
import { Failure, Gate } from "../gate.tsx";
import { Markdown } from "../markdown.tsx";
import { dollars, ModelSelect, TEAMS, usePickText, VendorKeyForm } from "../model-choice.tsx";
import { useApps, useModels } from "../queries.ts";
import { useSelection } from "../selection.ts";
import { card, field, input, label, primary, secondary, suggestion } from "../styles.ts";
import { keepFirstTasks } from "./home.tsx";

interface Answers {
  readonly audience?: Audience;
  readonly autonomy?: Autonomy;
  readonly style?: ModelTeam;
}
/** O que a pessoa já fez nesta criação. Fica na aba: recarregar ou ir autorizar um app não perde nada. */
interface Work {
  readonly objective: string;
  readonly answers: Answers;
  readonly draft: AgentDraft | null;
  /** Mudanças da pessoa por cima do rascunho. */
  readonly name?: string;
  readonly instructions?: string;
  readonly area?: AgentDraft["area"];
  /** Modelo exato ou time; vazio segue o estilo respondido. */
  readonly model?: string;
  readonly connections: readonly string[];
}
const EMPTY: Work = { objective: "", answers: {}, draft: null, connections: [] };

const keyOf = (workspaceId: string | undefined, environment: string) =>
  `wwa.new-agent.${workspaceId ?? ""}.${environment}`;
function load(key: string): Work {
  try {
    const raw = globalThis.sessionStorage?.getItem(key);
    return raw == null ? EMPTY : { ...EMPTY, ...(JSON.parse(raw) as Partial<Work>) };
  } catch {
    return EMPTY;
  }
}
function save(key: string, work: Work | null) {
  try {
    if (work === null) globalThis.sessionStorage?.removeItem(key);
    else globalThis.sessionStorage?.setItem(key, JSON.stringify(work));
  } catch {
    // sem armazenamento: vale até recarregar
  }
}

const EXAMPLES = ["atendimento", "cobranca", "conteudo", "contratos"] as const;

/** Criação guiada (spec 138): a pessoa diz o objetivo; o WWA+ propõe o agente, o modelo e os apps, e ela muda o que quiser. */
export function NewAgentPage() {
  const selection = useSelection();
  const key = keyOf(selection.workspaceId, selection.environment);
  return (
    <section data-testid="novo-agente" className="flex flex-1 flex-col gap-8">
      <Gate permission="agents.manage">
        <Builder key={key} storage={key} />
      </Gate>
    </section>
  );
}

function Builder({ storage }: { storage: string }) {
  const { t, locale } = usePreferences();
  const search = useSearch({ from: "/new-agent" });
  const navigate = useNavigate();
  const [work, setWork] = useState<Work>(() => load(storage));
  useEffect(() => save(storage, work), [storage, work]);
  const change = (patch: Partial<Work>) => setWork((w) => ({ ...w, ...patch }));

  const draft = useMutation({
    mutationFn: (input: { objective: string; answers: Answers }) =>
      api.agents.draft({ objective: input.objective, answers: input.answers, locale }),
    onSuccess: (d, sent) => change({ draft: d, objective: sent.objective, answers: sent.answers }),
  });
  // Quem veio da página inicial já disse o objetivo.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || search.objective === undefined) return;
    arrived.current = true;
    const objective = search.objective;
    void navigate({ to: "/new-agent", search: {}, replace: true });
    setWork({ ...EMPTY, objective });
    if (objective.trim().length >= 8) draft.mutate({ objective, answers: {} });
  }, [search.objective, navigate, draft]);

  if (work.draft === null)
    return (
      <Objective
        value={work.objective}
        onChange={(objective) => change({ objective })}
        onSend={(objective) => draft.mutate({ objective, answers: {} })}
        busy={draft.isPending}
        error={draft.error}
      />
    );
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="m-0 text-4xl font-medium leading-[1.05] tracking-[-0.03em]">
          <Rich text={t("criar.revisar")} />
        </h1>
        <p className="m-0 max-w-[60ch] text-[var(--text2)]" data-testid="criar-objetivo-dito">
          {work.objective}
        </p>
        <button
          type="button"
          data-testid="criar-recomecar"
          className="w-fit cursor-pointer border-0 bg-transparent p-0 text-sm text-[var(--accent)]"
          onClick={() => setWork({ ...EMPTY, objective: work.objective })}
        >
          {t("criar.mudarObjetivo")}
        </button>
      </div>
      <Review
        work={work}
        draft={work.draft}
        change={change}
        busy={draft.isPending}
        error={draft.error}
        onAnswer={(answers) => draft.mutate({ objective: work.objective, answers })}
        onCreated={async (id, tasks) => {
          save(storage, null);
          keepFirstTasks(id, tasks);
          await navigate({ to: "/", search: { agent: id } });
        }}
      />
    </>
  );
}

function Objective({
  value,
  onChange,
  onSend,
  busy,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: (value: string) => void;
  busy: boolean;
  error: unknown;
}) {
  const { t } = usePreferences();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 pb-[12vh]">
      <div className="flex flex-col items-center gap-3 text-center">
        <AgentAvatar
          area="chefe"
          expression={busy ? "pensando" : "inspirado"}
          label={t(busy ? "criar.montando" : "area.chefe")}
          size={132}
        />
        <h1 className="m-0 text-4xl font-medium leading-[1.05] tracking-[-0.03em] sm:text-5xl">
          <Rich text={t("criar.titulo")} />
        </h1>
        <p className="m-0 max-w-[48ch] text-[var(--text2)]">{t("criar.explica")}</p>
      </div>
      <Composer
        value={value}
        onChange={onChange}
        onSend={() => value.trim().length >= 8 && onSend(value.trim())}
        busy={busy}
        label={t("criar.objetivo")}
        placeholder={t("criar.exemplo")}
        testId="criar-objetivo"
        sendTestId="criar-montar"
        autoFocus
      />
      {busy ? (
        <p role="status" className="m-0 text-center text-[var(--text2)]">
          {t("criar.montando")}
        </p>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              data-testid="criar-exemplo"
              className={suggestion}
              onClick={() => onChange(t(`criar.exemplo.${example}`))}
            >
              {t(`criar.exemplo.${example}.rotulo`)}
            </button>
          ))}
        </div>
      )}
      <Failure error={error} />
    </div>
  );
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <div className={card} data-testid={testId}>
      <h2 className="m-0 text-[22px] font-medium leading-tight tracking-[-0.015em]">{title}</h2>
      {children}
    </div>
  );
}

function Review({
  work,
  draft,
  change,
  busy,
  error,
  onAnswer,
  onCreated,
}: {
  work: Work;
  draft: AgentDraft;
  change: (patch: Partial<Work>) => void;
  busy: boolean;
  error: unknown;
  onAnswer: (answers: Answers) => void;
  onCreated: (id: string, tasks: readonly string[]) => Promise<void>;
}) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const { connections } = useApps();
  const area = work.area ?? draft.area;
  const kind = area === draft.area ? draft.work : null;
  const name = work.name ?? draft.name;
  const instructions = work.instructions ?? draft.instructions;
  const model = work.model ?? `team/${draft.answers.style}`;
  // A recomendação do rascunho vale para a área dele; área nova ou chave recém-conectada pede outra.
  const demo = useModels().data?.demo;
  const again = useQuery({
    queryKey: ["models", "recommend", area, kind, draft.answers.style, demo],
    queryFn: () => api.models.recommend({ area, work: kind, team: draft.answers.style }),
    enabled: area !== draft.area || (demo !== undefined && demo !== draft.recommendation.demo),
    retry: false,
  });
  const recommendation = again.data ?? draft.recommendation;
  const usable = (connections.data?.connections ?? []).filter((c) => c.status === "active").map((c) => c.id);
  const create = useMutation({
    mutationFn: () =>
      api.agents.create({
        name,
        instructions,
        model,
        area,
        work: kind,
        autonomy: draft.answers.autonomy,
        connectionIds: work.connections.filter((id) => usable.includes(id)),
      }),
    onSuccess: async (a) => {
      await client.invalidateQueries({ queryKey: ["agents"] });
      await client.invalidateQueries({ queryKey: ["models"] });
      await onCreated(a.id, draft.firstTasks);
    },
  });

  return (
    <div className="flex flex-col gap-6" data-testid="criar-revisao">
      <div className={`${card} sm:flex-row sm:items-start sm:gap-6`}>
        <AgentAvatar area={areaOrDefault(area)} expression={busy ? "pensando" : "feliz"} label={name} size={132} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}>
              {t("agentes.nome")}
              <input
                data-testid="criar-nome"
                className={input}
                maxLength={80}
                value={name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <label className={field}>
              {t("agentes.area")}
              <select
                data-testid="criar-area"
                className={input}
                value={area}
                onChange={(e) => change({ area: areaOrDefault(e.target.value) })}
              >
                {AREAS.map((a) => (
                  <option key={a} value={a}>
                    {t(`area.${a}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-col gap-1">
            <span className={`${label} text-[var(--text3)]`}>{t("criar.oQueFaz")}</span>
            <ul className="m-0 flex list-disc flex-col gap-1 pl-5" data-testid="criar-faz">
              {draft.does.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
          <details>
            <summary data-testid="criar-ver-instrucoes" className="cursor-pointer text-sm text-[var(--accent)]">
              {t("criar.verInstrucoes")}
            </summary>
            <textarea
              data-testid="criar-instrucoes"
              aria-label={t("agentes.instrucoes")}
              className={`${input} mt-3 min-h-72 text-sm`}
              maxLength={20000}
              value={instructions}
              onChange={(e) => change({ instructions: e.target.value })}
            />
          </details>
          <p className="m-0 text-xs text-[var(--text3)]">
            {t(draft.by === "model" ? "criar.porModelo" : "criar.porRegras")}
          </p>
        </div>
      </div>

      <Section title={t("criar.perguntas")}>
        <p className="m-0 text-sm text-[var(--text2)]">{t("criar.perguntasExplica")}</p>
        {draft.questions
          .filter((q) => q.id !== "style")
          .map((q) => (
            <fieldset
              key={q.id}
              data-testid={`criar-pergunta-${q.id}`}
              className="m-0 flex flex-col gap-2 border-0 p-0"
              disabled={busy}
            >
              <legend className="mb-2 p-0 font-medium">{t(`criar.pergunta.${q.id}` as MessageKey)}</legend>
              <div className="flex flex-wrap gap-2">
                {q.options.map((option) => {
                  const on = draft.answers[q.id] === option;
                  return (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center rounded-full border px-4 py-2 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-[var(--accent)] ${
                        on
                          ? "border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]"
                          : "border-[var(--border-visible)] text-[var(--text1)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        className="sr-only"
                        checked={on}
                        onChange={() => onAnswer({ ...draft.answers, [q.id]: option })}
                      />
                      {t(`criar.opcao.${q.id}.${option}` as MessageKey)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        {work.instructions !== undefined && (
          <p className="m-0 text-sm text-[var(--warning)]">{t("criar.instrucoesSuas")}</p>
        )}
        <Failure error={error} />
      </Section>

      <Section title={t("criar.modelo")} testId="criar-modelo">
        <Models
          recommendation={recommendation}
          model={model}
          onTeam={(style) => {
            change({
              draft: { ...draft, answers: { ...draft.answers, style }, recommendation },
              model: `team/${style}`,
              answers: { ...work.answers, style },
            });
          }}
          onModel={(m) => change({ model: m })}
        />
      </Section>

      <Section title={t("criar.apps")} testId="criar-apps">
        <p className="m-0 text-sm text-[var(--text2)]">{t("criar.appsExplica")}</p>
        <AppList
          suggested={draft.appIds}
          chosen={work.connections}
          onChoose={(connections) => change({ connections })}
        />
      </Section>

      <Section title={t("criar.testar")} testId="criar-teste">
        <Trial instructions={instructions} model={model} area={area} kind={draft.work} tasks={draft.firstTasks} />
      </Section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          data-testid="criar-publicar"
          className={primary}
          disabled={create.isPending || busy || name.trim() === ""}
          onClick={() => create.mutate()}
        >
          {t("criar.publicar")}
        </button>
        <span className="text-sm text-[var(--text2)]">{t("criar.publicarExplica")}</span>
      </div>
      <Failure error={create.error} />
    </div>
  );
}

/** Os três times com o modelo que cada um usa hoje, o porquê e o custo; e o que a curadoria escolheria no catálogo inteiro. */
function Models({
  recommendation,
  model,
  onTeam,
  onModel,
}: {
  recommendation: ModelRecommendation;
  model: string;
  onTeam: (team: ModelTeam) => void;
  onModel: (model: string) => void;
}) {
  const { t, locale } = usePreferences();
  const text = usePickText();
  const overview = useModels();
  const [vendorId, setVendorId] = useState<string | null>(null);
  const missing = recommendation.best.filter((b) => !b.available);
  const vendor = overview.data?.vendors.find((v) => v.id === vendorId);
  return (
    <>
      <div role="radiogroup" aria-label={t("criar.modelo")} className="grid gap-3 sm:grid-cols-3">
        {TEAMS.map((team) => {
          const pick = recommendation.teams.find((o) => o.team === team)?.pick ?? null;
          const on = model === `team/${team}`;
          return (
            <label
              key={team}
              data-testid={`criar-time-${team}`}
              className={`flex cursor-pointer flex-col gap-1 rounded-[20px] border p-4 has-focus-visible:outline-2 has-focus-visible:outline-[var(--accent)] ${
                on ? "border-[var(--accent)] bg-[var(--accent-subtle)]" : "border-[var(--border-visible)]"
              }`}
            >
              <input type="radio" name="team" className="sr-only" checked={on} onChange={() => onTeam(team)} />
              <span className="font-medium">{t(`modelos.time.${team}`)}</span>
              <span className="text-sm text-[var(--text1)]">{text(pick)}</span>
              {pick !== null && !pick.reasons.includes("demo") && (
                <>
                  <span className="text-sm text-[var(--text2)]">
                    {pick.reasons.map((r) => t(`modelos.motivo.${r}`)).join(" ")}
                  </span>
                  <span className="mt-auto pt-1 text-xs text-[var(--text3)]">
                    {t("modelos.porTarefa", { custo: dollars(pick.taskCostUsd, locale) })}
                  </span>
                  {pick.retention30d && <span className="text-xs text-[var(--warning)]">{t("modelos.retencao")}</span>}
                </>
              )}
            </label>
          );
        })}
      </div>
      {recommendation.demo && (
        <p className="m-0 text-sm text-[var(--text2)]" data-testid="criar-demo">
          {t("criar.semChave")}
        </p>
      )}
      {missing.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className={`${label} text-[var(--text3)]`}>{t("criar.melhores")}</span>
          <ul className="m-0 flex list-none flex-col p-0" data-testid="criar-melhores">
            {recommendation.best.map((b) => (
              <li
                key={b.entry.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] py-2 last:border-b-0"
              >
                <span>
                  <span className="font-medium">{b.entry.name}</span>{" "}
                  <span className="text-sm text-[var(--text2)]">
                    {t(`modelos.classe.${b.entry.class}`)} ·{" "}
                    {t("modelos.porTarefa", { custo: dollars(b.taskCostUsd, locale) })}
                  </span>
                </span>
                {b.available ? (
                  <button type="button" className={secondary} onClick={() => onModel(b.entry.id)}>
                    {t("modelos.usarEste")}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="criar-conectar-modelo"
                    className={secondary}
                    onClick={() => setVendorId(b.entry.vendor)}
                  >
                    {t("modelos.conectarNome", {
                      nome: overview.data?.vendors.find((v) => v.id === b.entry.vendor)?.name ?? b.entry.vendor,
                    })}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {vendor !== undefined && (
        <div className="rounded-[20px] bg-[var(--surface2)] p-4">
          <VendorKeyForm key={vendor.id} vendor={vendor} onDone={() => setVendorId(null)} />
        </div>
      )}
      <div className={field}>
        {t("criar.outroModelo")}
        <ModelSelect testId="criar-modelo-exato" value={model} teams={recommendation.teams} onChange={onModel} />
      </div>
      <p className="m-0 text-xs text-[var(--text3)]">{t("modelos.nota")}</p>
    </>
  );
}

function Trial({
  instructions,
  model,
  area,
  kind,
  tasks,
}: {
  instructions: string;
  model: string;
  area: AgentDraft["area"];
  kind: AgentDraft["work"];
  tasks: readonly string[];
}) {
  const { t, locale } = usePreferences();
  const [message, setMessage] = useState("");
  const attempt = useMutation({
    mutationFn: () => api.agents.try({ instructions, model, area, work: kind, message: message.trim() }),
  });
  return (
    <>
      <p className="m-0 text-sm text-[var(--text2)]">{t("criar.testarExplica")}</p>
      <div className="flex flex-wrap gap-2">
        {tasks.map((task) => (
          <button key={task} type="button" className={suggestion} onClick={() => setMessage(task)}>
            {task}
          </button>
        ))}
      </div>
      <Composer
        value={message}
        onChange={setMessage}
        onSend={() => attempt.mutate()}
        busy={attempt.isPending}
        label={t("criar.testar")}
        placeholder={t("criar.testarExemplo")}
        testId="criar-teste-mensagem"
        sendTestId="criar-teste-enviar"
      />
      {attempt.data !== undefined && (
        <div data-testid="criar-teste-resposta" className="flex flex-col gap-3 rounded-[20px] bg-[var(--surface2)] p-4">
          {attempt.data.reply === null ? (
            <p className="m-0 text-[var(--text2)]">{t("criar.testeSemChave")}</p>
          ) : (
            <>
              <Markdown text={attempt.data.reply} />
              <span className="text-xs text-[var(--text3)]">
                {[attempt.data.pick?.name ?? "", dollars(attempt.data.costUsd, locale)].filter(Boolean).join(" · ")}
              </span>
            </>
          )}
        </div>
      )}
      <Failure error={attempt.error} />
    </>
  );
}

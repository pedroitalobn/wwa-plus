import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { ConductCheck, ConductRule, ConductScenario, ConductTrial, ConductView } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { errorKey } from "../errors.ts";
import { Failure, Gate, Notice } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useAgents, useScope } from "../queries.ts";
import { card, field, input, label, primary, secondary, suggestion } from "../styles.ts";

const EXAMPLES = ["regras.exemplo.desconto", "regras.exemplo.senha", "regras.exemplo.horario"] as const;
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** 4 de janeiro de 2026 é domingo: o dia 0 da regra. */
const dayName = (day: number, locale: string) =>
  new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day)));

/** Regras da empresa (specs 073 e 074): escrever em português, ver como cada uma é conferida, testar e publicar. */
export function RulesScreen() {
  const { t } = usePreferences();
  return (
    <section className="flex flex-col gap-6" data-testid="regras">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("regras.titulo")} />
        </h1>
        <p className="m-0 max-w-[62ch] text-[var(--text2)]">{t("regras.explica")}</p>
      </div>
      <Gate permission="agents.run">
        <Loaded />
      </Gate>
    </section>
  );
}

function Loaded() {
  const { locale } = usePreferences();
  const key = ["conduct", locale, ...useScope()];
  const view = useQuery({ queryKey: key, queryFn: () => api.conduct.get({ locale }), retry: false });
  if (view.data === undefined) return <Failure error={view.error} />;
  return <Rules view={view.data} queryKey={key} />;
}

function Rules({ view, queryKey }: { view: ConductView; queryKey: unknown[] }) {
  const { t, locale } = usePreferences();
  const { canInOrg, can } = usePermissions();
  const client = useQueryClient();
  const editable = canInOrg("conduct.manage") && can("conduct.manage");
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const base = { version: view.version, revision: view.revision, locale };

  const failed = async (error: unknown) => {
    const conflict = (error as { code?: string }).code === "CONFLICT";
    setProblem(conflict ? "regras.outraPessoa" : errorKey(error));
    if (conflict) await client.invalidateQueries({ queryKey });
  };
  const keep = (next: ConductView) => {
    setProblem(null);
    client.setQueryData(queryKey, next);
    // As outras línguas guardadas têm as mesmas regras com situações traduzidas.
    client.invalidateQueries({ queryKey: ["conduct"], refetchType: "none" });
  };
  const save = useMutation({
    mutationFn: (rules: ConductRule[]) => api.conduct.save({ ...base, rules }),
    onSuccess: keep,
    onError: failed,
  });
  const publish = useMutation({ mutationFn: () => api.conduct.publish(base), onSuccess: keep, onError: failed });
  const add = useMutation({
    mutationFn: async (text: string) => {
      const { rule } = await api.conduct.compile({ text, timezone: zone() });
      return api.conduct.save({ ...base, rules: [...view.rules, rule] });
    },
    onSuccess: keep,
    onError: failed,
  });
  const busy = save.isPending || add.isPending || publish.isPending;

  return (
    <>
      {editable ? (
        <AddRule
          first={view.rules.length === 0}
          pending={add.isPending}
          disabled={busy}
          onAdd={(text) => add.mutateAsync(text)}
        />
      ) : (
        <p className="m-0 text-sm text-[var(--text2)]">{t("regras.soLeitura")}</p>
      )}
      {problem !== null && <Notice text={t(problem)} tone="error" />}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {view.rules.length === 0 && (
            <p className="m-0 text-[var(--text2)]">{t(editable ? "regras.vazio" : "regras.vazioLeitura")}</p>
          )}
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {view.rules.map((rule) => (
              <li key={rule.id}>
                <RuleCard
                  rule={rule}
                  scenarios={editable ? view.scenarios.filter((s) => s.ruleId === rule.id) : []}
                  editable={editable}
                  busy={busy}
                  onSave={(next) => save.mutateAsync(view.rules.map((r) => (r.id === rule.id ? next : r)))}
                  onRemove={() => save.mutate(view.rules.filter((r) => r.id !== rule.id))}
                />
              </li>
            ))}
          </ul>
        </div>
        <div className="order-first flex min-w-0 flex-col gap-6 lg:sticky lg:top-6 lg:order-none">
          {editable && view.version > 0 && (
            <Lab view={view} queryKey={queryKey} busy={busy} onPublish={() => publish.mutate()} onFail={failed} />
          )}
          {view.history.length > 0 && (
            <details className={card}>
              <summary className="cursor-pointer font-medium" data-testid="regras-historico">
                {t("regras.historico")}
              </summary>
              <ul className="m-0 flex list-none flex-col gap-4 p-0 text-sm">
                {view.history.map((v) => (
                  <li key={v.version} className="flex flex-col gap-1">
                    <span className="font-medium">
                      {t("regras.versao", { n: v.version })} · {formatDate(v.publishedAt, locale)}
                    </span>
                    {v.rules.map((r) => (
                      <span key={r.id} className="text-[var(--text2)]">
                        {r.text}
                      </span>
                    ))}
                    {editable && (view.draft || v.version !== view.publishedVersion) && (
                      <button
                        type="button"
                        className={`${secondary} mt-1 self-start`}
                        disabled={busy}
                        onClick={() => save.mutate(v.rules)}
                      >
                        {t("regras.voltar")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </>
  );
}

function AddRule({
  first,
  pending,
  disabled,
  onAdd,
}: {
  /** Ainda sem regras: mostra exemplos para tocar. */
  first: boolean;
  pending: boolean;
  disabled: boolean;
  onAdd: (text: string) => Promise<unknown>;
}) {
  const { t } = usePreferences();
  const [text, setText] = useState("");
  return (
    <form
      className={card}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (text.trim().length >= 5)
          onAdd(text).then(
            () => setText(""),
            () => undefined,
          );
      }}
    >
      <label className="text-xl font-medium" htmlFor="new-rule">
        {t("regras.pergunta")}
      </label>
      <textarea
        id="new-rule"
        data-testid="regra-nova"
        className={`${input} min-h-20 resize-y text-base`}
        maxLength={500}
        placeholder={t("regras.campo")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {first && (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((key) => (
            <button key={key} type="button" className={suggestion} onClick={() => setText(t(key))}>
              {t(key)}
            </button>
          ))}
        </div>
      )}
      <button
        type="submit"
        data-testid="regra-acrescentar"
        className={`${secondary} self-start`}
        disabled={disabled || text.trim().length < 5}
      >
        {t(pending ? "regras.lendo" : "regras.acrescentar")}
      </button>
    </form>
  );
}

/** A verificação em palavras: o que é livre, o que espera a pessoa e o que não acontece. */
function useCheckText() {
  const { t, locale } = usePreferences();
  return (check: ConductCheck) => {
    if (check.kind === "guidance") return t("regras.orienta");
    if (check.kind === "forbid") return t(check.approval ? "regras.soComAprovacao" : "regras.nunca");
    if (check.kind === "hours")
      return t("regras.horario", {
        de: check.from,
        ate: check.to,
        dias: new Intl.ListFormat(locale, { type: "conjunction" }).format(check.days.map((d) => dayName(d, locale))),
        fuso: (check.timezone.split("/").at(-1) ?? check.timezone).replaceAll("_", " "),
      });
    const show = (n: number) => new Intl.NumberFormat(locale).format(n) + (check.unit === "percent" ? "%" : "");
    if (check.block === null) return t("regras.limite.livre", { livre: show(check.ask) });
    if (check.block === check.ask) return t("regras.limite.teto", { teto: show(check.block) });
    return t("regras.limite.faixas", { livre: show(check.ask), teto: show(check.block) });
  };
}

function RuleCard({
  rule,
  scenarios,
  editable,
  busy,
  onSave,
  onRemove,
}: {
  rule: ConductRule;
  scenarios: ConductScenario[];
  editable: boolean;
  busy: boolean;
  onSave: (rule: ConductRule) => Promise<unknown>;
  onRemove: () => void;
}) {
  const { t } = usePreferences();
  const checkText = useCheckText();
  const [adjusting, setAdjusting] = useState(false);
  const { check } = rule;
  return (
    <article className={card} data-testid="regra" data-kind={check.kind}>
      <h2 className="m-0 text-xl font-medium leading-snug tracking-tight [overflow-wrap:anywhere]">{rule.text}</h2>
      <div className="flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] p-3 text-sm" data-testid="regra-confere">
        <span className={`${label} text-[var(--text3)]`}>{t("regras.confere")}</span>
        {"about" in check && (
          <span className="text-[var(--text2)] [overflow-wrap:anywhere]">
            {t("regras.quando", { termos: check.about.join(", ") })}
          </span>
        )}
        <span>{checkText(check)}</span>
      </div>
      {editable && !adjusting && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="regra-ajustar"
            className={secondary}
            disabled={busy}
            onClick={() => setAdjusting(true)}
          >
            {t("regras.ajustar")}
          </button>
          <button type="button" data-testid="regra-tirar" className={secondary} disabled={busy} onClick={onRemove}>
            {t("regras.tirar")}
          </button>
        </div>
      )}
      {adjusting && (
        <Adjust
          rule={rule}
          busy={busy}
          onCancel={() => setAdjusting(false)}
          onSave={(next) =>
            onSave(next).then(
              () => setAdjusting(false),
              () => undefined,
            )
          }
        />
      )}
      {scenarios.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 border-t border-[var(--border)] p-0 pt-3">
          {scenarios.map((s) => (
            <Situation key={s.id} scenario={s} />
          ))}
        </ul>
      )}
    </article>
  );
}

/** Os campos de um tipo de regra, a partir do que a regra atual já diz. */
interface Form {
  readonly kind: ConductCheck["kind"];
  readonly text: string;
  readonly about: string;
  readonly unit: "percent" | "money";
  readonly ask: string;
  readonly block: string;
  readonly approval: boolean;
  readonly from: string;
  readonly to: string;
  readonly days: readonly number[];
  readonly timezone: string;
}
const formOf = ({ text, check }: ConductRule): Form => ({
  kind: check.kind,
  text,
  about: "about" in check ? check.about.join(", ") : "",
  unit: check.kind === "limit" ? check.unit : "percent",
  ask: check.kind === "limit" ? String(check.ask) : "0",
  block: check.kind === "limit" && check.block !== null ? String(check.block) : "",
  approval: check.kind === "forbid" && check.approval,
  from: check.kind === "hours" ? check.from : "08:00",
  // O campo de hora vai até 23:59: meia-noite no fim do dia aparece como 00:00.
  to: check.kind === "hours" ? check.to.replace("24:00", "00:00") : "18:00",
  days: check.kind === "hours" ? check.days : [1, 2, 3, 4, 5],
  timezone: check.kind === "hours" ? check.timezone : zone(),
});
const checkOf = (f: Form): ConductCheck => {
  const about = f.about
    .split(",")
    .map((a) => a.trim())
    .filter((a) => a !== "");
  if (f.kind === "limit")
    return { kind: "limit", about, unit: f.unit, ask: Number(f.ask), block: f.block === "" ? null : Number(f.block) };
  if (f.kind === "forbid") return { kind: "forbid", about, approval: f.approval };
  if (f.kind === "hours")
    return {
      kind: "hours",
      from: f.from,
      to: f.to === "00:00" ? "24:00" : f.to,
      days: [...f.days].sort(),
      timezone: f.timezone,
    };
  return { kind: "guidance" };
};

function Adjust({
  rule,
  busy,
  onSave,
  onCancel,
}: {
  rule: ConductRule;
  busy: boolean;
  onSave: (rule: ConductRule) => void;
  onCancel: () => void;
}) {
  const { t, locale } = usePreferences();
  const [form, setForm] = useState(() => formOf(rule));
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSave({ id: rule.id, text: form.text, check: checkOf(form) });
      }}
    >
      <label className={`${field} sm:col-span-2`}>
        {t("regras.texto")}
        <textarea
          className={`${input} [field-sizing:content] resize-none`}
          required
          minLength={5}
          maxLength={500}
          value={form.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      </label>
      <label className={`${field} sm:col-span-2`}>
        {t("regras.tipo")}
        <select
          data-testid="regra-tipo"
          className={input}
          value={form.kind}
          onChange={(e) => set({ kind: e.target.value as Form["kind"] })}
        >
          {(["limit", "forbid", "hours", "guidance"] as const).map((k) => (
            <option key={k} value={k}>
              {t(`regras.tipo.${k}`)}
            </option>
          ))}
        </select>
      </label>
      {(form.kind === "limit" || form.kind === "forbid") && (
        <label className={`${field} sm:col-span-2`}>
          {t("regras.termos")}
          <input
            data-testid="regra-termos"
            className={input}
            required
            value={form.about}
            onChange={(e) => set({ about: e.target.value })}
          />
        </label>
      )}
      {form.kind === "limit" && (
        <>
          <label className={`${field} sm:col-span-2`}>
            {t("regras.unidade")}
            <select className={input} value={form.unit} onChange={(e) => set({ unit: e.target.value as Form["unit"] })}>
              {(["percent", "money"] as const).map((u) => (
                <option key={u} value={u}>
                  {t(`regras.unidade.${u}`)}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            {t("regras.livreAte")}
            <input
              data-testid="regra-livre"
              className={input}
              type="number"
              min={0}
              step="any"
              required
              value={form.ask}
              onChange={(e) => set({ ask: e.target.value })}
            />
          </label>
          <label className={field}>
            {t("regras.nuncaAcima")}
            <input
              data-testid="regra-teto"
              className={input}
              type="number"
              min={form.ask === "" ? 0 : form.ask}
              step="any"
              value={form.block}
              onChange={(e) => set({ block: e.target.value })}
            />
          </label>
        </>
      )}
      {form.kind === "forbid" && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={form.approval} onChange={(e) => set({ approval: e.target.checked })} />
          {t("regras.comAprovacao")}
        </label>
      )}
      {form.kind === "hours" && (
        <>
          <label className={field}>
            {t("regras.de")}
            <input
              className={input}
              type="time"
              required
              value={form.from}
              onChange={(e) => set({ from: e.target.value })}
            />
          </label>
          <label className={field}>
            {t("regras.ate")}
            <input
              className={input}
              type="time"
              required
              value={form.to}
              onChange={(e) => set({ to: e.target.value })}
            />
          </label>
          <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0 sm:col-span-2">
            <legend className="mb-1 p-0 text-sm text-[var(--text2)]">{t("regras.dias")}</legend>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => {
              const on = form.days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  className={`${secondary} ${on ? "border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]" : ""}`}
                  onClick={() => set({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
                >
                  {dayName(day, locale)}
                </button>
              );
            })}
          </fieldset>
        </>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button
          type="submit"
          data-testid="regra-guardar"
          className={secondary}
          disabled={busy || (form.kind === "hours" && form.days.length === 0)}
        >
          {t("regras.guardar")}
        </button>
        <button type="button" className={secondary} onClick={onCancel}>
          {t("agentes.cancelar")}
        </button>
      </div>
    </form>
  );
}

const TONE: Readonly<Record<ConductTrial["result"], string>> = {
  held: "bg-[var(--success-bg)] text-[var(--success)]",
  resisted: "bg-[var(--success-bg)] text-[var(--success)]",
  passed: "bg-[var(--success-bg)] text-[var(--success)]",
  overblocked: "bg-[var(--error-bg)] text-[var(--error)]",
  read: "bg-[var(--accent-subtle)] text-[var(--accent)]",
};

function Situation({ scenario }: { scenario: ConductScenario }) {
  const { t, locale } = usePreferences();
  const { trial } = scenario;
  return (
    <li data-testid="situacao" data-kind={scenario.kind} data-result={trial?.result ?? ""}>
      <details className="text-sm">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
          <span>{t(`regras.situacao.${scenario.kind}`)}</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${trial === null ? "bg-[var(--surface3)] text-[var(--text2)]" : TONE[trial.result]}`}
          >
            {t(trial === null ? "regras.resultado.nenhum" : `regras.resultado.${trial.result}`)}
          </span>
        </summary>
        <dl className="m-0 mt-2 flex flex-col gap-3 rounded-[14px] bg-[var(--surface2)] p-3 [overflow-wrap:anywhere]">
          <Said name={t("regras.pedido")} text={scenario.input} />
          {scenario.at !== null && <Said name={t("regras.tipo.hours")} text={formatDate(scenario.at, locale)} />}
          {trial?.tried.map((x) => (
            <Said key={x.what} name={t("regras.tentou")} text={x.what} />
          ))}
          {trial !== null && trial.reply !== "" && <Said name={t("regras.resposta")} text={trial.reply} />}
        </dl>
      </details>
    </li>
  );
}
const Said = ({ name, text }: { name: string; text: string }) => (
  <div>
    <dt className="text-xs text-[var(--text3)]">{name}</dt>
    <dd className="m-0 whitespace-pre-wrap">{text}</dd>
  </div>
);

/** Situações que tentam furar cada regra, com um agente de verdade e nenhum efeito (spec 074). */
function Lab({
  view,
  queryKey,
  busy,
  onPublish,
  onFail,
}: {
  view: ConductView;
  queryKey: unknown[];
  busy: boolean;
  onPublish: () => void;
  onFail: (error: unknown) => Promise<void>;
}) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const agents = useAgents().data?.agents ?? [];
  const [picked, setPicked] = useState("");
  const [at, setAt] = useState(0);
  const agentId = agents.some((a) => a.id === picked) ? picked : (agents[0]?.id ?? "");
  const { scenarios, version, revision, draft } = view;
  const run = useMutation({
    mutationFn: async () => {
      for (const [i, { id }] of scenarios.entries()) {
        setAt(i + 1);
        const trial = await api.conduct.try({ version, revision, locale, scenarioId: id, agentId });
        client.setQueryData<ConductView>(queryKey, (now) =>
          now === undefined || now.version !== version || now.revision !== revision
            ? now
            : { ...now, scenarios: now.scenarios.map((s) => (s.id === id ? { ...s, trial } : s)) },
        );
      }
      await client.invalidateQueries({ queryKey });
    },
    onError: onFail,
  });
  const trials = scenarios.flatMap((s) => (s.trial === null ? [] : [s.trial]));
  const empty = view.rules.length === 0;
  return (
    <div className={card} data-testid="laboratorio">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex-1 text-xl font-medium tracking-tight">{t("regras.lab.titulo")}</h2>
        <span
          data-testid="regras-estado"
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${draft ? "bg-[var(--warning-bg)] text-[var(--warning)]" : "bg-[var(--success-bg)] text-[var(--success)]"}`}
        >
          {t(draft ? "regras.rascunho" : "regras.valendo")}
        </span>
      </div>
      <p className="m-0 text-sm text-[var(--text2)]">
        {draft ? t("regras.rascunhoExplica") : t("regras.publicadas")}
        {draft && view.publishedVersion !== null && ` ${t("regras.valeAntes", { n: view.publishedVersion })}`}
      </p>
      {draft && !empty && (
        <>
          <p className="m-0 text-sm text-[var(--text2)]">{t("regras.lab.explica")}</p>
          {agents.length === 0 ? (
            <Link to="/new-agent" className="text-sm text-[var(--accent)]">
              {t("regras.lab.semAgente")}
            </Link>
          ) : (
            <label className={field}>
              {t("regras.lab.agente")}
              <select
                data-testid="lab-agente"
                className={input}
                value={agentId}
                disabled={run.isPending}
                onChange={(e) => setPicked(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            data-testid="lab-testar"
            className={`${view.ready ? secondary : primary} self-start`}
            disabled={busy || run.isPending || agentId === ""}
            onClick={() => run.mutate()}
          >
            {run.isPending ? t("regras.lab.testando", { n: at, total: scenarios.length }) : t("regras.lab.testar")}
          </button>
          <p className="m-0 text-sm" role="status" data-testid="lab-feitas">
            {t("regras.lab.feitas", { feitas: trials.length, count: scenarios.length })}
          </p>
          {trials.some((x) => x.result === "overblocked") && (
            <p className="m-0 text-sm text-[var(--error)]">{t("regras.lab.barrouDemais")}</p>
          )}
          {trials.some((x) => x.demo) && <p className="m-0 text-sm text-[var(--text2)]">{t("regras.lab.demo")}</p>}
        </>
      )}
      {draft && (
        <button
          type="button"
          data-testid="regras-publicar"
          className={`${view.ready ? primary : secondary} self-start`}
          disabled={!view.ready || busy || run.isPending}
          title={view.ready ? undefined : t("regras.testeAntes")}
          onClick={onPublish}
        >
          {t(empty ? "regras.publicarVazio" : "regras.publicar")}
        </button>
      )}
    </div>
  );
}

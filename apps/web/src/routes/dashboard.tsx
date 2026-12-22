import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AREAS, type Area, areaOrDefault, areaSwatch, runState } from "@wwa/agents-render";
import { formatDate, formatNumber, type Locale, type MessageKey } from "@wwa/i18n";
import type { AgentFile, AgentRoutine, AgentRun, InsightsPanel } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { modelName, useModels } from "../queries.ts";
import { useReviewerName } from "../review.tsx";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const segment = "h-8 cursor-pointer rounded-full border-0 px-4 text-sm font-medium";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const th = "px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text3)]";
const td = "px-3 py-2 align-top";

const usd = (micros: number, locale: Locale) =>
  formatNumber(micros / 1_000_000, locale, { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const useScopeKey = () => {
  const s = useSelection();
  return [s.devUserId, s.workspaceId, s.environment];
};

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

function Failure({ error }: { error: unknown }) {
  const { t } = usePreferences();
  if (!error) return null;
  return (
    <p role="alert" className="m-0 text-[var(--error)]">
      {t(errorKey(error))}
    </p>
  );
}

/** Painéis de ROI e consumo (specs 141 e 142): sempre estimativa, separados dos créditos de plataforma. */
export function PanelPage() {
  return (
    <Frame titleKey="painel.titulo" subtitleKey="painel.subtitulo" testId="painel">
      <Panel />
    </Frame>
  );
}

function Panel() {
  const { t, locale } = usePreferences();
  const { can } = usePermissions();
  const [tab, setTab] = useState<"roi" | "consumo">("roi");
  const [days, setDays] = useState(7);
  const scope = useScopeKey();
  const panel = useQuery({
    queryKey: ["insights", days, ...scope],
    queryFn: () => api.insights.panel({ days }),
    retry: false,
    refetchInterval: 3000,
  });
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const nameOf = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  if (panel.error) return <Failure error={panel.error} />;
  if (panel.data === undefined) return null;
  const data = panel.data;
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.spentMicros));
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist">
          {(["roi", "consumo"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tab === v}
              data-testid={`painel-aba-${v}`}
              onClick={() => setTab(v)}
              className={`${segment} ${tab === v ? "bg-[var(--surface1)] text-[var(--text1)] shadow-[var(--shadow-1)]" : "bg-transparent text-[var(--text2)]"}`}
            >
              {t(`painel.aba.${v}` as MessageKey)}
            </button>
          ))}
        </div>
        <select
          aria-label={t("painel.periodo")}
          className={`${input.replace("w-full ", "")} w-44`}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[1, 7, 30, 90].map((d) => (
            <option key={d} value={d}>
              {t("painel.dias", { n: d })}
            </option>
          ))}
        </select>
        <span className="text-sm text-[var(--text3)]">{t("painel.estimativa")}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(
          [
            ["execucoes", formatNumber(data.total.runs, locale)],
            ["entregas", formatNumber(data.total.delivered, locale)],
            ["tokens", formatNumber(data.total.inputTokens + data.total.outputTokens, locale)],
            ["custo", usd(data.total.spentMicros, locale)],
          ] as const
        ).map(([key, value]) => (
          <div
            key={key}
            className="flex flex-col gap-1 rounded-[20px] bg-[var(--surface2)] px-4 py-3"
            data-testid={`painel-total-${key}`}
          >
            <span className="text-2xl font-medium tracking-tight md:text-3xl">{value}</span>
            <span className="text-sm text-[var(--text2)]">{t(`painel.total.${key}` as MessageKey)}</span>
          </div>
        ))}
      </div>
      {tab === "roi" ? (
        <>
          <div className="overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface1)]">
            <table className="w-full border-collapse text-sm" data-testid="painel-roi">
              <thead>
                <tr>
                  {["area", "entregas", "conferir", "falhas", "horas", "valor", "custo", "retorno"].map((c) => (
                    <th key={c} className={th}>
                      {t(`painel.col.${c}` as MessageKey)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.byArea.map((a) => (
                  <tr
                    key={a.area}
                    data-testid="painel-roi-area"
                    data-area={a.area}
                    className="border-t border-[var(--border)]"
                  >
                    <td className={td}>
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="inline-block size-2 rotate-45"
                          style={{ background: areaSwatch(a.area) }}
                        />
                        {t(`area.${a.area}` as MessageKey)}
                      </span>
                    </td>
                    <td className={td}>{formatNumber(a.delivered, locale)}</td>
                    <td className={td}>{formatNumber(a.needsReview, locale)}</td>
                    <td className={td}>{formatNumber(a.failed, locale)}</td>
                    <td className={td} data-testid="painel-roi-horas">
                      {a.hoursSaved === null
                        ? t("painel.semBase")
                        : formatNumber(a.hoursSaved, locale, { maximumFractionDigits: 1 })}
                    </td>
                    <td className={td} data-testid="painel-roi-valor">
                      {a.valueMicros === null ? "" : usd(a.valueMicros, locale)}
                    </td>
                    <td className={td}>{usd(a.spentMicros, locale)}</td>
                    <td className={td} data-testid="painel-roi-retorno">
                      {a.roi === null
                        ? ""
                        : t("painel.vezes", { n: formatNumber(a.roi, locale, { maximumFractionDigits: 0 }) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.byArea.length === 0 && <p className="m-0 px-3 py-2 text-[var(--text2)]">{t("painel.vazio")}</p>}
          </div>
          {can("agents.manage") && <Baseline />}
        </>
      ) : (
        <>
          <ModelUsage data={data} nameOf={nameOf} />
          <h2 className="m-0 text-xl font-medium">{t("painel.porAgente")}</h2>
          <div className="overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface1)]">
            <table className="w-full border-collapse text-sm" data-testid="painel-consumo">
              <thead>
                <tr>
                  {["agente", "area", "execucoes", "tokensEntrada", "tokensSaida", "custo"].map((c) => (
                    <th key={c} className={th}>
                      {t(`painel.col.${c}` as MessageKey)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.byAgent.map((a) => (
                  <tr key={a.agentId} data-testid="painel-consumo-agente" className="border-t border-[var(--border)]">
                    <td className={td}>{nameOf(a.agentId)}</td>
                    <td className={td}>{t(`area.${a.area}` as MessageKey)}</td>
                    <td className={td}>{formatNumber(a.runs, locale)}</td>
                    <td className={td}>{formatNumber(a.inputTokens, locale)}</td>
                    <td className={td}>{formatNumber(a.outputTokens, locale)}</td>
                    <td className={td}>{usd(a.spentMicros, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={card}>
            <h2 className="m-0 text-xl font-medium">{t("painel.porDia")}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.byDay.map((d) => (
                <li key={d.day} className="grid grid-cols-[7rem_1fr_7rem] items-center gap-3 text-sm">
                  <span className="font-mono text-[11px] text-[var(--text3)]">
                    {formatDate(`${d.day}T12:00:00Z`, locale, { dateStyle: "short" })}
                  </span>
                  <span className="h-2 rounded-full bg-[var(--surface3)]">
                    <span
                      className="block h-2 rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.max(2, (d.spentMicros / maxDay) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right">{usd(d.spentMicros, locale)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

const USAGE_COLUMNS = ["custo", "execucoes", "tokensEntrada", "tokensSaida"] as const;

function UsageCells({
  row,
}: {
  row: Pick<InsightsPanel["byModel"][number], "runs" | "inputTokens" | "outputTokens" | "spentMicros">;
}) {
  const { locale } = usePreferences();
  return (
    <>
      <td className={`${td} whitespace-nowrap`}>{usd(row.spentMicros, locale)}</td>
      <td className={td}>{formatNumber(row.runs, locale)}</td>
      <td className={td}>{formatNumber(row.inputTokens, locale)}</td>
      <td className={td}>{formatNumber(row.outputTokens, locale)}</td>
    </>
  );
}

/** Consumo por fornecedor, com a parte de cada agente, e por modelo (spec 142). */
function ModelUsage({ data, nameOf }: { data: InsightsPanel; nameOf: (agentId: string) => string }) {
  const { t, locale } = usePreferences();
  const models = useModels();
  const vendorName = (id: string) => {
    if (id === "simulated") return t("modelos.demonstracao");
    if (id === "unknown") return t("painel.naoRegistrado");
    return models.data?.vendors.find((v) => v.id === id)?.name ?? id;
  };
  const reviewerName = useReviewerName();
  const nameOfModel = (id: string) => {
    if (id.startsWith("simulated/review-")) return reviewerName(id);
    if (id.startsWith("simulated/")) return t("modelos.demonstracao");
    if (id === "unknown") return t("painel.naoRegistrado");
    return modelName(models.data, id) ?? id.split("/").at(-1) ?? id;
  };
  if (data.byVendor.length === 0) return <p className="m-0 text-[var(--text2)]">{t("painel.vazio")}</p>;
  const head = (first: string) => (
    <thead>
      <tr>
        {[first, ...USAGE_COLUMNS].map((c) => (
          <th key={c} className={th}>
            {t(`painel.col.${c}` as MessageKey)}
          </th>
        ))}
      </tr>
    </thead>
  );
  const frame = "overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface1)]";
  return (
    <>
      <h2 className="m-0 text-xl font-medium">{t("painel.porFornecedor")}</h2>
      <div className={frame}>
        <table className="w-full border-collapse text-sm" data-testid="painel-fornecedores">
          {head("fornecedor")}
          {data.byVendor.map((v) => (
            <tbody key={v.vendor} data-testid="painel-fornecedor" data-vendor={v.vendor}>
              <tr className="border-t border-[var(--border)] font-medium">
                <td className={td}>{vendorName(v.vendor)}</td>
                <UsageCells row={v} />
              </tr>
              {v.agents.map((a) => (
                <tr key={a.agentId} data-testid="painel-fornecedor-agente" className="text-[var(--text2)]">
                  <td className={`${td} pl-8`}>{nameOf(a.agentId)}</td>
                  <UsageCells row={a} />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <h2 className="m-0 text-xl font-medium">{t("painel.porModelo")}</h2>
      <div className={frame}>
        <table className="w-full border-collapse text-sm" data-testid="painel-modelos">
          {head("modelo")}
          <tbody>
            {data.byModel.map((m) => {
              const name = nameOfModel(m.model);
              const answered = m.answered === null ? name : nameOfModel(m.answered);
              return (
                <tr
                  key={`${m.model} ${m.answered} ${m.review}`}
                  data-testid="painel-modelo"
                  data-model={m.model}
                  className="border-t border-[var(--border)]"
                >
                  <td className={td}>
                    {name}
                    {m.review && <span className="block text-[var(--text3)]">{t("painel.revisao")}</span>}
                    {answered !== name && (
                      <span className="block text-[var(--text3)]">{t("painel.respondeu", { modelo: answered })}</span>
                    )}
                  </td>
                  <UsageCells row={m} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.reviewers.length > 0 && (
        <>
          <h2 className="m-0 text-xl font-medium">{t("painel.revisores")}</h2>
          <p className="m-0 text-sm text-[var(--text2)]">{t("painel.revisoresDica")}</p>
          <div className={frame}>
            <table className="w-full border-collapse text-sm" data-testid="painel-revisores">
              <thead>
                <tr>
                  {(["modelo", "revisoes", "problemas", "sozinho", "custo"] as const).map((c) => (
                    <th key={c} className={th}>
                      {t(`painel.col.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.reviewers.map((r) => (
                  <tr
                    key={r.model}
                    data-testid="painel-revisor"
                    data-model={r.model}
                    className="border-t border-[var(--border)]"
                  >
                    <td className={td}>{nameOfModel(r.model)}</td>
                    <td className={td}>{formatNumber(r.reviews, locale)}</td>
                    <td className={td}>{formatNumber(r.problems, locale)}</td>
                    <td className={td}>{formatNumber(r.alone, locale)}</td>
                    <td className={`${td} whitespace-nowrap`}>{usd(r.spentMicros, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function Baseline() {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [area, setArea] = useState<Area>("atendimento");
  const [minutes, setMinutes] = useState("");
  const [hourly, setHourly] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api.insights.setBaseline({
        area,
        minutesPerDelivery: Number(minutes),
        hourlyCostUsd: Number(hourly.replace(",", ".")),
      }),
    onSuccess: async () => {
      setMinutes("");
      setHourly("");
      await client.invalidateQueries({ queryKey: ["insights"] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (minutes.trim() !== "" && hourly.trim() !== "") save.mutate();
  };
  return (
    <form onSubmit={submit} className={card} data-testid="painel-base">
      <h2 className="m-0 text-xl font-medium">{t("painel.base.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("painel.base.dica")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} min-w-40`}>
          {t("painel.col.area")}
          <select
            data-testid="base-area"
            className={input}
            value={area}
            onChange={(e) => setArea(areaOrDefault(e.target.value))}
          >
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {t(`area.${a}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        <label className={`${label} w-44`}>
          {t("painel.base.minutos")}
          <input
            data-testid="base-minutos"
            className={input}
            type="number"
            min="1"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <label className={`${label} w-44`}>
          {t("painel.base.hora")}
          <input
            data-testid="base-hora"
            className={input}
            type="number"
            min="0"
            step="any"
            value={hourly}
            onChange={(e) => setHourly(e.target.value)}
          />
        </label>
        <button type="submit" data-testid="base-salvar" className={primary}>
          {t("tabelas.salvar")}
        </button>
      </div>
      <Failure error={save.error} />
    </form>
  );
}

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function scheduleText(
  r: Pick<AgentRoutine, "kind" | "everyHours" | "weekday" | "atTime">,
  t: ReturnType<typeof usePreferences>["t"],
) {
  if (r.kind === "hourly") return t("agenda.cadaHoras", { n: r.everyHours ?? 1 });
  if (r.kind === "weekly")
    return t("agenda.semanal", { dia: t(`agenda.dia.${r.weekday ?? 1}` as MessageKey), hora: r.atTime ?? "" });
  return t("agenda.diaria", { hora: r.atTime ?? "" });
}

/** Nota de uma execução: o fechamento, a saída e o critério (doc 28). */
function note(run: AgentRun, t: ReturnType<typeof usePreferences>["t"]) {
  const state = runState({ id: run.id, status: run.status, closing: run.closing, createdAt: run.createdAt });
  const head = t(`estado.${state}` as MessageKey);
  const body = run.output ?? run.error ?? "";
  return body === "" ? head : `${head}: ${body.slice(0, 160)}`;
}

/** Agenda dos agentes (spec 141): rotinas com a próxima vez e o histórico com a nota de cada execução. */
export function AgendaPage() {
  return (
    <Frame titleKey="agenda.titulo" subtitleKey="agenda.subtitulo" testId="agenda">
      <Agenda />
    </Frame>
  );
}

function Agenda() {
  const { t, locale } = usePreferences();
  const { can } = usePermissions();
  const client = useQueryClient();
  const scope = useScopeKey();
  const view = useQuery({
    queryKey: ["agenda", ...scope],
    queryFn: () => api.agenda.get(),
    retry: false,
    refetchInterval: 2000,
  });
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const nameOf = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  const refresh = () => client.invalidateQueries({ queryKey: ["agenda"] });
  const change = useMutation({
    mutationFn: (v: { id: string; action: "pause" | "resume" | "delete" }) => api.agenda.change(v),
    onSuccess: refresh,
  });
  const runNow = useMutation({ mutationFn: (id: string) => api.agenda.runNow({ id }), onSuccess: refresh });
  if (view.error) return <Failure error={view.error} />;
  if (view.data === undefined) return null;
  const manage = can("agents.manage");
  const byDay = new Map<string, AgentRun[]>();
  for (const r of view.data.runs) {
    const day = formatDate(r.createdAt, locale, { dateStyle: "full" });
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  return (
    <>
      <div className={card}>
        <h2 className="m-0 text-xl font-medium">{t("agenda.rotinas")}</h2>
        {view.data.routines.length === 0 && <p className="m-0 text-[var(--text2)]">{t("agenda.semRotinas")}</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {view.data.routines.map((r) => (
            <li
              key={r.id}
              data-testid="agenda-rotina"
              className="flex flex-wrap items-center gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">
                  {nameOf(r.agentId)} · {r.task}
                </span>
                <span className="text-sm text-[var(--text2)]" data-testid="agenda-quando">
                  {scheduleText(r, t)} ({r.timezone}) ·{" "}
                  {r.paused ? t("agenda.pausada") : t("agenda.proxima", { data: formatDate(r.nextRunAt, locale) })}
                </span>
              </span>
              {manage && (
                <span className="flex gap-2">
                  {/* A passada do Curador se chama na tela do Cérebro, onde estão os sinais. */}
                  {r.purpose === "task" && (
                    <button
                      type="button"
                      data-testid="agenda-rodar"
                      className={secondary}
                      onClick={() => runNow.mutate(r.id)}
                    >
                      {t("agenda.rodarAgora")}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="agenda-pausar"
                    className={secondary}
                    onClick={() => change.mutate({ id: r.id, action: r.paused ? "resume" : "pause" })}
                  >
                    {t(r.paused ? "agenda.retomar" : "agenda.pausar")}
                  </button>
                  <button
                    type="button"
                    data-testid="agenda-apagar"
                    className={secondary}
                    onClick={() => change.mutate({ id: r.id, action: "delete" })}
                  >
                    {t("tabelas.apagar")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        <Failure error={change.error ?? runNow.error} />
      </div>
      {manage && <NewRoutine agents={agents.data?.agents ?? []} onCreated={refresh} />}
      <div className={card}>
        <h2 className="m-0 text-xl font-medium">{t("agenda.historico")}</h2>
        {[...byDay.entries()].map(([day, runs]) => (
          <div key={day} className="flex flex-col gap-2">
            <h3 className="m-0 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text3)]">{day}</h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {runs.map((r) => (
                <li key={r.id} data-testid="agenda-execucao" className="flex flex-col gap-0.5 rounded-[14px] px-3 py-2">
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-[11px] text-[var(--text3)]">
                      {formatDate(r.createdAt, locale, { timeStyle: "short" })}
                    </span>
                    <span className="font-medium">{nameOf(r.agentId)}</span>
                    {r.routineId !== null && (
                      <span
                        className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs"
                        data-testid="agenda-da-rotina"
                      >
                        {t("agenda.daRotina")}
                      </span>
                    )}
                  </span>
                  <span className="text-sm text-[var(--text2)]">{r.input}</span>
                  <span className="text-sm" data-testid="agenda-nota">
                    {note(r, t)}
                  </span>
                  {r.doneWhen !== null && (
                    <span className="text-xs text-[var(--text3)]">
                      {t("agenda.concluidoQuando", { ferramenta: r.doneWhen.tool, texto: r.doneWhen.contains })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function NewRoutine({ agents, onCreated }: { agents: { id: string; name: string }[]; onCreated: () => unknown }) {
  const { t } = usePreferences();
  const [agentId, setAgentId] = useState("");
  const [task, setTask] = useState("");
  const [kind, setKind] = useState<"daily" | "weekly" | "hourly">("daily");
  const [atTime, setAtTime] = useState("08:00");
  const [weekday, setWeekday] = useState(1);
  const [everyHours, setEveryHours] = useState("4");
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const create = useMutation({
    mutationFn: () =>
      api.agenda.create({
        agentId: agentId === "" ? (agents[0]?.id ?? "") : agentId,
        task,
        kind,
        atTime: kind === "hourly" ? null : atTime,
        weekday: kind === "weekly" ? weekday : null,
        everyHours: kind === "hourly" ? Number(everyHours) : null,
        timezone,
      }),
    onSuccess: async () => {
      setTask("");
      await onCreated();
    },
  });
  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        if (task.trim() !== "") create.mutate();
      }}
    >
      <h2 className="m-0 text-xl font-medium">{t("agenda.nova")}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} min-w-48`}>
          {t("memoria.agente")}
          <select
            data-testid="rotina-agente"
            className={input}
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`${label} w-40`}>
          {t("agenda.frequencia")}
          <select
            data-testid="rotina-tipo"
            className={input}
            value={kind}
            onChange={(e) => setKind(e.target.value as "daily" | "weekly" | "hourly")}
          >
            {(["daily", "weekly", "hourly"] as const).map((k) => (
              <option key={k} value={k}>
                {t(`agenda.tipo.${k}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        {kind === "weekly" && (
          <label className={`${label} w-40`}>
            {t("agenda.diaDaSemana")}
            <select className={input} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
              {WEEKDAYS.map((d) => (
                <option key={d} value={d}>
                  {t(`agenda.dia.${d}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "hourly" ? (
          <label className={`${label} w-32`}>
            {t("agenda.horas")}
            <input
              className={input}
              type="number"
              min="1"
              max="168"
              value={everyHours}
              onChange={(e) => setEveryHours(e.target.value)}
            />
          </label>
        ) : (
          <label className={`${label} w-32`}>
            {t("agenda.hora")}
            <input
              data-testid="rotina-hora"
              className={input}
              type="time"
              value={atTime}
              onChange={(e) => setAtTime(e.target.value)}
            />
          </label>
        )}
      </div>
      <label className={label}>
        {t("agenda.tarefa")}
        <input
          data-testid="rotina-tarefa"
          className={input}
          maxLength={2000}
          value={task}
          onChange={(e) => setTask(e.target.value)}
        />
      </label>
      <p className="m-0 text-xs text-[var(--text3)]">{t("agenda.fuso", { fuso: timezone })}</p>
      <button type="submit" data-testid="rotina-criar" className={primary} disabled={agents.length === 0}>
        {t("agenda.criar")}
      </button>
      <Failure error={create.error} />
    </form>
  );
}

const bytes = (n: number, locale: Locale) =>
  n < 1024 ? `${formatNumber(n, locale)} B` : `${formatNumber(n / 1024, locale, { maximumFractionDigits: 1 })} KB`;

/** Biblioteca de arquivos (spec 143): o que os agentes salvaram, com busca, por agente, e o espaço usado. */
export function LibraryPage() {
  return (
    <Frame titleKey="biblioteca.titulo" subtitleKey="biblioteca.subtitulo" testId="biblioteca">
      <Library />
    </Frame>
  );
}

function Library() {
  const { t, locale } = usePreferences();
  const { can } = usePermissions();
  const client = useQueryClient();
  const scope = useScopeKey();
  const [agentId, setAgentId] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const list = useQuery({
    queryKey: ["files", agentId, query, ...scope],
    queryFn: () =>
      api.files.list({ agentId: agentId === "" ? null : agentId, query: query.trim() === "" ? null : query }),
    retry: false,
    refetchInterval: 3000,
  });
  const file = useQuery({
    queryKey: ["file", open],
    queryFn: () => api.files.get({ id: open ?? "" }),
    enabled: open !== null,
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.files.remove({ id }),
    onSuccess: async () => {
      setOpen(null);
      await client.invalidateQueries({ queryKey: ["files"] });
    },
  });
  const nameOf = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  const download = (f: AgentFile & { content: string }) => {
    const url = URL.createObjectURL(new Blob([f.content], { type: `${f.mime};charset=utf-8` }));
    const link = document.createElement("a");
    link.href = url;
    link.download = f.name;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} min-w-48`}>
          {t("memoria.agente")}
          <select
            data-testid="biblioteca-agente"
            className={input}
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            <option value="">{t("memoria.todos")}</option>
            {agents.data?.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className={`${label} flex-1`}>
          {t("memoria.buscar")}
          <input
            data-testid="biblioteca-busca"
            className={input}
            maxLength={200}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {list.data !== undefined && (
          <span className="text-sm text-[var(--text2)]" data-testid="biblioteca-espaco">
            {t("biblioteca.espaco", { total: bytes(list.data.storage.totalBytes, locale) })}
          </span>
        )}
      </div>
      <Failure error={list.error ?? remove.error} />
      {list.data?.files.length === 0 && <Plain text={t("biblioteca.vazio")} />}
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {list.data?.files.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              data-testid="biblioteca-arquivo"
              aria-pressed={open === f.id}
              onClick={() => setOpen(open === f.id ? null : f.id)}
              className={`flex w-full cursor-pointer flex-col gap-1 rounded-[20px] border bg-[var(--surface1)] px-4 py-3 text-left text-[var(--text1)] ${
                open === f.id ? "border-[var(--accent)]" : "border-[var(--border)]"
              }`}
            >
              <span className="truncate font-medium">{f.name}</span>
              <span className="text-xs text-[var(--text2)]">
                {nameOf(f.agentId)} · {bytes(f.sizeBytes, locale)} · {formatDate(f.createdAt, locale)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {file.data !== undefined && open !== null && (
        <div className={card} data-testid="biblioteca-previa">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 flex-1 text-xl font-medium">{file.data.name}</h2>
            <button
              type="button"
              data-testid="biblioteca-baixar"
              className={secondary}
              onClick={() => file.data && download(file.data)}
            >
              {t("biblioteca.baixar")}
            </button>
            {can("agents.manage") && (
              <button
                type="button"
                data-testid="biblioteca-apagar"
                className={secondary}
                onClick={() => remove.mutate(open)}
              >
                {t("tabelas.apagar")}
              </button>
            )}
          </div>
          <pre
            className="m-0 max-h-96 overflow-auto whitespace-pre-wrap rounded-[14px] bg-[var(--surface2)] p-4 text-sm"
            data-testid="biblioteca-conteudo"
          >
            {file.data.content}
          </pre>
        </div>
      )}
      {list.data !== undefined && list.data.storage.byAgent.length > 0 && (
        <div className={card}>
          <h2 className="m-0 text-xl font-medium">{t("biblioteca.armazenamento")}</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {list.data.storage.byAgent.map((s) => (
              <li key={s.agentId} className="flex justify-between">
                <span>{nameOf(s.agentId)}</span>
                <span>{bytes(s.bytes, locale)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

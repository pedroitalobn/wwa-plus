import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { KnowledgeSignal } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type ReactNode, useState } from "react";
import { api } from "../api.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useScope } from "../queries.ts";
import { card, field, human, input, primary, secondary } from "../styles.ts";

const IN_FLIGHT = new Set(["queued", "running", "awaiting_approval"]);
const working = (s: KnowledgeSignal) => s.status === "open" && s.curation !== null && IN_FLIGHT.has(s.curation.status);
const tag =
  "inline-flex shrink-0 items-center rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-medium text-[var(--text2)]";
const quiet =
  "cursor-pointer border-0 bg-transparent p-0 text-sm font-medium text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40";
const RESOLVED = 10;

function useRefresh() {
  const client = useQueryClient();
  return () => Promise.all(["brain", "map", "skills"].map((key) => client.invalidateQueries({ queryKey: [key] })));
}
/** Aqui um conflito é alguém que decidiu antes, ou a página que mudou. */
function SignalError({ error }: { error: unknown }) {
  const { t } = usePreferences();
  if (error === null) return null;
  const key = (error as { code?: unknown }).code === "CONFLICT" ? "sinal.erro.mudou" : errorKey(error);
  return (
    <p role="alert" data-testid="sinal-erro" className="m-0 text-sm text-[var(--error)]">
      {t(key)}
    </p>
  );
}

/** Fábrica de conhecimento (spec 117): o que alguém sinalizou, o que o Curador fez e o que espera uma pessoa. */
export function Signals() {
  const { t, locale } = usePreferences();
  const canManage = usePermissions().can("agents.manage");
  const refresh = useRefresh();
  const [flagging, setFlagging] = useState(false);
  const view = useQuery({
    queryKey: ["brain", "signals", ...useScope()],
    queryFn: () => api.brain.signals(),
    retry: false,
    refetchInterval: (q) => (q.state.data?.signals.some(working) ? 1500 : 30_000),
  });
  const curate = useMutation({ mutationFn: () => api.brain.curate({}), onSuccess: refresh });
  const nightly = useMutation({
    mutationFn: (enabled: boolean) =>
      api.brain.nightly({ enabled, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    onSuccess: refresh,
  });
  if (view.data === undefined) return view.error === null ? null : <SignalError error={view.error} />;
  const { signals, metrics, agents } = view.data;
  const proposed = signals.filter((s) => s.status === "proposed");
  const open = signals.filter((s) => s.status === "open");
  const closed = signals.filter((s) => s.status !== "proposed" && s.status !== "open");
  const idle = open.filter((s) => !working(s)).length;
  const counts = (["proposed", "open", "repeated", "fixed"] as const).filter((k) => metrics[k] > 0);
  return (
    <div className={card} data-testid="sinais">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <h2 className="m-0 text-[22px] font-medium">{t("sinal.titulo")}</h2>
          <p className="m-0 max-w-[62ch] text-sm text-[var(--text2)]">{t("sinal.explica")}</p>
          {counts.length > 0 && (
            <p className="m-0 text-sm text-[var(--text3)]" data-testid="sinais-contagem">
              {counts.map((k) => t(`sinal.conta.${k}` as MessageKey, { n: metrics[k] })).join(" · ")}
            </p>
          )}
        </div>
        {canManage && idle > 0 && (
          <button
            type="button"
            data-testid="sinais-curar"
            className={primary}
            disabled={curate.isPending}
            onClick={() => curate.mutate()}
          >
            {t("sinal.curar")}
          </button>
        )}
      </div>
      <SignalError error={curate.error ?? nightly.error} />
      {proposed.length + open.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0">
          {[...proposed, ...open].map((s) => (
            <SignalRow key={s.id} signal={s} agents={agents} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details>
          <summary data-testid="sinais-resolvidos" className="cursor-pointer text-sm font-medium text-[var(--text2)]">
            {t("sinal.resolvidos", { n: closed.length })}
          </summary>
          <ul className="m-0 flex list-none flex-col p-0 pt-2">
            {closed.slice(0, RESOLVED).map((s) => (
              <SignalRow key={s.id} signal={s} agents={agents} />
            ))}
          </ul>
        </details>
      )}
      {flagging ? (
        <FlagForm onDone={() => setFlagging(false)} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" data-testid="sinais-novo" className={secondary} onClick={() => setFlagging(true)}>
            {t("sinal.novo")}
          </button>
          {canManage && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text2)]">
              <input
                type="checkbox"
                data-testid="sinais-noite"
                className="accent-[var(--accent)]"
                checked={view.data.nightly !== null}
                disabled={nightly.isPending}
                onChange={(e) => nightly.mutate(e.target.checked)}
              />
              <span>
                {view.data.nightly === null
                  ? t("sinal.noite")
                  : t("sinal.noite.ligada", {
                      data: formatDate(view.data.nightly.nextRunAt, locale, { dateStyle: "short", timeStyle: "short" }),
                    })}
              </span>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

/** Um sinal: o que foi dito, o que o Curador concluiu, o antes e o depois, e a decisão quando é da pessoa. */
export function SignalRow({
  signal: s,
  agents,
  onPage = false,
}: {
  signal: KnowledgeSignal;
  agents: readonly { id: string; name: string }[];
  /** Dentro da própria página o nome dela não se repete. */
  onPage?: boolean;
}) {
  const { t, locale } = usePreferences();
  const canManage = usePermissions().can("agents.manage");
  const me = useReach().data?.user.id;
  const refresh = useRefresh();
  const decide = useMutation({
    mutationFn: (decision: "accept" | "dismiss") => api.brain.decide({ id: s.id, decision }),
    onSettled: refresh,
  });
  const undo = useMutation({ mutationFn: () => api.brain.undo({ id: s.id }), onSettled: refresh });
  const busy = decide.isPending || undo.isPending;
  const who =
    s.originKind === "agent"
      ? (agents.find((a) => a.id === s.originId)?.name ?? t("tabelas.por.agent"))
      : t(s.originId === me ? "sinal.por.voce" : "sinal.por.pessoa");
  const state = working(s) ? "working" : s.status === "open" && s.curation !== null ? "stopped" : s.status;
  return (
    <li
      data-testid="sinal"
      data-status={s.status}
      className="flex flex-col gap-2 border-t border-[var(--border)] py-4 first:border-t-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!onPage && (
          <span className="min-w-0 break-words font-medium">
            {s.entityId === null ? (
              s.subject
            ) : (
              <Link
                to="/brain/$id"
                params={{ id: s.entityId }}
                className="text-[var(--text1)] underline decoration-[var(--border-visible)] underline-offset-4"
              >
                {s.subject}
              </Link>
            )}
          </span>
        )}
        <span className={tag} data-testid="sinal-estado">
          {t(`sinal.estado.${state}` as MessageKey)}
        </span>
        {s.times > 1 && <span className="text-sm text-[var(--text3)]">{t("sinal.vezes", { n: s.times })}</span>}
      </div>
      <p className="m-0 break-words">{s.detail}</p>
      {s.evidence !== null && <p className="m-0 break-words text-sm text-[var(--text2)]">{s.evidence}</p>}
      {s.change !== null ? (
        <Change change={s.change} />
      ) : (
        s.suggestion !== null && (
          <p className="m-0 break-words text-sm text-[var(--text2)]">{t("sinal.sugestao", { texto: s.suggestion })}</p>
        )
      )}
      {s.reason !== null && (
        <p className="m-0 break-words text-sm text-[var(--text2)]" data-testid="sinal-motivo">
          {t("sinal.motivo", { texto: s.reason })}
        </p>
      )}
      {s.status === "proposed" && s.hold !== null && (
        <p className="m-0 text-sm font-medium" data-testid="sinal-espera">
          {t(`sinal.espera.${s.hold}` as MessageKey)}
        </p>
      )}
      <span className="text-sm text-[var(--text3)]">
        {who} · {formatDate(s.createdAt, locale)}
      </span>
      {canManage && (s.status === "proposed" || s.status === "open" || s.status === "applied") && (
        <div className="flex flex-wrap gap-2">
          {s.status === "proposed" && (
            <button
              type="button"
              data-testid="sinal-aceitar"
              className={human}
              disabled={busy}
              onClick={() => decide.mutate("accept")}
            >
              {t("sinal.aceitar")}
            </button>
          )}
          {s.status === "applied" ? (
            <button
              type="button"
              data-testid="sinal-desfazer"
              className={secondary}
              disabled={busy}
              onClick={() => undo.mutate()}
            >
              {t("sinal.desfazer")}
            </button>
          ) : (
            <button
              type="button"
              data-testid="sinal-recusar"
              className={secondary}
              disabled={busy}
              onClick={() => decide.mutate("dismiss")}
            >
              {t(s.status === "proposed" ? "mapa.recusar" : "sinal.descartar")}
            </button>
          )}
        </div>
      )}
      <SignalError error={decide.error ?? undo.error} />
    </li>
  );
}

function Change({ change }: { change: NonNullable<KnowledgeSignal["change"]> }) {
  const { t } = usePreferences();
  const line = (key: MessageKey, text: string, body: ReactNode) => (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3" key={text}>
      <dt className="w-16 shrink-0 text-sm text-[var(--text3)]">{t(key)}</dt>
      <dd className="m-0 min-w-0 whitespace-pre-wrap break-words">{body}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-2 rounded-[20px] bg-[var(--surface2)] p-4" data-testid="sinal-mudanca">
      <dl className="m-0 flex flex-col gap-1.5">
        {change.before !== null &&
          line("sinal.antes", change.before, <del className="text-[var(--text2)]">{change.before}</del>)}
        {change.after !== null &&
          line("sinal.depois", change.after, <ins className="font-medium no-underline">{change.after}</ins>)}
      </dl>
      {change.quote !== null && (
        <span className="flex flex-col gap-0.5 text-sm">
          <q className="break-words text-[var(--text2)]">{change.quote}</q>
          <span className="break-words text-[var(--text3)]">
            {t("cerebro.recibo.documento", { nome: change.source ?? "", parte: change.part ?? 1 })}
          </span>
        </span>
      )}
    </div>
  );
}

/** Na página: o fato que nasceu de um sinal diz o que mudou, e a pessoa volta atrás dali mesmo. */
export function Corrected({ signal }: { signal: KnowledgeSignal }) {
  const { t, locale } = usePreferences();
  const canManage = usePermissions().can("agents.manage");
  const undo = useMutation({ mutationFn: () => api.brain.undo({ id: signal.id }), onSettled: useRefresh() });
  const before = signal.change?.before ?? null;
  const by = signal.decidedBy === null ? "curador" : "pessoa";
  return (
    <span className="flex flex-col gap-1 text-sm" data-testid="cerebro-corrigido">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[var(--text2)]">
          {t(`sinal.corrigido.${by}` as MessageKey, { data: formatDate(signal.updatedAt, locale) })}
        </span>
        {canManage && (
          <button
            type="button"
            data-testid="cerebro-desfazer"
            className={quiet}
            disabled={undo.isPending}
            onClick={() => undo.mutate()}
          >
            {t("sinal.desfazer")}
          </button>
        )}
      </span>
      {before !== null && (
        <span className="break-words text-[var(--text2)]">
          {t("sinal.antes")}: <del>{before}</del>
        </span>
      )}
      <SignalError error={undo.error} />
    </span>
  );
}

/** Sinalizar: numa página (com ou sem o fato) ou, sem página, com o assunto escrito. */
export function FlagForm({ page, fact, onDone }: { page?: { id: string }; fact?: string; onDone: () => void }) {
  const { t } = usePreferences();
  const refresh = useRefresh();
  const [problem, setProblem] = useState<KnowledgeSignal["problem"]>(fact === undefined ? "missing" : "wrong");
  const [subject, setSubject] = useState("");
  const [detail, setDetail] = useState("");
  const [suggestion, setSuggestion] = useState(fact ?? "");
  const [evidence, setEvidence] = useState("");
  const flag = useMutation({
    mutationFn: () =>
      api.brain.flag({
        problem,
        subject: page?.id ?? subject,
        // O fato apontado vai junto: é por ele que o Curador acha a linha.
        detail: (fact === undefined ? detail : `"${fact}": ${detail}`).slice(0, 1000),
        evidence,
        suggestion: suggestion.trim() === fact ? "" : suggestion,
      }),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
  });
  return (
    <form
      data-testid="sinal-formulario"
      className="flex flex-col gap-3 rounded-[20px] bg-[var(--surface2)] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        flag.mutate();
      }}
    >
      {page === undefined && (
        <label className={field}>
          {t("sinal.campo.assunto")}
          <input
            data-testid="sinal-assunto"
            className={input}
            required
            maxLength={200}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
      )}
      {fact === undefined && page === undefined && (
        <label className={field}>
          {t("sinal.campo.problema")}
          <select
            data-testid="sinal-problema"
            className={input}
            value={problem}
            onChange={(e) => setProblem(e.target.value === "wrong" ? "wrong" : "missing")}
          >
            <option value="missing">{t("sinal.problema.missing")}</option>
            <option value="wrong">{t("sinal.problema.wrong")}</option>
          </select>
        </label>
      )}
      <label className={field}>
        {t(problem === "wrong" ? "sinal.campo.errado" : "sinal.campo.falta")}
        <textarea
          data-testid="sinal-detalhe"
          className={`${input} min-h-20`}
          required
          maxLength={600}
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
        />
      </label>
      <label className={field}>
        {t("sinal.campo.sugestao")}
        <input
          data-testid="sinal-sugestao"
          className={input}
          maxLength={500}
          value={suggestion}
          onChange={(e) => setSuggestion(e.target.value)}
        />
      </label>
      <label className={field}>
        {t("sinal.campo.evidencia")}
        <input
          data-testid="sinal-evidencia"
          className={input}
          maxLength={500}
          value={evidence}
          onChange={(e) => setEvidence(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" data-testid="sinal-enviar" className={primary} disabled={flag.isPending}>
          {t("sinal.enviar")}
        </button>
        <button type="button" className={secondary} onClick={onDone}>
          {t("sinal.cancelar")}
        </button>
      </div>
      <SignalError error={flag.error} />
    </form>
  );
}

/** Botão discreto que abre o formulário no lugar dele. */
export function Flag({ page, fact }: { page: { id: string }; fact?: string }) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(false);
  if (open) return <FlagForm page={page} {...(fact === undefined ? {} : { fact })} onDone={() => setOpen(false)} />;
  return (
    <button
      type="button"
      data-testid={fact === undefined ? "cerebro-falta" : "cerebro-errado"}
      className={`${quiet} self-start`}
      onClick={() => setOpen(true)}
    >
      {t(fact === undefined ? "sinal.falta" : "sinal.errado")}
    </button>
  );
}

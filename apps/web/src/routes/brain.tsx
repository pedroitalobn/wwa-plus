import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, formatNumber, type MessageKey } from "@wwa/i18n";
import type { BrainAnswer, BrainIssue, BrainOverview, BrainReceipt, BrainSource, KnowledgeSignal } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type DragEvent, type FormEvent, type ReactNode, useState } from "react";
import { api } from "../api.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { Failure, Gate } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useModels, useScope } from "../queries.ts";
import { card, field, human, input, label, primary, secondary } from "../styles.ts";
import { Corrected, Flag, SignalRow, Signals } from "./brain-signals.tsx";

const FILES = ".pdf,.docx,.xlsx,.pptx,.csv,.tsv,.md,.markdown,.txt,.html,.htm";
const tag =
  "inline-flex shrink-0 items-center rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-medium text-[var(--text2)]";
const nameLink = "font-medium text-[var(--text1)] underline decoration-[var(--border-visible)] underline-offset-4";
const IN_FLIGHT = new Set(["queued", "running", "awaiting_approval"]);
const inFlight = (s: BrainSource) => s.readings.some((r) => IN_FLIGHT.has(r.status));

function useBrain() {
  return useQuery({
    queryKey: ["brain", ...useScope()],
    queryFn: () => api.brain.get(),
    retry: false,
    // Só acompanha de perto enquanto alguma fonte está sendo lida.
    refetchInterval: (q) => (q.state.data?.sources.some(inFlight) ? 1500 : 30_000),
  });
}

/** Cérebro da empresa (spec 097): perguntar, enviar documentos, abrir as páginas e ver o que pede atenção. */
export function BrainScreen() {
  const { t } = usePreferences();
  return (
    <section className="flex flex-col gap-6" data-testid="cerebro">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("cerebro.titulo")} />
        </h1>
        <p className="m-0 max-w-[62ch] text-[var(--text2)]">{t("cerebro.explica")}</p>
      </div>
      <Gate permission="agents.run">
        <Overview />
      </Gate>
    </section>
  );
}

function Overview() {
  const brain = useBrain();
  if (brain.error) return <Failure error={brain.error} />;
  if (brain.data === undefined) return null;
  const { sources, pages, health } = brain.data;
  return (
    <>
      {(sources.length > 0 || pages.length > 0) && <Ask />}
      <AddSource first={sources.length === 0} />
      {(sources.length > 0 || pages.length > 0) && <Signals />}
      {sources.length > 0 && <Sources brain={brain.data} />}
      {pages.length > 0 && <Pages pages={pages} />}
      {health.length > 0 && <Health issues={health} />}
    </>
  );
}

function Ask() {
  const { t } = usePreferences();
  const [question, setQuestion] = useState("");
  const ask = useMutation({ mutationFn: () => api.brain.ask({ question }) });
  return (
    <div className={card}>
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (question.trim().length > 1) ask.mutate();
        }}
      >
        <input
          data-testid="cerebro-pergunta"
          aria-label={t("cerebro.perguntar.campo")}
          placeholder={t("cerebro.perguntar.exemplo")}
          className={`${input} min-h-10`}
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" data-testid="cerebro-perguntar" className={primary} disabled={ask.isPending}>
          {t("cerebro.perguntar")}
        </button>
      </form>
      {ask.error && <Failure error={ask.error} />}
      {ask.data !== undefined && <Answer answer={ask.data} />}
    </div>
  );
}

function Answer({ answer }: { answer: BrainAnswer }) {
  const { t, locale } = usePreferences();
  const found = answer.pages.length + answer.passages.length > 0;
  return (
    <div className="flex flex-col gap-4" data-testid="cerebro-resposta" role="status">
      {!found && <p className="m-0">{t("cerebro.resposta.nada")}</p>}
      {answer.pages.map((p) => (
        <div key={p.id} data-testid="cerebro-resposta-pagina" className="flex flex-col gap-2">
          <p className="m-0 flex flex-wrap items-center gap-2">
            <Link to="/brain/$id" params={{ id: p.id }} className={`${nameLink} text-lg`}>
              {p.name}
            </Link>
            <span className={tag}>{t(`mapa.tipo.${p.kind}` as MessageKey)}</span>
            {p.via !== null && (
              <span className="text-sm text-[var(--text3)]">{t("cerebro.resposta.via", { nome: p.via.from })}</span>
            )}
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {p.facts.map((f) => (
              <li key={f.text} className="flex flex-col gap-0.5">
                <span>{f.text}</span>
                {f.sources.length > 0 && (
                  <span className="text-sm text-[var(--text3)]">
                    {[...new Set(f.sources.map((s) => s.name))].join(", ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {answer.passages.map((p) => (
        <figure key={`${p.sourceId}:${p.part}:${p.content}`} className="m-0 flex flex-col gap-1">
          <blockquote className="m-0 line-clamp-6 whitespace-pre-wrap rounded-[14px] bg-[var(--surface2)] p-4 text-sm">
            {p.content}
          </blockquote>
          <figcaption className="text-sm text-[var(--text3)]">{t("cerebro.trecho", { nome: p.source })}</figcaption>
        </figure>
      ))}
      {answer.missing.length > 0 && (
        <p className="m-0 text-sm text-[var(--text2)]" data-testid="cerebro-faltou">
          {t("cerebro.resposta.faltou", { palavras: answer.missing.join(", ") })}
        </p>
      )}
      {found && answer.total > 0 && (
        <p className="m-0 text-sm text-[var(--text3)]">
          {t("cerebro.resposta.lido", {
            lido: formatNumber(answer.read, locale),
            total: formatNumber(answer.total, locale),
          })}
        </p>
      )}
    </div>
  );
}

const WAYS = ["file", "text", "web"] as const;
function AddSource({ first }: { first: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const canScrape = usePermissions().can("web.scrape");
  const demo = useModels().data?.demo === true;
  const [way, setWay] = useState<(typeof WAYS)[number]>("file");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const refresh = () =>
    Promise.all(["brain", "agents", "map"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  // Um por vez: cada arquivo tem o próprio resultado e um ruim não atrapalha os outros.
  const files = useMutation({
    mutationFn: async (list: readonly File[]) => {
      const failed: { name: string; key: MessageKey }[] = [];
      for (const file of list) {
        try {
          await api.brain.addFile({ file });
        } catch (error) {
          failed.push({ name: file.name, key: sourceErrorKey(error) });
        }
        await refresh();
      }
      return failed;
    },
  });
  const paste = useMutation({
    mutationFn: () => api.brain.addText({ name, text }),
    onSuccess: async () => {
      setName("");
      setText("");
      await refresh();
    },
  });
  const web = useMutation({
    mutationFn: () => api.brain.addPage({ url }),
    onSuccess: async () => {
      setUrl("");
      await refresh();
    },
  });
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const list = [...e.dataTransfer.files];
    if (list.length > 0 && !files.isPending) files.mutate(list);
  };
  const error = way === "text" ? paste.error : way === "web" ? web.error : null;
  return (
    <div className={card} data-testid="cerebro-enviar">
      <h2 className="m-0 text-[22px] font-medium">{t(first ? "cerebro.enviar.primeiro" : "cerebro.enviar")}</h2>
      <p className="m-0 max-w-[62ch] text-sm text-[var(--text2)]">{t("cerebro.enviar.explica")}</p>
      {demo && (
        <p
          role="status"
          data-testid="cerebro-demo"
          className="m-0 rounded-[20px] bg-[var(--accent-subtle)] px-4 py-3 text-sm"
        >
          {t("cerebro.demo")}{" "}
          <Link to="/models" className="text-[var(--accent)]">
            {t("nav.modelos")}
          </Link>
        </p>
      )}
      <div className="flex gap-1 self-start rounded-full bg-[var(--surface2)] p-1">
        {WAYS.filter((w) => w !== "web" || canScrape).map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={way === w}
            data-testid={`cerebro-forma-${w}`}
            onClick={() => setWay(w)}
            className={`h-8 cursor-pointer rounded-full border-0 px-4 text-sm font-medium ${way === w ? "bg-[var(--surface1)] text-[var(--text1)] shadow-[var(--shadow-1)]" : "bg-transparent text-[var(--text2)]"}`}
          >
            {t(`cerebro.forma.${w}` as MessageKey)}
          </button>
        ))}
      </div>
      {way === "file" && (
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={drop}
          className="flex cursor-pointer flex-col items-center gap-1 rounded-[20px] border border-dashed border-[var(--border-visible)] px-4 py-8 text-center transition-colors duration-200 focus-within:border-[var(--accent)] hover:bg-[var(--surface2)]"
        >
          <span className="font-medium">
            {t(files.isPending ? "cerebro.arquivo.enviando" : "cerebro.arquivo.escolher")}
          </span>
          <span className="text-sm text-[var(--text2)]">{t("cerebro.arquivo.tipos")}</span>
          <input
            data-testid="cerebro-arquivo"
            type="file"
            multiple
            accept={FILES}
            disabled={files.isPending}
            className="sr-only"
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = "";
              if (list.length > 0) files.mutate(list);
            }}
          />
        </label>
      )}
      {way === "file" &&
        files.data?.map((f) => (
          <p
            key={f.name}
            role="alert"
            data-testid="cerebro-arquivo-erro"
            className="m-0 break-words text-sm text-[var(--error)]"
          >
            {f.name}: {t(f.key)}
          </p>
        ))}
      {way === "text" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            paste.mutate();
          }}
        >
          <label className={field}>
            {t("cerebro.texto.nome")}
            <input
              data-testid="cerebro-texto-nome"
              className={input}
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={field}>
            {t("cerebro.texto.conteudo")}
            <textarea
              data-testid="cerebro-texto"
              className={`${input} min-h-32`}
              required
              maxLength={500_000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button
            type="submit"
            data-testid="cerebro-texto-enviar"
            className={`${secondary} self-start`}
            disabled={paste.isPending}
          >
            {t("cerebro.enviarBotao")}
          </button>
        </form>
      )}
      {way === "web" && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            web.mutate();
          }}
        >
          <label className={`${field} flex-1`}>
            {t("cerebro.web.endereco")}
            <input
              data-testid="cerebro-web"
              type="url"
              className={input}
              required
              maxLength={2048}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <button
            type="submit"
            data-testid="cerebro-web-enviar"
            className={`${secondary} self-start sm:self-auto`}
            disabled={web.isPending}
          >
            {t("cerebro.enviarBotao")}
          </button>
        </form>
      )}
      {error !== null && (
        <p role="alert" className="m-0 text-sm text-[var(--error)]">
          {t(sourceErrorKey(error))}
        </p>
      )}
    </div>
  );
}
/** Aqui um conflito é a mesma fonte enviada de novo, não um nome repetido. */
const sourceErrorKey = (error: unknown): MessageKey =>
  (error as { code?: unknown } | null)?.code === "CONFLICT" ? "cerebro.erro.repetida" : errorKey(error);

function Sources({ brain }: { brain: BrainOverview }) {
  const { t } = usePreferences();
  return (
    <div className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[22px] font-medium">{t("cerebro.fontes")}</h2>
        {brain.curator !== null && (
          <p className="m-0 text-sm text-[var(--text2)]">
            {t("cerebro.curador")}{" "}
            <Link to="/agents/$id" params={{ id: brain.curator.id }} className="text-[var(--accent)]">
              {brain.curator.name}
            </Link>
          </p>
        )}
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {brain.sources.map((s) => (
          <Source key={s.id} source={s} />
        ))}
      </ul>
    </div>
  );
}

function Source({ source }: { source: BrainSource }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const canManage = usePermissions().can("agents.manage");
  const [asking, setAsking] = useState(false);
  const refresh = () => Promise.all(["brain", "map"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const reread = useMutation({ mutationFn: () => api.brain.reread({ id: source.id }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.brain.remove({ id: source.id }), onSuccess: refresh });
  const done = source.readings.filter((r) => r.status === "completed").length;
  const reading = inFlight(source);
  const state = reading ? "lendo" : done === source.parts ? "lida" : "parou";
  return (
    <li
      data-testid="cerebro-fonte"
      data-state={state}
      className="flex flex-col gap-2 border-t border-[var(--border)] py-3 first:border-t-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-56 flex-col">
          <span className="truncate font-medium" title={source.name}>
            {source.name}
          </span>
          <span className="text-sm text-[var(--text3)]">
            {t(`cerebro.forma.${source.kind}` as MessageKey)} · {formatDate(source.createdAt, locale)}
          </span>
        </div>
        <span className={`text-sm ${state === "parou" ? "text-[var(--error)]" : "text-[var(--text2)]"}`}>
          {t(`cerebro.estado.${state}` as MessageKey, { n: done, total: source.parts })}
        </span>
        {canManage && !asking && (
          <div className="flex gap-2">
            {!reading && (
              <button
                type="button"
                data-testid="cerebro-reler"
                className={secondary}
                disabled={reread.isPending}
                onClick={() => reread.mutate()}
              >
                {t("cerebro.reler")}
              </button>
            )}
            <button type="button" data-testid="cerebro-retirar" className={secondary} onClick={() => setAsking(true)}>
              {t("cerebro.retirar")}
            </button>
          </div>
        )}
      </div>
      {asking && (
        <div className="flex flex-wrap items-center gap-2 rounded-[20px] bg-[var(--surface2)] p-4">
          <p className="m-0 flex-1 basis-56 text-sm">{t("cerebro.retirar.explica")}</p>
          <button
            type="button"
            data-testid="cerebro-retirar-confirmar"
            className={human}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("cerebro.retirar.confirmar")}
          </button>
          <button type="button" className={secondary} onClick={() => setAsking(false)}>
            {t("cerebro.retirar.manter")}
          </button>
        </div>
      )}
      {(reread.error ?? remove.error) && <Failure error={reread.error ?? remove.error} />}
    </li>
  );
}

const SHOWN = 30;
function Pages({ pages }: { pages: BrainOverview["pages"] }) {
  const { t } = usePreferences();
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const q = filter.trim().toLowerCase();
  const found = pages
    .filter((p) => q === "" || p.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-[22px] font-medium">{t("cerebro.paginas")}</h2>
        <input
          data-testid="cerebro-filtro"
          aria-label={t("mapa.filtrar")}
          placeholder={t("mapa.filtrar")}
          className={`${input} max-w-64`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <ul className="m-0 grid list-none gap-x-6 p-0 md:grid-cols-2">
        {(all ? found : found.slice(0, SHOWN)).map((p) => (
          <li
            key={p.id}
            data-testid="cerebro-pagina-item"
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border)] py-2.5 sm:flex-nowrap"
          >
            <Link to="/brain/$id" params={{ id: p.id }} className={`${nameLink} min-w-0 max-sm:basis-full sm:truncate`}>
              {p.name}
            </Link>
            <span className={tag}>{t(`mapa.tipo.${p.kind}` as MessageKey)}</span>
            <span className="ml-auto shrink-0 text-sm text-[var(--text3)]">
              {t("cerebro.paginas.contagem", { fatos: p.facts, ligacoes: p.links })}
            </span>
          </li>
        ))}
      </ul>
      {!all && found.length > SHOWN && (
        <button type="button" className={`${secondary} self-start`} onClick={() => setAll(true)}>
          {t("cerebro.paginas.todas", { n: found.length })}
        </button>
      )}
    </div>
  );
}

function Health({ issues }: { issues: BrainIssue[] }) {
  const { t } = usePreferences();
  const page = (p: { id: string; name: string }) => (
    <Link to="/brain/$id" params={{ id: p.id }} className={nameLink}>
      {p.name}
    </Link>
  );
  const row = (i: BrainIssue): ReactNode => {
    switch (i.kind) {
      case "unread":
        return (
          <>
            <span className="font-medium">{i.source.name}</span> {t("cerebro.saude.unread", { n: i.parts })}
          </>
        );
      case "similar":
        return (
          <>
            {page(i.page)} {t("cerebro.saude.e")} {page(i.other)} {t("cerebro.saude.similar")}
          </>
        );
      case "conflict":
        return (
          <>
            {page(i.page)} {t("cerebro.saude.conflict", { campo: i.label, valores: i.values.join(" / ") })}
          </>
        );
      default:
        return (
          <>
            {page(i.page)} {t(`cerebro.saude.${i.kind}` as MessageKey)}
          </>
        );
    }
  };
  return (
    <div className={card} data-testid="cerebro-saude">
      <h2 className="m-0 text-[22px] font-medium">{t("cerebro.saude")}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[var(--text2)]">
        {issues.map((i) => (
          <li key={JSON.stringify(i)} data-testid="cerebro-aviso" data-kind={i.kind}>
            {row(i)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Uma página do Cérebro: o que se sabe, com o recibo de cada afirmação, e com quem se liga. */
export function BrainPageScreen({ id }: { id: string }) {
  return (
    <section className="flex flex-col gap-6" data-testid="cerebro-pagina">
      <Gate permission="agents.run">
        <OnePage id={id} />
      </Gate>
    </section>
  );
}

function OnePage({ id }: { id: string }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const canReview = usePermissions().can("agents.manage");
  const me = useReach().data?.user.id;
  const page = useQuery({
    queryKey: ["brain", "page", id, ...useScope()],
    queryFn: () => api.brain.page({ id }),
    retry: false,
    // Enquanto o Curador resolve um sinal desta página, acompanha de perto.
    refetchInterval: (q) =>
      q.state.data?.signals.some((s) => s.status === "open" && IN_FLIGHT.has(s.curation?.status ?? "")) ? 1500 : false,
  });
  const decide = useMutation({
    mutationFn: (v: { kind: "fact" | "link"; id: string; decision: "accepted" | "rejected" }) => api.map.decide(v),
    onSuccess: () => Promise.all(["brain", "map"].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
  const back = (
    <Link to="/brain" className="self-start text-sm text-[var(--accent)]" data-testid="cerebro-voltar">
      {t("nav.cerebro")}
    </Link>
  );
  if (page.error)
    return (
      <>
        {back}
        <Failure error={page.error} />
      </>
    );
  if (page.data === undefined) return null;
  const { name, kind, facts, links, agents, signals } = page.data;
  const waiting = (["proposed", "open"] as const).flatMap((status) => signals.filter((s) => s.status === status));
  const changed = new Map(
    signals.filter((s) => s.status === "applied").map((s) => [s.change?.newFactId ?? null, s] as const),
  );
  type Item = (typeof facts)[number] | (typeof links)[number];
  const proof = (item: Item) => {
    if (item.receipts.length > 0) return <Receipts receipts={item.receipts} />;
    const who =
      item.sourceKind === "agent"
        ? t("mapa.recibo.agente", {
            nome: agents.find((a) => a.id === item.sourceId)?.name ?? t("tabelas.por.agent"),
          })
        : t(item.sourceId === me ? "mapa.recibo.voce" : "mapa.recibo.pessoa");
    return (
      <span data-testid="cerebro-recibo" className="text-sm text-[var(--text3)]">
        {who} · {formatDate(item.createdAt, locale)}
      </span>
    );
  };
  const review = (target: "fact" | "link", item: Item) =>
    item.status === "proposed" && (
      <span className="flex flex-wrap items-center gap-2">
        <span className={tag}>{t("mapa.proposta")}</span>
        {canReview && (
          <>
            <button
              type="button"
              className={human}
              disabled={decide.isPending}
              onClick={() => decide.mutate({ kind: target, id: item.id, decision: "accepted" })}
            >
              {t("mapa.aceitar")}
            </button>
            <button
              type="button"
              className={secondary}
              disabled={decide.isPending}
              onClick={() => decide.mutate({ kind: target, id: item.id, decision: "rejected" })}
            >
              {t("mapa.recusar")}
            </button>
          </>
        )}
      </span>
    );
  return (
    <>
      {back}
      <div className="flex flex-col gap-2">
        <span className={`${label} text-[var(--text3)]`}>{t(`mapa.tipo.${kind}` as MessageKey)}</span>
        <h1 className="m-0 break-words text-4xl font-medium leading-tight tracking-tight">{name}</h1>
      </div>
      {decide.error && <Failure error={decide.error} />}
      {waiting.length > 0 && (
        <div className={card} data-testid="cerebro-sinais">
          <h2 className="m-0 text-[22px] font-medium">{t("sinal.titulo")}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {waiting.map((s) => (
              <SignalRow key={s.id} signal={s} agents={agents} onPage />
            ))}
          </ul>
        </div>
      )}
      <div className={card}>
        <h2 className="m-0 text-[22px] font-medium">{t("mapa.sabe")}</h2>
        {facts.length === 0 && <p className="m-0 text-[var(--text2)]">{t("mapa.nadaAinda")}</p>}
        <ul className="m-0 flex list-none flex-col p-0">
          {facts.map((f) => (
            <li
              key={f.id}
              data-testid="cerebro-fato"
              className="flex flex-col gap-1.5 border-t border-[var(--border)] py-3 first:border-t-0"
            >
              <span className="break-words">{f.text}</span>
              {proof(f)}
              {changed.has(f.id) && <Corrected signal={changed.get(f.id) as KnowledgeSignal} />}
              {review("fact", f)}
              {f.status === "accepted" && <Flag page={{ id }} fact={f.text} />}
            </li>
          ))}
        </ul>
        <Flag page={{ id }} />
      </div>
      {links.length > 0 && (
        <div className={card}>
          <h2 className="m-0 text-[22px] font-medium">{t("mapa.col.ligacoes")}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {links.map((l) => {
              const other = (
                <Link to="/brain/$id" params={{ id: l.other.id }} className={nameLink}>
                  {l.other.name}
                </Link>
              );
              return (
                <li
                  key={l.id}
                  data-testid="cerebro-ligacao"
                  className="flex flex-col gap-1.5 border-t border-[var(--border)] py-3 first:border-t-0"
                >
                  <span className="break-words">
                    {l.outgoing ? (
                      <>
                        {l.relation} {other}
                      </>
                    ) : (
                      <>
                        {other} {l.relation} {name}
                      </>
                    )}
                  </span>
                  {proof(l)}
                  {review("link", l)}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

function Receipts({ receipts }: { receipts: BrainReceipt[] }) {
  const { t } = usePreferences();
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {receipts.map((r) => (
        <li
          key={`${r.sourceId}:${r.part}:${r.quote}`}
          data-testid="cerebro-recibo"
          className="flex flex-col gap-0.5 rounded-[14px] bg-[var(--surface2)] px-4 py-2 text-sm"
        >
          <q className="break-words text-[var(--text2)]">{r.quote}</q>
          <span className="break-words text-[var(--text3)]">
            {t("cerebro.recibo.documento", { nome: r.source, parte: r.part })}
          </span>
        </li>
      ))}
    </ul>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EXPRESSION_OF_STATE, runState } from "@wwa/agents-render";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { LivingMap, MapEntity, MapFact, MapLink } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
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
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const segment = "h-8 cursor-pointer rounded-full border-0 px-4 text-sm font-medium";
const KINDS = ["cliente", "produto", "contrato", "processo", "pessoa", "fornecedor", "politica"] as const;
type Kind = (typeof KINDS)[number];
/** No canvas: até 30 entidades (as que têm agentes trabalhando primeiro); a Lista mostra todas. */
const CANVAS_MAX = 30;

/** Mapa Vivo (spec 100, doc 25): lentes Conhecimento e Trabalho no mesmo canvas e a visão em lista equivalente. */
export function LivingMapPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <LivingMapView canReview={can("agents.manage")} />;
  return (
    <section className="flex flex-col gap-6" data-testid="mapa">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("mapa.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("mapa.subtitulo")}</p>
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

function LivingMapView({ canReview }: { canReview: boolean }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const map = useQuery({
    queryKey: ["map", selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => api.map.get(),
    retry: false,
    refetchInterval: 2000,
  });
  const [knowledge, setKnowledge] = useState(true);
  const [work, setWork] = useState(true);
  const [view, setView] = useState<"mapa" | "lista">("mapa");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  if (map.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(map.error))}
      </p>
    );
  }
  if (map.data === undefined) return null;
  const data = map.data;
  const q = filter.trim().toLowerCase();
  const entities = data.entities.filter((e) => q === "" || e.name.toLowerCase().includes(q));
  const chosen = data.entities.find((e) => e.id === selected) ?? null;
  const lens = (on: boolean, set: (v: boolean) => void, key: string) => (
    <button
      type="button"
      aria-pressed={on}
      data-testid={`lente-${key}`}
      onClick={() => set(!on)}
      className={`${segment} ${on ? "bg-[var(--surface1)] text-[var(--text1)] shadow-[var(--shadow-1)]" : "bg-transparent text-[var(--text2)]"}`}
    >
      {t(`mapa.lente.${key}` as MessageKey)}
    </button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-[var(--surface2)] p-1">
          {lens(knowledge, setKnowledge, "conhecimento")}
          {lens(work, setWork, "trabalho")}
        </div>
        <div className="flex gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist">
          {(["mapa", "lista"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              data-testid={`mapa-vista-${v}`}
              onClick={() => setView(v)}
              className={`${segment} ${view === v ? "bg-[var(--surface1)] text-[var(--text1)] shadow-[var(--shadow-1)]" : "bg-transparent text-[var(--text2)]"}`}
            >
              {t(`mapa.vista.${v}` as MessageKey)}
            </button>
          ))}
        </div>
        <input
          data-testid="mapa-filtro"
          aria-label={t("mapa.filtrar")}
          placeholder={t("mapa.filtrar")}
          className={`${input} max-w-64`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {data.entities.length === 0 && <Plain text={t("mapa.vazio")} />}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          {view === "mapa" ? (
            <Canvas
              data={data}
              entities={entities}
              knowledge={knowledge}
              work={work}
              selected={selected}
              onSelect={setSelected}
            />
          ) : (
            <List data={data} entities={entities} work={work} onSelect={setSelected} />
          )}
        </div>
        {chosen !== null && (
          <Panel data={data} entity={chosen} canReview={canReview} onClose={() => setSelected(null)} />
        )}
      </div>
      <AddEntity />
    </>
  );
}

const workOf = (data: LivingMap, entityId: string) => data.work.filter((w) => w.entityId === entityId);

function Canvas({
  data,
  entities,
  knowledge,
  work,
  selected,
  onSelect,
}: {
  data: LivingMap;
  entities: MapEntity[];
  knowledge: boolean;
  work: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t } = usePreferences();
  // Quem tem agentes trabalhando vem primeiro; depois a ordem por tipo e nome.
  const shown = [...entities]
    .sort(
      (a, b) =>
        Number(workOf(data, b.id).length > 0) - Number(workOf(data, a.id).length > 0) ||
        KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, CANVAS_MAX)
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
  const pos = new Map(
    shown.map((e, i) => {
      const angle = -Math.PI / 2 + (i / Math.max(1, shown.length)) * Math.PI * 2;
      const r = shown.length === 1 ? 0 : 27;
      return [e.id, { x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle), angle }] as const;
    }),
  );
  const links = knowledge ? data.links.filter((l) => pos.has(l.fromId) && pos.has(l.toId)) : [];
  // Lente Trabalho: cada agente aparece uma vez, perto da primeira entidade em que trabalha.
  const agentsAt = new Map<string, { x: number; y: number; entities: string[]; active: boolean }>();
  if (work) {
    for (const w of data.work) {
      const at = pos.get(w.entityId);
      if (at === undefined) continue;
      const current = agentsAt.get(w.agentId);
      if (current !== undefined) {
        if (!current.entities.includes(w.entityId)) current.entities.push(w.entityId);
        current.active ||= w.active;
        continue;
      }
      const spread = (agentsAt.size % 3) * 0.18 - 0.18;
      agentsAt.set(w.agentId, {
        x: 50 + 41 * Math.cos(at.angle + spread),
        y: 50 + 41 * Math.sin(at.angle + spread),
        entities: [w.entityId],
        active: w.active,
      });
    }
  }
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[680px]" data-testid="mapa-canvas">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        {links.map((l) => {
          const a = pos.get(l.fromId);
          const b = pos.get(l.toId);
          if (a === undefined || b === undefined) return null;
          return (
            <g key={l.id} data-testid="mapa-ligacao" data-status={l.status}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--accent)"
                strokeOpacity={l.status === "proposed" ? 0.45 : 0.8}
                strokeWidth="0.35"
                strokeDasharray={l.status === "proposed" ? "1 1" : undefined}
              />
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 0.8} fontSize="2" textAnchor="middle" fill="var(--text2)">
                {l.relation}
              </text>
            </g>
          );
        })}
        {[...agentsAt.entries()].flatMap(([agentId, at]) =>
          at.entities.map((entityId) => {
            const e = pos.get(entityId);
            if (e === undefined) return null;
            return (
              <line
                key={`${agentId}-${entityId}`}
                data-testid="mapa-trabalho"
                x1={at.x}
                y1={at.y}
                x2={e.x}
                y2={e.y}
                stroke="var(--text3)"
                strokeWidth="0.25"
                strokeDasharray={at.active ? undefined : "0.6 0.8"}
              />
            );
          }),
        )}
      </svg>
      {shown.map((e) => {
        const at = pos.get(e.id);
        if (at === undefined) return null;
        const facts = data.facts.filter((f) => f.entityId === e.id).length;
        return (
          <button
            key={e.id}
            type="button"
            data-testid="mapa-entidade"
            data-entity={e.id}
            aria-pressed={selected === e.id}
            onClick={() => onSelect(selected === e.id ? null : e.id)}
            className={`-translate-x-1/2 -translate-y-1/2 absolute flex max-w-32 cursor-pointer flex-col items-center gap-0.5 rounded-[14px] border bg-[var(--surface1)] px-2 py-1 text-[var(--text1)] ${
              selected === e.id ? "border-[var(--accent)]" : "border-[var(--border-visible)]"
            }`}
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          >
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text3)]">
              {t(`mapa.tipo.${e.kind}` as MessageKey)}
            </span>
            <span className="max-w-28 truncate text-xs font-medium">{e.name}</span>
            {knowledge && facts > 0 && (
              <span className="text-[10px] text-[var(--text2)]">{t("mapa.fatos", { n: facts })}</span>
            )}
          </button>
        );
      })}
      {[...agentsAt.entries()].map(([agentId, at]) => {
        const agent = data.agents.find((a) => a.id === agentId);
        if (agent === undefined) return null;
        return (
          <div
            key={agentId}
            data-testid="mapa-agente"
            data-agent={agentId}
            className="-translate-x-1/2 -translate-y-1/2 pointer-events-none absolute flex flex-col items-center"
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          >
            <AgentAvatar
              area={agent.area}
              expression={at.active ? "trabalhando" : "em_pausa"}
              label={agent.name}
              size={40}
              still
            />
            <span className="max-w-24 truncate text-[10px] text-[var(--text2)]">{agent.name}</span>
          </div>
        );
      })}
    </div>
  );
}

function List({
  data,
  entities,
  work,
  onSelect,
}: {
  data: LivingMap;
  entities: MapEntity[];
  work: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = usePreferences();
  const th = "px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text3)]";
  const cols = ["entidade", "tipo", "fatos", "ligacoes", ...(work ? ["agentes"] : [])];
  return (
    <div className="overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface1)]">
      <table className="w-full border-collapse text-sm" data-testid="mapa-lista">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} className={th}>
                {t(`mapa.col.${c}` as MessageKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entities.map((e) => {
            const names = [
              ...new Set(workOf(data, e.id).map((w) => data.agents.find((a) => a.id === w.agentId)?.name)),
            ];
            return (
              <tr key={e.id} data-testid="mapa-lista-entidade" className="border-t border-[var(--border)]">
                <td className="px-3 py-2">
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 font-medium text-[var(--text1)]"
                    onClick={() => onSelect(e.id)}
                  >
                    {e.name}
                  </button>
                </td>
                <td className="px-3 py-2">{t(`mapa.tipo.${e.kind}` as MessageKey)}</td>
                <td className="px-3 py-2">{data.facts.filter((f) => f.entityId === e.id).length}</td>
                <td className="px-3 py-2">{data.links.filter((l) => l.fromId === e.id || l.toId === e.id).length}</td>
                {work && (
                  <td className="px-3 py-2" data-testid="mapa-lista-agentes">
                    {names.join(", ")}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Receipt({ item, data }: { item: MapFact | MapLink; data: LivingMap }) {
  const { t, locale } = usePreferences();
  const me = useReach().data?.user.id;
  const who =
    item.sourceKind === "document"
      ? t("mapa.recibo.documento")
      : item.sourceKind === "agent"
        ? t("mapa.recibo.agente", {
            nome: data.agents.find((a) => a.id === item.sourceId)?.name ?? t("tabelas.por.agent"),
          })
        : item.sourceId === me
          ? t("mapa.recibo.voce")
          : t("mapa.recibo.pessoa");
  return (
    <span className="font-mono text-[11px] text-[var(--text3)]" data-testid="mapa-recibo">
      {who} · {formatDate(item.createdAt, locale)}
    </span>
  );
}

function Panel({
  data,
  entity,
  canReview,
  onClose,
}: {
  data: LivingMap;
  entity: MapEntity;
  canReview: boolean;
  onClose: () => void;
}) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["map"] });
  const decide = useMutation({
    mutationFn: (v: { kind: "fact" | "link"; id: string; decision: "accepted" | "rejected" }) => api.map.decide(v),
    onSuccess: refresh,
  });
  const [relation, setRelation] = useState("");
  const [target, setTarget] = useState("");
  const link = useMutation({
    mutationFn: () => api.map.addLink({ fromId: entity.id, relation, toId: target }),
    onSuccess: async () => {
      setRelation("");
      setTarget("");
      await refresh();
    },
  });
  const facts = data.facts.filter((f) => f.entityId === entity.id);
  const links = data.links.filter((l) => l.fromId === entity.id || l.toId === entity.id);
  const nameOf = (id: string) => data.entities.find((e) => e.id === id)?.name ?? "";
  const work = workOf(data, entity.id);
  const review = (kind: "fact" | "link", item: MapFact | MapLink) =>
    item.status === "proposed" && (
      <span className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[var(--accent-subtle)] px-2 py-0.5 text-xs text-[var(--accent)]">
          {t("mapa.proposta")}
        </span>
        {canReview && (
          <>
            <button
              type="button"
              data-testid="mapa-aceitar"
              className={secondary}
              onClick={() => decide.mutate({ kind, id: item.id, decision: "accepted" })}
            >
              {t("mapa.aceitar")}
            </button>
            <button
              type="button"
              data-testid="mapa-recusar"
              className={secondary}
              onClick={() => decide.mutate({ kind, id: item.id, decision: "rejected" })}
            >
              {t("mapa.recusar")}
            </button>
          </>
        )}
      </span>
    );
  return (
    <aside className={`${card} lg:w-96`} data-testid="mapa-painel">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text3)]">
            {t(`mapa.tipo.${entity.kind}` as MessageKey)}
          </span>
          <span className="text-xl font-medium">{entity.name}</span>
        </div>
        <button type="button" className={secondary} onClick={onClose}>
          {t("aoVivo.painel.fechar")}
        </button>
      </div>
      <h3 className="m-0 text-base font-medium">{t("mapa.sabe")}</h3>
      {facts.length === 0 && links.length === 0 && (
        <p className="m-0 text-sm text-[var(--text2)]">{t("mapa.nadaAinda")}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {facts.map((f) => (
          <li key={f.id} data-testid="mapa-fato" data-status={f.status} className="flex flex-col gap-1">
            <span>{f.text}</span>
            <Receipt item={f} data={data} />
            {review("fact", f)}
          </li>
        ))}
        {links.map((l) => (
          <li key={l.id} data-testid="mapa-painel-ligacao" data-status={l.status} className="flex flex-col gap-1">
            <span>
              {nameOf(l.fromId)} · {l.relation} · {nameOf(l.toId)}
            </span>
            <Receipt item={l} data={data} />
            {review("link", l)}
          </li>
        ))}
      </ul>
      <h3 className="m-0 text-base font-medium">{t("mapa.trabalham")}</h3>
      {work.length === 0 && <p className="m-0 text-sm text-[var(--text2)]">{t("mapa.ninguem")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {work.map((w) => {
          const agent = data.agents.find((a) => a.id === w.agentId);
          const state = runState({ id: w.runId, status: w.status, closing: null, createdAt: "" });
          const label = t(`estado.${state}` as MessageKey);
          return (
            <li key={w.runId} data-testid="mapa-painel-agente" className="flex items-center gap-2">
              {agent !== undefined && (
                <AgentAvatar
                  area={agent.area}
                  expression={EXPRESSION_OF_STATE[state]}
                  label={t("agentes.avatar", { nome: agent.name, estado: label })}
                  size={40}
                  still
                />
              )}
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {agent?.name} · {label}
                </span>
                <span className="truncate text-xs text-[var(--text2)]">{w.task}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (relation.trim() !== "" && target !== "") link.mutate();
        }}
      >
        <input
          data-testid="mapa-relacao"
          aria-label={t("mapa.relacao")}
          placeholder={t("mapa.relacao")}
          className={`${input} flex-1`}
          maxLength={80}
          value={relation}
          onChange={(e) => setRelation(e.target.value)}
        />
        <select
          data-testid="mapa-alvo"
          aria-label={t("mapa.alvo")}
          className={`${input} flex-1`}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="" />
          {data.entities
            .filter((e) => e.id !== entity.id)
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
        </select>
        <button type="submit" data-testid="mapa-ligar" className={secondary}>
          {t("mapa.ligar")}
        </button>
      </form>
      {(decide.error ?? link.error) && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(decide.error ?? link.error))}
        </p>
      )}
    </aside>
  );
}

function AddEntity() {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [kind, setKind] = useState<Kind>("cliente");
  const [name, setName] = useState("");
  const [fact, setFact] = useState("");
  const add = useMutation({
    mutationFn: () => api.map.addEntity({ kind, name, fact: fact.trim() === "" ? null : fact }),
    onSuccess: async () => {
      setName("");
      setFact("");
      await client.invalidateQueries({ queryKey: ["map"] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "") add.mutate();
  };
  return (
    <form onSubmit={submit} className={card}>
      <h2 className="m-0 text-xl font-medium">{t("mapa.adicionar")}</h2>
      <div className="flex flex-wrap gap-2">
        <select
          data-testid="mapa-novo-tipo"
          aria-label={t("mapa.col.tipo")}
          className={`${input} w-40`}
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`mapa.tipo.${k}` as MessageKey)}
            </option>
          ))}
        </select>
        <input
          data-testid="mapa-novo-nome"
          aria-label={t("mapa.col.entidade")}
          placeholder={t("mapa.col.entidade")}
          className={`${input} flex-1`}
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <input
        data-testid="mapa-novo-fato"
        aria-label={t("mapa.fato")}
        placeholder={t("mapa.fato")}
        className={input}
        maxLength={500}
        value={fact}
        onChange={(e) => setFact(e.target.value)}
      />
      <button type="submit" data-testid="mapa-novo-salvar" className={primary} disabled={add.isPending}>
        {t("mapa.salvar")}
      </button>
      {add.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(add.error))}
        </p>
      )}
    </form>
  );
}

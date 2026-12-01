import { useQuery } from "@tanstack/react-query";
import { AREAS, areaSwatch, EXPRESSION_OF_STATE, runState } from "@wwa/agents-render";
import { formatNumber, type MessageKey } from "@wwa/i18n";
import type { LiveAgent, LiveEdge, LiveTeam } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useEffect, useRef, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const segment = "h-8 cursor-pointer rounded-full border-0 px-4 text-sm font-medium";
const ghost =
  "h-9 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-4 text-sm text-[var(--text1)]";

type View = "orbita" | "lista";

/** Estado do agente (spec 119) a partir do que a projeção diz. */
const stateOf = (a: LiveAgent) =>
  a.status === null ? "em_pausa" : runState({ id: a.agentId, status: a.status, closing: a.closing, createdAt: "" });

const minutesSince = (iso: string | null, now: string) =>
  iso === null ? null : Math.max(0, Math.floor((Date.parse(now) - Date.parse(iso)) / 60_000));

/**
 * Time ao vivo (spec 125, doc 32): Órbita e Lista dos mesmos dados, painel lateral comum e modo TV. Só evento real se mexe: um losango
 * viaja por uma linha quando o último evento dela muda.
 */
export function LiveTeamPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  const [tv, setTv] = useState(false);
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (tv || (!can("agents.run") && can("live.tv")))
    body = <TvMode onExit={can("agents.run") ? () => setTv(false) : null} />;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Live canTv={can("live.tv")} onTv={() => setTv(true)} />;
  return (
    <section className="flex flex-col gap-6" data-testid="ao-vivo">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("aoVivo.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("aoVivo.subtitulo")}</p>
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

function useLive(tv: boolean) {
  const selection = useSelection();
  return useQuery({
    queryKey: ["live", tv, selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => (tv ? api.live.tv() : api.live.team()),
    retry: false,
    refetchInterval: 1500,
  });
}

function Live({ canTv, onTv }: { canTv: boolean; onTv: () => void }) {
  const { t } = usePreferences();
  const live = useLive(false);
  const [view, setView] = useState<View>("orbita");
  const [selected, setSelected] = useState<string | null>(null);
  if (live.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(live.error))}
      </p>
    );
  }
  if (live.data === undefined) return null;
  const data = live.data;
  const chosen = data.agents.find((a) => a.agentId === selected) ?? null;
  return (
    <>
      <Indicators data={data} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist">
          {(["orbita", "lista"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              data-testid={`vista-${v}`}
              className={`${segment} ${view === v ? "bg-[var(--surface1)] text-[var(--text1)] shadow-[var(--shadow-1)]" : "bg-transparent text-[var(--text2)]"}`}
              onClick={() => setView(v)}
            >
              {t(`aoVivo.${v}` as MessageKey)}
            </button>
          ))}
        </div>
        <span className="text-sm text-[var(--text3)]">{t("aoVivo.janela", { n: data.windowMinutes })}</span>
        {canTv && (
          <button type="button" data-testid="modo-tv" className={`${ghost} ml-auto`} onClick={onTv}>
            {t("aoVivo.tv")}
          </button>
        )}
      </div>
      {data.agents.length === 0 ? (
        <Plain text={t("aoVivo.vazio")} />
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            {view === "orbita" ? (
              <Orbit data={data} selected={selected} onSelect={setSelected} />
            ) : (
              <List data={data} selected={selected} onSelect={setSelected} />
            )}
          </div>
          {chosen !== null && <Panel data={data} agent={chosen} onClose={() => setSelected(null)} />}
        </div>
      )}
    </>
  );
}

function Indicators({ data, big = false }: { data: LiveTeam; big?: boolean }) {
  const { t, locale } = usePreferences();
  const items = [
    ["tarefasHora", data.indicators.tasksLastHour],
    ["ativos", data.indicators.active],
    ["aprovacoes", data.indicators.waitingApprovals],
    ["bloqueados", data.indicators.blocked],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map(([key, value]) => (
        <div
          key={key}
          className="flex flex-col gap-1 rounded-[20px] bg-[var(--surface2)] px-4 py-3"
          data-testid={`ind-${key}`}
        >
          <span className={`${big ? "text-5xl" : "text-3xl"} font-medium tracking-tight`}>
            {formatNumber(value, locale)}
          </span>
          <span className="text-sm text-[var(--text2)]">{t(`aoVivo.ind.${key}` as MessageKey)}</span>
        </div>
      ))}
    </div>
  );
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Posições na Órbita (0–100): o Chefe no centro, as áreas em órbita, as pessoas na borda. */
/** Na Órbita: todos até 12; acima disso, só quem tem algo acontecendo (até 20). A Lista mostra todos. */
const ORBIT_ALL = 12;
const ORBIT_MAX = 20;
function orbitAgents(data: LiveTeam) {
  if (data.agents.length <= ORBIT_ALL) return data.agents;
  const linked = new Set(data.edges.flatMap((e) => [e.from.id, e.to.id]));
  return data.agents.filter((a) => a.active > 0 || a.waiting > 0 || linked.has(a.agentId)).slice(0, ORBIT_MAX);
}

function layout(data: LiveTeam, agents: readonly LiveAgent[]) {
  const pos = new Map<string, Point>();
  const center = agents.filter((a) => a.area === "chefe");
  const ring = agents
    .filter((a) => a.area !== "chefe")
    .sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area) || a.name.localeCompare(b.name));
  center.forEach((a, i) => {
    const angle = (i / Math.max(1, center.length)) * Math.PI * 2;
    const r = center.length === 1 ? 0 : Math.min(14, 6 + center.length * 2);
    pos.set(`agent:${a.agentId}`, { x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) });
  });
  const inner = ring.slice(0, 10);
  const outer = ring.slice(10);
  for (const [list, r] of [
    [inner, 28],
    [outer, 39],
  ] as const) {
    list.forEach((a, i) => {
      const angle = -Math.PI / 2 + (i / list.length) * Math.PI * 2;
      pos.set(`agent:${a.agentId}`, { x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) });
    });
  }
  data.people.forEach((p, i) => {
    const angle = Math.PI / 2 + ((i + 0.5) / data.people.length - 0.5) * Math.PI * 0.9;
    pos.set(`person:${p.userId}`, { x: 50 + 47 * Math.cos(angle) * 0.98, y: 50 + 47 * Math.sin(angle) });
  });
  return pos;
}

const edgeKey = (e: LiveEdge) => `${e.kind}|${e.from.kind}:${e.from.id}|${e.to.kind}:${e.to.id}`;

/** Linhas que tiveram um evento novo desde a última leitura: o losango viaja só nelas. */
function usePulses(edges: readonly LiveEdge[]) {
  const last = useRef<Map<string, string> | null>(null);
  const [pulses, setPulses] = useState<string[]>([]);
  useEffect(() => {
    const previous = last.current;
    const next = new Map(edges.map((e) => [edgeKey(e), e.lastAt]));
    last.current = next;
    if (previous === null) return;
    const fresh = edges.filter((e) => previous.get(edgeKey(e)) !== e.lastAt).map((e) => `${edgeKey(e)}@${e.lastAt}`);
    if (fresh.length === 0) return;
    setPulses((p) => [...p, ...fresh]);
    const timer = setTimeout(() => setPulses((p) => p.filter((k) => !fresh.includes(k))), 1600);
    return () => clearTimeout(timer);
  }, [edges]);
  return pulses;
}

function Orbit({
  data,
  selected,
  onSelect,
  tv = false,
}: {
  data: LiveTeam;
  selected: string | null;
  onSelect: (id: string | null) => void;
  tv?: boolean;
}) {
  const { t } = usePreferences();
  const shown = orbitAgents(data);
  const resting = data.agents.length - shown.length;
  const pos = layout(data, shown);
  const pulses = usePulses(data.edges);
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const nodeSize = shown.length > ORBIT_ALL ? 52 : 68;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[680px]" data-testid="orbita">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        {[28, 39].map((r) => (
          <circle
            key={r}
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="var(--border-visible)"
            strokeWidth="0.15"
            strokeDasharray="0.4 1.2"
          />
        ))}
        {data.edges.map((e) => {
          const a = pos.get(`${e.from.kind}:${e.from.id}`);
          const b = pos.get(`${e.to.kind}:${e.to.id}`);
          if (a === undefined || b === undefined) return null;
          const key = edgeKey(e);
          // Curva leve para separar ida (delegação) e volta (entrega).
          const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.12;
          const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.12;
          const d = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
          const human = e.kind === "approval";
          const width = Math.min(1.4, 0.25 + 0.12 * e.count + 0.2 * e.queue) + (e.bottleneck ? 0.5 : 0);
          const pulse = pulses.find((p) => p.startsWith(`${key}@`));
          return (
            <g key={key} data-testid="live-edge" data-kind={e.kind} data-from={e.from.id} data-to={e.to.id}>
              <path
                id={`edge-${key}`}
                d={d}
                fill="none"
                stroke={human ? "var(--human)" : "var(--accent)"}
                strokeOpacity={human || e.queue > 0 ? 0.9 : 0.55}
                strokeWidth={width}
                strokeLinecap="round"
              />
              {pulse !== undefined && !reduced && (
                <path
                  key={pulse}
                  d="M 0 -1.3 L 0.9 0 L 0 1.3 L -0.9 0 Z"
                  fill={human ? "var(--human)" : "var(--accent)"}
                >
                  <animateMotion dur="1.4s" repeatCount="1" fill="freeze" path={d} />
                </path>
              )}
              {e.bottleneck && (
                <text x={mx} y={my} fontSize="2.2" textAnchor="middle" fill="var(--warning)" data-testid="gargalo">
                  {t("aoVivo.fila", {
                    n: e.queue,
                    min: minutesSince(e.oldestWaitingAt, data.at) ?? 0,
                  })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {data.people.map((p) => {
        const at = pos.get(`person:${p.userId}`);
        if (at === undefined) return null;
        return (
          <div
            key={p.userId}
            data-testid="live-pessoa"
            className="-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center gap-1"
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          >
            <span
              className="flex size-10 items-center justify-center rounded-full bg-[var(--surface3)] pb-1 text-sm font-medium [clip-path:inset(0_0_19%_0)]"
              aria-hidden="true"
            >
              {data.redacted
                ? p.name
                : p.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0] ?? "")
                    .join("")}
            </span>
            <span className="text-xs text-[var(--text2)]">{p.name}</span>
          </div>
        );
      })}
      {resting > 0 && (
        <span className="absolute top-0 left-0 text-xs text-[var(--text3)]" data-testid="orbita-descansando">
          {t("aoVivo.descansando", { n: resting })}
        </span>
      )}
      {shown.map((a) => {
        const at = pos.get(`agent:${a.agentId}`);
        if (at === undefined) return null;
        const state = stateOf(a);
        const label = t(`estado.${state}` as MessageKey);
        const blocked = state === "bloqueado" || state === "precisa_de_voce";
        return (
          <button
            key={a.agentId}
            type="button"
            data-testid="live-agente"
            data-agent={a.agentId}
            data-state={state}
            aria-pressed={selected === a.agentId}
            disabled={tv}
            onClick={() => onSelect(selected === a.agentId ? null : a.agentId)}
            className={`-translate-x-1/2 -translate-y-1/2 absolute flex cursor-pointer flex-col items-center rounded-[20px] border bg-transparent px-1 pb-1 text-[var(--text1)] disabled:cursor-default ${
              selected === a.agentId
                ? "border-[var(--accent)]"
                : blocked
                  ? "border-[var(--error)]"
                  : "border-transparent"
            }`}
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          >
            <AgentAvatar
              area={a.area}
              expression={EXPRESSION_OF_STATE[state]}
              label={t("agentes.avatar", { nome: a.name, estado: label })}
              size={nodeSize}
              still={shown.length > ORBIT_ALL}
            />
            <span className="max-w-24 truncate text-xs font-medium">{a.name}</span>
            <span className="text-[11px] text-[var(--text2)]">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Nomes de quem troca com o agente (pela ponta oposta de cada linha). */
function partners(data: LiveTeam, agentId: string) {
  const names = new Set<string>();
  for (const e of data.edges) {
    const other = e.from.id === agentId ? e.to : e.to.id === agentId ? e.from : null;
    if (other === null) continue;
    const name =
      other.kind === "agent"
        ? data.agents.find((a) => a.agentId === other.id)?.name
        : data.people.find((p) => p.userId === other.id)?.name;
    if (name !== undefined) names.add(name);
  }
  return [...names];
}

function waitingFor(data: LiveTeam, a: LiveAgent, t: ReturnType<typeof usePreferences>["t"]) {
  const approval = data.edges.find((e) => e.kind === "approval" && e.from.id === a.agentId && e.queue > 0);
  if (approval !== undefined) {
    const person = data.people.find((p) => p.userId === approval.to.id)?.name ?? t("aoVivo.pessoa");
    return t("aoVivo.espera.aprovacao", { nome: person });
  }
  const queued = data.edges.filter((e) => e.to.id === a.agentId && e.queue > 0).reduce((n, e) => n + e.queue, 0);
  if (queued > 0) return t("aoVivo.espera.fila", { n: queued });
  return t("aoVivo.espera.nada");
}

function List({
  data,
  selected,
  onSelect,
}: {
  data: LiveTeam;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t } = usePreferences();
  const th = "px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text3)]";
  const td = "px-3 py-2 align-top";
  return (
    <div className="overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface1)]">
      <table className="w-full border-collapse text-sm" data-testid="lista">
        <thead>
          <tr>
            {(["agente", "estado", "tarefa", "troca", "tempo", "espera"] as const).map((c) => (
              <th key={c} className={th}>
                {t(`aoVivo.col.${c}` as MessageKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.agents.map((a) => {
            const state = stateOf(a);
            const minutes = minutesSince(a.since, data.at);
            return (
              <tr
                key={a.agentId}
                data-testid="lista-agente"
                data-agent={a.agentId}
                className={`border-t border-[var(--border)] ${selected === a.agentId ? "bg-[var(--surface2)]" : ""}`}
              >
                <td className={td}>
                  <button
                    type="button"
                    className="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-medium text-[var(--text1)]"
                    onClick={() => onSelect(selected === a.agentId ? null : a.agentId)}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block size-2 rotate-45"
                      style={{ background: areaSwatch(a.area) }}
                    />
                    {a.name}
                  </button>
                </td>
                <td className={td} data-testid="lista-estado">
                  {t(`estado.${state}` as MessageKey)}
                </td>
                <td className={`${td} text-[var(--text2)]`}>{a.task ?? t("aoVivo.semTarefa")}</td>
                <td className={td} data-testid="lista-troca">
                  {partners(data, a.agentId).join(", ")}
                </td>
                <td className={`${td} font-mono text-[11px] text-[var(--text2)]`}>
                  {minutes === null ? "" : t("aoVivo.ha", { n: minutes })}
                </td>
                <td className={td} data-testid="lista-espera">
                  {waitingFor(data, a, t)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Panel({ data, agent, onClose }: { data: LiveTeam; agent: LiveAgent; onClose: () => void }) {
  const { t } = usePreferences();
  const state = stateOf(agent);
  const label = t(`estado.${state}` as MessageKey);
  const minutes = minutesSince(agent.since, data.at);
  return (
    <aside className={`${card} lg:w-80`} data-testid="painel-agente">
      <div className="flex items-center gap-3">
        <AgentAvatar
          area={agent.area}
          expression={EXPRESSION_OF_STATE[state]}
          label={t("agentes.avatar", { nome: agent.name, estado: label })}
          size={72}
        />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-lg font-medium">{agent.name}</span>
          <span className="text-sm text-[var(--text2)]">
            {label}
            {minutes === null ? "" : ` · ${t("aoVivo.ha", { n: minutes })}`}
          </span>
          <span className="text-xs text-[var(--text3)]">{t(`area.${agent.area}` as MessageKey)}</span>
        </div>
      </div>
      <p className="m-0 text-sm">{agent.task ?? t("aoVivo.semTarefa")}</p>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-[var(--text3)]">{t("aoVivo.col.troca")}</dt>
        <dd className="m-0">{partners(data, agent.agentId).join(", ")}</dd>
        <dt className="text-[var(--text3)]">{t("aoVivo.col.espera")}</dt>
        <dd className="m-0">{waitingFor(data, agent, t)}</dd>
      </dl>
      <button type="button" className={`${ghost} self-start`} onClick={onClose}>
        {t("aoVivo.painel.fechar")}
      </button>
    </aside>
  );
}

/** Modo TV (doc 32): tela cheia para a parede, só números e estados, nunca o conteúdo. */
function TvMode({ onExit }: { onExit: (() => void) | null }) {
  const { t } = usePreferences();
  const live = useLive(true);
  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-6 overflow-auto bg-[var(--background)] p-8" data-testid="tv">
      <div className="flex items-center gap-4">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text3)]">{t("aoVivo.tv")}</span>
        {onExit !== null && (
          <button type="button" data-testid="sair-tv" className={`${ghost} ml-auto`} onClick={onExit}>
            {t("aoVivo.sairTv")}
          </button>
        )}
      </div>
      {live.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(live.error))}
        </p>
      )}
      {live.data !== undefined && (
        <>
          <Indicators data={live.data} big />
          <Orbit data={live.data} selected={null} onSelect={() => undefined} tv />
        </>
      )}
    </div>
  );
}

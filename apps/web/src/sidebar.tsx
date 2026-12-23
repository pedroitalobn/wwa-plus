import { Link, useRouterState } from "@tanstack/react-router";
import { agentState, areaOrDefault, areaSwatch } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { Agent, AgentRun, Conversation } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { useAttentionCount } from "./attention.tsx";
import { useSession } from "./auth.ts";
import { ContextBar } from "./context-bar.tsx";
import { usePermissions } from "./permissions.ts";
import { useAgents, useAllConversations, useRuns } from "./queries.ts";
import { Preferences } from "./routes/preferences.tsx";
import { input, label, secondary } from "./styles.ts";

const row =
  "flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium text-[var(--text2)] no-underline transition-colors duration-200 hover:bg-[var(--surface2)] hover:text-[var(--text1)]";
const active = { className: "bg-[var(--surface2)] text-[var(--text1)]" };
const KEY = "wwa.sidebar";
const AGENTS_SHOWN = 6;
const TALKS_SHOWN = 3;

type Opened = Readonly<Record<string, boolean>>;
function load(): Opened {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") as Opened;
  } catch {
    return {};
  }
}

/** Barra lateral (spec 118): os agentes e as conversas primeiro; o resto em grupos que abrem e fecham. A permissão manda no menu. */
export function Sidebar({ onSignOut }: { onSignOut: () => void }) {
  const { t } = usePreferences();
  const session = useSession();
  const { can, canInOrg } = usePermissions();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [opened, setOpened] = useState<Opened>(load);
  const toggle = (id: string, open: boolean) => {
    const next = { ...opened, [id]: open };
    setOpened(next);
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
    } catch {
      // armazenamento bloqueado: vale só para esta aba
    }
  };
  const run = can("agents.run");
  const waiting = useAttentionCount();

  const groups = [
    {
      id: "follow",
      title: "lateral.acompanhar",
      items: [
        { to: "/done-for-me", testId: "nav-para-mim", text: "nav.paraMim", show: run },
        { to: "/my-agents", testId: "nav-meus-agentes", text: "nav.meusAgentes", show: run },
        { to: "/team", testId: "nav-time", text: "nav.time", show: run },
        { to: "/workflows", testId: "nav-workflows", text: "nav.workflows", show: run },
        { to: "/live", testId: "nav-ao-vivo", text: "nav.aoVivo", show: run || can("live.tv") },
        { to: "/dashboard", testId: "nav-painel", text: "nav.painel", show: run },
        { to: "/brain", testId: "nav-cerebro", text: "nav.cerebro", show: run },
        { to: "/map", testId: "nav-mapa", text: "nav.mapa", show: run },
      ],
    },
    {
      id: "resources",
      title: "lateral.recursos",
      items: [
        { to: "/models", testId: "nav-modelos", text: "nav.modelos", show: run },
        { to: "/connections", testId: "nav-conexoes", text: "nav.conexoes", show: run },
        { to: "/gallery", testId: "nav-galeria", text: "nav.galeria", show: run },
        { to: "/skills", testId: "nav-skills", text: "nav.skills", show: run },
        { to: "/apps", testId: "nav-apps", text: "nav.apps", show: run },
        { to: "/artifacts", testId: "nav-artefatos", text: "nav.artefatos", show: run },
        { to: "/tables", testId: "nav-tabelas", text: "nav.tabelas", show: run },
        { to: "/web", testId: "nav-web", text: "nav.web", show: can("web.scrape") },
      ],
    },
    {
      id: "company",
      title: "lateral.empresa",
      items: [
        { to: "/rules", testId: "nav-regras", text: "nav.regras", show: run },
        { to: "/workspace", testId: "nav-workspace", text: "nav.workspace", show: true },
        {
          to: "/access",
          testId: "nav-acessos",
          text: "nav.acessos",
          show: canInOrg("access.manage") || (canInOrg("teams.manage") && canInOrg("members.read")),
        },
        { to: "/billing", testId: "nav-cobranca", text: "nav.cobranca", show: canInOrg("billing.manage") },
        { to: "/developers", testId: "nav-api", text: "nav.desenvolvedores", show: run || can("api_keys.manage") },
        { to: "/settings", testId: "nav-ajustes", text: "nav.ajustes", show: true },
        { to: "/status", testId: "nav-status", text: "nav.status", show: true },
      ],
    },
  ] as const;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-3 px-4 pt-5 pb-3">
        <Link to="/" className="self-start text-2xl font-medium tracking-tight text-[var(--text1)] no-underline">
          <Rich text={t("app.marca")} />
        </Link>
        <ContextBar />
      </div>

      <nav aria-label={t("lateral.menu")} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-4">
        {can("agents.manage") && (
          <Link
            to="/new-agent"
            data-testid="nav-novo-agente"
            className={`${secondary} mx-2 gap-2`}
            activeProps={{ className: "bg-[var(--surface2)]" }}
          >
            <Plus />
            {t("nav.novoAgente")}
          </Link>
        )}
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          <li>
            <Link
              to="/"
              data-testid="nav-inicio"
              className={row}
              activeProps={active}
              activeOptions={{ exact: true, includeSearch: false }}
            >
              {t("nav.inicio")}
            </Link>
          </li>
          {run && (
            <li>
              <Link to="/inbox" data-testid="nav-inbox" className={row} activeProps={active}>
                <span className="flex-1">{t("nav.inbox")}</span>
                {waiting > 0 && (
                  <span
                    data-testid="nav-inbox-total"
                    className="rounded-full border border-[var(--human)] px-2 text-xs text-[var(--text1)]"
                  >
                    <span aria-hidden="true">{waiting}</span>
                    <span className="sr-only">{t("atencao.contagem", { n: waiting })}</span>
                  </span>
                )}
              </Link>
            </li>
          )}
        </ul>

        {run && (
          <div className="flex flex-col gap-2">
            <fieldset
              aria-label={t("lateral.ver")}
              className="m-0 mx-2 grid min-w-0 grid-cols-2 rounded-full border-0 bg-[var(--surface2)] p-1"
            >
              {([false, true] as const).map((talks) => (
                <button
                  key={String(talks)}
                  type="button"
                  data-testid={talks ? "lateral-ver-conversas" : "lateral-ver-agentes"}
                  aria-pressed={(opened.talks === true) === talks}
                  onClick={() => toggle("talks", talks)}
                  className={`h-8 cursor-pointer rounded-full border-0 text-sm font-medium transition-colors duration-200 ${
                    (opened.talks === true) === talks
                      ? "bg-[var(--background)] text-[var(--text1)]"
                      : "bg-transparent text-[var(--text2)] hover:text-[var(--text1)]"
                  }`}
                >
                  {t(talks ? "conversas.titulo" : "nav.agentes")}
                </button>
              ))}
            </fieldset>
            {opened.talks === true ? <TalkList /> : <AgentList />}
          </div>
        )}

        {groups.map((group) => {
          const items = group.items.filter((i) => i.show);
          if (items.length === 0) return null;
          const here = items.some((i) => path === i.to || path.startsWith(`${i.to}/`));
          const open = opened[group.id] ?? here;
          return (
            <div key={group.id} className="flex flex-col gap-0.5">
              <button
                type="button"
                data-testid={`nav-group-${group.id}`}
                aria-expanded={open}
                onClick={() => toggle(group.id, !open)}
                className={`${label} flex cursor-pointer items-center justify-between rounded-full border-0 bg-transparent px-3 py-1.5 text-[var(--text3)] hover:text-[var(--text1)]`}
              >
                {t(group.title)}
                <Chevron open={open} />
              </button>
              {open && (
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                  {items.map((i) => (
                    <li key={i.to}>
                      <Link to={i.to} data-testid={i.testId} className={row} activeProps={active}>
                        {t(i.text)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      <div className="flex flex-col gap-2 border-t border-[var(--border)] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          {session.data ? (
            <>
              <Link
                to="/security"
                data-testid="nav-user"
                className="min-w-0 truncate text-sm font-medium text-[var(--text1)] no-underline"
              >
                {session.data.user.name}
              </Link>
              <button
                type="button"
                data-testid="nav-sair"
                onClick={onSignOut}
                className="shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-2 py-1 text-sm text-[var(--text2)] hover:text-[var(--text1)]"
              >
                {t("nav.sair")}
              </button>
            </>
          ) : (
            <Link to="/sign-in" data-testid="nav-entrar" className="text-sm font-medium text-[var(--accent)]">
              {t("nav.entrar")}
            </Link>
          )}
        </div>
        <Preferences />
      </div>
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`size-3 transition-transform duration-200 ${open ? "rotate-90" : ""}`}
    >
      <path
        d="M4 2.5 7.5 6 4 9.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Plus() {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3">
      <path d="M6 2v8M2 6h8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

const STATE_COLOR: Readonly<Record<string, string>> = {
  trabalhando: "var(--accent)",
  aguardando_voce: "var(--human)",
  precisa_de_voce: "var(--human)",
  bloqueado: "var(--error)",
  entregou: "var(--success)",
};

const DAY = 86_400_000;
/** Todas as conversas do workspace, por data, com busca pelo título ou pelo agente. */
function TalkList() {
  const { t } = usePreferences();
  const [search, setSearch] = useState("");
  const agents = new Map((useAgents().data?.agents ?? []).map((a) => [a.id, a]));
  const talks = useAllConversations();
  const wanted = search.trim().toLocaleLowerCase();
  const shown = (talks.data ?? [])
    .filter((c) => `${c.title} ${agents.get(c.agentId)?.name ?? ""}`.toLocaleLowerCase().includes(wanted))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const today = new Date().setHours(0, 0, 0, 0);
  const groupOf = (iso: string) => {
    const at = Date.parse(iso);
    return at >= today ? "hoje" : at >= today - DAY ? "ontem" : at >= today - 7 * DAY ? "semana" : "antes";
  };
  return (
    <div className="flex flex-col gap-3" data-testid="lateral-conversas">
      <div className="px-2">
        <input
          type="search"
          data-testid="lateral-buscar"
          aria-label={t("lateral.buscar")}
          placeholder={t("lateral.buscar")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${input} text-sm`}
        />
      </div>
      {talks.data !== undefined && shown.length === 0 && (
        <p className="m-0 px-3 text-sm text-[var(--text3)]">
          {t(wanted === "" ? "lateral.semConversas" : "lateral.nadaAchado")}
        </p>
      )}
      {(["hoje", "ontem", "semana", "antes"] as const).map((group) => {
        const items = shown.filter((c) => groupOf(c.createdAt) === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="flex flex-col gap-0.5">
            <span className={`${label} px-3 py-1 text-[var(--text3)]`}>{t(`lateral.quando.${group}`)}</span>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {items.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/conversations/$id"
                    params={{ id: c.id }}
                    data-testid="lateral-conversa"
                    className="flex items-center gap-2 rounded-[14px] px-3 py-1.5 text-[var(--text2)] no-underline transition-colors duration-200 hover:bg-[var(--surface2)] hover:text-[var(--text1)]"
                    activeProps={active}
                  >
                    <span
                      aria-hidden="true"
                      className="size-[18px] shrink-0 rounded-full [clip-path:inset(0_0_19%_0)]"
                      style={{ background: areaSwatch(areaOrDefault(agents.get(c.agentId)?.area ?? "chefe")) }}
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">{c.title}</span>
                      <span className="truncate text-xs text-[var(--text3)]">{agents.get(c.agentId)?.name}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Agentes de uso mais recente, cada um com as últimas conversas. Os demais ficam em "Agentes". */
function AgentList() {
  const { t } = usePreferences();
  const agents = useAgents();
  const runs = useRuns();
  const talks = useAllConversations();
  const list = agents.data?.agents ?? [];
  const byAgent = new Map<string, Conversation[]>();
  for (const c of talks.data ?? []) byAgent.set(c.agentId, [...(byAgent.get(c.agentId) ?? []), c]);
  for (const own of byAgent.values()) own.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // Datas ISO: a ordem alfabética é a cronológica.
  const last = (a: Agent) => [a.createdAt, byAgent.get(a.id)?.[0]?.createdAt ?? ""].sort().at(-1) ?? "";
  const shown = [...list].sort((a, b) => last(b).localeCompare(last(a))).slice(0, AGENTS_SHOWN);

  return (
    <div className="flex flex-col gap-1">
      {agents.data !== undefined && list.length === 0 && (
        <p className="m-0 px-3 text-sm text-[var(--text3)]">{t("agentes.vazio")}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="lateral-agentes">
        {shown.map((a) => (
          <AgentRow key={a.id} agent={a} runs={runs.data ?? []} talks={byAgent.get(a.id) ?? []} />
        ))}
      </ul>
      <Link
        to="/agents"
        data-testid="nav-agentes"
        className="px-3 py-1 text-sm text-[var(--text3)] no-underline hover:text-[var(--text1)]"
        activeProps={{ className: "text-[var(--text1)]" }}
        activeOptions={{ exact: true }}
      >
        {t("lateral.todosAgentes")}
      </Link>
    </div>
  );
}

function AgentRow({ agent, runs, talks }: { agent: Agent; runs: AgentRun[]; talks: Conversation[] }) {
  const { t } = usePreferences();
  const { state } = agentState(runs.filter((r) => r.agentId === agent.id));
  const text = t(`estado.${state}` as MessageKey);
  const color = STATE_COLOR[state];
  return (
    <li data-testid="lateral-agente" className="flex flex-col">
      <div className="flex items-center">
        <Link to="/agents/$id" params={{ id: agent.id }} className={`${row} flex-1`} activeProps={active}>
          {/* Ponto na cor da área: nesta escala o corpo de losangos do agente não se lê. */}
          <span
            aria-hidden="true"
            className="size-[18px] shrink-0 rounded-full [clip-path:inset(0_0_19%_0)]"
            style={{ background: areaSwatch(areaOrDefault(agent.area)) }}
          />
          <span className="min-w-0 flex-1 truncate">{agent.name}</span>
          <span className="sr-only">{text}</span>
          {color !== undefined && (
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
          )}
        </Link>
        <Link
          to="/"
          search={{ agent: agent.id }}
          aria-label={t("lateral.conversarCom", { nome: agent.name })}
          className="grid size-8 shrink-0 place-items-center rounded-full text-[var(--text3)] hover:bg-[var(--surface2)] hover:text-[var(--text1)]"
        >
          <Plus />
        </Link>
      </div>
      {talks.length > 0 && (
        <ul className="m-0 ml-[20px] flex list-none flex-col border-l border-[var(--border-visible)] p-0 pl-2">
          {talks.slice(0, TALKS_SHOWN).map((c) => (
            <li key={c.id}>
              <Link
                to="/conversations/$id"
                params={{ id: c.id }}
                data-testid="lateral-conversa"
                className="block truncate rounded-full px-3 py-1 text-sm text-[var(--text2)] no-underline hover:bg-[var(--surface2)] hover:text-[var(--text1)]"
                activeProps={active}
              >
                {c.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

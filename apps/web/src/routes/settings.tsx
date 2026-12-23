import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AREAS, type Area, areaOrDefault } from "@wwa/agents-render";
import { formatDate, formatNumber, type MessageKey } from "@wwa/i18n";
import type { AgentMemory } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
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
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";

/** Moldura dos Ajustes: identidade e workspace; `need` é a permissão para ver a tela. */
function Frame({
  titleKey,
  subtitleKey,
  testId,
  need,
  children,
}: {
  titleKey: MessageKey;
  subtitleKey: MessageKey;
  testId: string;
  need: string | null;
  children: React.ReactNode;
}) {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (need !== null && !can(need)) body = <Plain text={t("erro.semPermissao")} />;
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

type Item = { key: string; to: string; show: boolean };

/** Ajustes por hierarquia (doc 37): cada pessoa vê só as seções que as permissões dela liberam. */
export function SettingsPage() {
  return (
    <Frame titleKey="ajustes.titulo" subtitleKey="ajustes.subtitulo" testId="ajustes" need={null}>
      <Sections />
    </Frame>
  );
}

function Sections() {
  const { t } = usePreferences();
  const { can, canInOrg } = usePermissions();
  const sections: { key: string; items: Item[] }[] = [
    {
      key: "pessoal",
      items: [
        { key: "conta", to: "/security", show: true },
        { key: "paraMim", to: "/done-for-me", show: can("agents.run") },
        { key: "novaOrganizacao", to: "/new-organization", show: true },
      ],
    },
    {
      key: "workspace",
      items: [
        { key: "agentes", to: "/agents", show: can("agents.run") },
        { key: "padroes", to: "/settings/defaults", show: can("agents.run") },
        { key: "memoria", to: "/settings/memory", show: can("agents.run") },
        { key: "conexoes", to: "/connections", show: can("agents.run") },
        { key: "tabelas", to: "/tables", show: can("agents.run") },
        { key: "skills", to: "/skills", show: can("agents.run") },
        { key: "artefatos", to: "/artifacts", show: can("agents.run") },
        { key: "apps", to: "/apps", show: can("agents.run") },
        { key: "agenda", to: "/agenda", show: can("agents.run") },
        { key: "biblioteca", to: "/library", show: can("agents.run") },
        { key: "painel", to: "/dashboard", show: can("agents.run") },
      ],
    },
    {
      key: "organizacao",
      items: [
        {
          key: "acessos",
          to: "/access",
          show: canInOrg("access.manage") || (canInOrg("teams.manage") && canInOrg("members.read")),
        },
        { key: "regras", to: "/rules", show: canInOrg("conduct.manage") },
        { key: "auditoria", to: "/workspace", show: can("audit.read") },
      ],
    },
    { key: "cobranca", items: [{ key: "cobranca", to: "/billing", show: canInOrg("billing.manage") }] },
    { key: "desenvolvedores", items: [{ key: "chaves", to: "/developers", show: can("api_keys.manage") }] },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sections.map((section) => {
        const items = section.items.filter((i) => i.show);
        if (items.length === 0) return null;
        return (
          <div key={section.key} className={card} data-testid={`ajustes-secao-${section.key}`}>
            <h2 className="m-0 text-xl font-medium">{t(`ajustes.secao.${section.key}` as MessageKey)}</h2>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {items.map((item) => (
                <li key={item.key}>
                  <Link
                    to={item.to}
                    data-testid={`ajustes-item-${item.key}`}
                    className="flex flex-col rounded-[14px] px-3 py-2 text-[var(--text1)] no-underline hover:bg-[var(--surface2)]"
                  >
                    <span className="font-medium">{t(`ajustes.item.${item.key}` as MessageKey)}</span>
                    <span className="text-sm text-[var(--text2)]">
                      {t(`ajustes.item.${item.key}.desc` as MessageKey)}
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

const usd = (value: number, locale: Parameters<typeof formatNumber>[1]) =>
  formatNumber(value, locale, { style: "currency", currency: "USD", maximumFractionDigits: 4 });

/** Padrões dos agentes (doc 37): o que todo agente novo segue e o que os agentes "no padrão" acompanham. */
export function AgentDefaultsPage() {
  return (
    <Frame titleKey="padroes.titulo" subtitleKey="padroes.subtitulo" testId="padroes" need="agents.run">
      <Defaults />
    </Frame>
  );
}

function Defaults() {
  const { t, locale } = usePreferences();
  const { can } = usePermissions();
  const selection = useSelection();
  const client = useQueryClient();
  const canManage = can("agents.manage");
  const key = ["agent-defaults", selection.devUserId, selection.workspaceId, selection.environment];
  const view = useQuery({ queryKey: key, queryFn: () => api.settings.agentDefaults(), retry: false });
  const [area, setArea] = useState<Area | null>(null);
  const [budget, setBudget] = useState<string | null>(null);
  const [review, setReview] = useState<boolean | null>(null);
  const save = useMutation({
    mutationFn: (input: { area: Area; runBudgetUsd: number | null; reviewDeliveries: boolean }) =>
      api.settings.setAgentDefaults(input),
    onSuccess: async () => {
      setArea(null);
      setBudget(null);
      setReview(null);
      await client.invalidateQueries({ queryKey: ["agent-defaults"] });
    },
  });
  const own = useMutation({
    mutationFn: (input: { agentId: string; runBudgetUsd: number | null }) => api.settings.setAgentBudget(input),
    onSuccess: () => client.invalidateQueries({ queryKey: ["agent-defaults"] }),
  });
  if (view.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(view.error))}
      </p>
    );
  }
  if (view.data === undefined) return null;
  const { defaults, agents } = view.data;
  const currentArea = area ?? areaOrDefault(defaults.area);
  const currentBudget = budget ?? (defaults.runBudgetUsd === null ? "" : String(defaults.runBudgetUsd));
  const currentReview = review ?? defaults.reviewDeliveries;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      area: currentArea,
      runBudgetUsd: currentBudget.trim() === "" ? null : Number(currentBudget),
      reviewDeliveries: currentReview,
    });
  };
  return (
    <>
      <form onSubmit={submit} className={card} data-testid="padroes-form">
        <h2 className="m-0 text-xl font-medium">{t("padroes.workspace")}</h2>
        <label className={label}>
          {t("padroes.area")}
          <select
            data-testid="padrao-area"
            className={input}
            disabled={!canManage}
            value={currentArea}
            onChange={(e) => setArea(areaOrDefault(e.target.value))}
          >
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {t(`area.${a}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t("padroes.orcamento")}
          <input
            data-testid="padrao-orcamento"
            className={input}
            type="number"
            min="0.000001"
            step="any"
            disabled={!canManage}
            placeholder={t("padroes.semTeto")}
            value={currentBudget}
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            data-testid="padrao-revisao"
            className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            disabled={!canManage}
            checked={currentReview}
            onChange={(e) => setReview(e.target.checked)}
          />
          <span>{t("padroes.revisao")}</span>
        </label>
        {canManage ? (
          <button type="submit" data-testid="padrao-salvar" className={primary} disabled={save.isPending}>
            {t("padroes.salvar")}
          </button>
        ) : (
          <p className="m-0 text-sm text-[var(--text2)]" data-testid="padroes-so-leitura">
            {t("padroes.soLeitura")}
          </p>
        )}
        {defaults.updatedAt !== null && (
          <p className="m-0 text-xs text-[var(--text3)]">
            {t("padroes.atualizado", { data: formatDate(defaults.updatedAt, locale) })}
          </p>
        )}
        {(save.error ?? own.error) && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(save.error ?? own.error))}
          </p>
        )}
      </form>
      <div className={card}>
        <h2 className="m-0 text-xl font-medium">{t("padroes.agentes")}</h2>
        {agents.length === 0 && <p className="m-0 text-[var(--text2)]">{t("agentes.time.vazio")}</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {agents.map((a) => (
            <li
              key={a.id}
              data-testid="padrao-agente"
              className="flex flex-wrap items-center gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
            >
              <span className="font-medium">{a.name}</span>
              <span className="text-sm text-[var(--text2)]">{t(`area.${a.area}` as MessageKey)}</span>
              <span className="text-sm" data-testid="padrao-agente-estado">
                {a.runBudgetUsd === null
                  ? t("padroes.noPadrao")
                  : t("padroes.proprio", { valor: usd(a.runBudgetUsd, locale) })}
              </span>
              {canManage && a.runBudgetUsd !== null && (
                <button
                  type="button"
                  data-testid="padrao-voltar"
                  className={`${secondary} ml-auto`}
                  onClick={() => own.mutate({ agentId: a.id, runBudgetUsd: null })}
                >
                  {t("padroes.voltar")}
                </button>
              )}
              {canManage && a.runBudgetUsd === null && <OwnBudget agentId={a.id} onSave={(v) => own.mutate(v)} />}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function OwnBudget({
  agentId,
  onSave,
}: {
  agentId: string;
  onSave: (v: { agentId: string; runBudgetUsd: number }) => void;
}) {
  const { t } = usePreferences();
  const [value, setValue] = useState("");
  return (
    <form
      className="ml-auto flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() !== "") onSave({ agentId, runBudgetUsd: Number(value) });
      }}
    >
      <input
        data-testid="padrao-proprio"
        aria-label={t("padroes.orcamentoProprio")}
        placeholder={t("padroes.orcamentoProprio")}
        className={`${input} h-8 w-36 py-1`}
        type="number"
        min="0.000001"
        step="any"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" data-testid="padrao-proprio-salvar" className={secondary}>
        {t("padroes.definir")}
      </button>
    </form>
  );
}

/** Memória (doc 37): ver, buscar, adicionar, corrigir e apagar o que cada agente guardou; o "esquecer" apaga em todas. */
export function MemoryPage() {
  return (
    <Frame titleKey="memoria.titulo" subtitleKey="memoria.subtitulo" testId="memoria" need="agents.run">
      <Memories />
    </Frame>
  );
}

function Memories() {
  const { t } = usePreferences();
  const { can } = usePermissions();
  const selection = useSelection();
  const client = useQueryClient();
  const canManage = can("agents.manage");
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const [agentId, setAgentId] = useState("");
  const [query, setQuery] = useState("");
  const list = useQuery({
    queryKey: ["memories", agentId, query, ...scope],
    queryFn: () =>
      api.memory.list({ agentId: agentId === "" ? null : agentId, query: query.trim() === "" ? null : query }),
    retry: false,
    refetchInterval: 2000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["memories"] });
  const [content, setContent] = useState("");
  const add = useMutation({
    mutationFn: () => api.memory.add({ agentId, content }),
    onSuccess: async () => {
      setContent("");
      await refresh();
    },
  });
  const [term, setTerm] = useState("");
  const forget = useMutation({
    mutationFn: () => api.memory.forget({ term }),
    onSuccess: async () => {
      setTerm("");
      await refresh();
    },
  });
  const nameOf = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  const failure = list.error ?? add.error ?? forget.error;
  return (
    <>
      <div className={card}>
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${label} min-w-48`}>
            {t("memoria.agente")}
            <select
              data-testid="memoria-agente"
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
              data-testid="memoria-busca"
              className={input}
              maxLength={200}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        {list.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("memoria.vazio")}</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {list.data?.map((m) => (
            <Memory key={m.id} memory={m} agentName={nameOf(m.agentId)} canManage={canManage} onChange={refresh} />
          ))}
        </ul>
        {failure && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(failure))}
          </p>
        )}
      </div>
      {canManage && (
        <div className="grid gap-4 md:grid-cols-2">
          <form
            className={card}
            onSubmit={(e) => {
              e.preventDefault();
              if (agentId !== "" && content.trim() !== "") add.mutate();
            }}
          >
            <h2 className="m-0 text-xl font-medium">{t("memoria.adicionar")}</h2>
            <p className="m-0 text-sm text-[var(--text2)]">{t("memoria.adicionarDica")}</p>
            <textarea
              data-testid="memoria-nova"
              aria-label={t("memoria.adicionar")}
              className={`${input} min-h-20`}
              maxLength={2000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <button type="submit" data-testid="memoria-guardar" className={primary} disabled={agentId === ""}>
              {t("memoria.guardar")}
            </button>
          </form>
          <form
            className={card}
            onSubmit={(e) => {
              e.preventDefault();
              if (term.trim().length >= 3) forget.mutate();
            }}
          >
            <h2 className="m-0 text-xl font-medium">{t("memoria.esquecer")}</h2>
            <p className="m-0 text-sm text-[var(--text2)]">{t("memoria.esquecerDica")}</p>
            <input
              data-testid="memoria-esquecer-termo"
              aria-label={t("memoria.esquecer")}
              className={input}
              maxLength={200}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <button type="submit" data-testid="memoria-esquecer" className={primary}>
              {t("memoria.esquecerBotao")}
            </button>
            {forget.data !== undefined && (
              <p role="status" className="m-0 text-sm" data-testid="memoria-esquecidas">
                {t("memoria.esquecidas", { n: forget.data.count })}
              </p>
            )}
          </form>
        </div>
      )}
    </>
  );
}

function Memory({
  memory,
  agentName,
  canManage,
  onChange,
}: {
  memory: AgentMemory;
  agentName: string;
  canManage: boolean;
  onChange: () => unknown;
}) {
  const { t, locale } = usePreferences();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memory.content);
  const correct = useMutation({
    mutationFn: () => api.memory.correct({ id: memory.id, content: text }),
    onSuccess: async () => {
      setEditing(false);
      await onChange();
    },
  });
  const remove = useMutation({ mutationFn: () => api.memory.remove({ id: memory.id }), onSuccess: onChange });
  const pin = useMutation({
    mutationFn: () => api.memory.pin({ id: memory.id, pinned: !memory.pinned }),
    onSuccess: onChange,
  });
  return (
    <li data-testid="memoria-item" className="flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text3)]">
        <span className="font-medium text-[var(--text1)]">{agentName}</span>
        <span data-testid="memoria-origem">{t(`memoria.origem.${memory.source}` as MessageKey)}</span>
        <span className="font-mono">{formatDate(memory.updatedAt, locale)}</span>
      </div>
      {editing ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() !== "") correct.mutate();
          }}
        >
          <input
            data-testid="memoria-corrigir-texto"
            aria-label={t("memoria.corrigir")}
            className={input}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" data-testid="memoria-corrigir-salvar" className={secondary}>
            {t("tabelas.salvar")}
          </button>
        </form>
      ) : (
        <p className="m-0" data-testid="memoria-texto">
          {memory.content}
        </p>
      )}
      {canManage && !editing && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="memoria-sempre"
            aria-pressed={memory.pinned}
            className={`${secondary} aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--accent)]`}
            onClick={() => pin.mutate()}
          >
            {t("memoria.sempre")}
          </button>
          <button type="button" data-testid="memoria-corrigir" className={secondary} onClick={() => setEditing(true)}>
            {t("memoria.corrigir")}
          </button>
          <button type="button" data-testid="memoria-apagar" className={secondary} onClick={() => remove.mutate()}>
            {t("tabelas.apagar")}
          </button>
        </div>
      )}
      {pin.error && (
        <p role="alert" className="m-0 text-sm text-[var(--error)]">
          {t(errorKey(pin.error) === "erro.invalido" ? "memoria.sempreCheio" : errorKey(pin.error))}
        </p>
      )}
    </li>
  );
}

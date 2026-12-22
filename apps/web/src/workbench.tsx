import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { agentState, areaOrDefault } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { Agent, AgentFile, AgentRun } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AgentAvatar } from "./agent-avatar.tsx";
import { api } from "./api.ts";
import { Failure } from "./gate.tsx";
import { useMedia } from "./media.ts";
import { dollars, ModelSelect, usePickText } from "./model-choice.tsx";
import { usePermissions } from "./permissions.ts";
import { useAgents, useApps, useModels, useScope } from "./queries.ts";
import { label, secondary } from "./styles.ts";

const KEY = "wwa.details";
const loadOpen = () => {
  try {
    return globalThis.localStorage?.getItem(KEY) !== "closed";
  } catch {
    return true;
  }
};

/**
 * As três colunas da conversa (spec 118): a barra lateral fica na moldura do app, aqui vão o chat no centro e o agente à direita. Sem
 * largura para as três, a coluna da direita abre por cima.
 */
export function Workbench({
  agent,
  runs,
  conversation,
  children,
}: {
  agent: Agent | undefined;
  /** Execuções que dizem o estado do agente; numa conversa, só as dela. */
  runs: AgentRun[];
  /** Mostra também o que esta conversa produziu. */
  conversation: boolean;
  /** O centro. Recebe o botão que abre e fecha a coluna da direita. */
  children: (toggle: ReactNode) => ReactNode;
}) {
  const { t } = usePreferences();
  const roomy = useMedia("(min-width: 1280px)");
  const [open, setOpen] = useState(loadOpen);
  const drawer = useRef<HTMLDialogElement>(null);
  // A janela cresceu com a gaveta aberta: a coluna já está à vista.
  useEffect(() => {
    if (roomy) drawer.current?.close();
  }, [roomy]);
  const press = () => {
    if (!roomy) return drawer.current?.showModal();
    setOpen(!open);
    try {
      globalThis.localStorage?.setItem(KEY, open ? "closed" : "open");
    } catch {
      // armazenamento bloqueado: vale só para esta aba
    }
  };
  const details = agent !== undefined && <Details agent={agent} runs={runs} conversation={conversation} />;
  const toggle = agent !== undefined && (
    <button
      type="button"
      data-testid="detalhes-abrir"
      aria-label={t("detalhes.titulo")}
      title={t("detalhes.titulo")}
      aria-expanded={roomy ? open : undefined}
      onClick={press}
      className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-[var(--text2)] transition-colors duration-200 hover:bg-[var(--surface2)] hover:text-[var(--text1)]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      >
        <rect x="2.5" y="3.5" width="15" height="13" rx="3" />
        <path d="M12.5 3.5v13" />
      </svg>
    </button>
  );
  return (
    <div className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{children(toggle)}</div>
      {roomy && open && details !== false && (
        <aside
          aria-label={t("detalhes.titulo")}
          className="sticky top-0 h-dvh w-[320px] shrink-0 overflow-y-auto border-l border-[var(--border)] bg-[var(--surface1)]"
        >
          {details}
        </aside>
      )}
      {!roomy && (
        <dialog
          ref={drawer}
          aria-label={t("detalhes.titulo")}
          className="wwa-drawer m-0 ml-auto h-dvh max-h-none w-[min(340px,90vw)] max-w-none overflow-y-auto border-0 border-l border-[var(--border)] bg-[var(--surface1)] p-0 text-[var(--text1)]"
          onClick={(e) => e.target === drawer.current && drawer.current?.close()}
          onKeyDown={(e) => e.key === "Escape" && drawer.current?.close()}
        >
          <button type="button" className={`${secondary} m-3 mb-0`} onClick={() => drawer.current?.close()}>
            {t("detalhes.fechar")}
          </button>
          {details}
        </dialog>
      )}
    </div>
  );
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="flex flex-col gap-2 border-t border-[var(--border)] px-5 py-4 text-sm" data-testid={testId}>
      <h2 className={`${label} m-0 text-[var(--text3)]`}>{title}</h2>
      {children}
    </section>
  );
}
const quiet = "m-0 text-[var(--text2)]";
const link = "self-start text-[var(--accent)]";

function Details({ agent, runs, conversation }: { agent: Agent; runs: AgentRun[]; conversation: boolean }) {
  const { t, locale } = usePreferences();
  const pickText = usePickText();
  const client = useQueryClient();
  const canManage = usePermissions().can("agents.manage");
  const setModel = useMutation({
    mutationFn: (choice: string) => api.agents.setModel({ agentId: agent.id, model: choice }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["agents"] });
      await client.invalidateQueries({ queryKey: ["models"] });
    },
  });
  const model = useModels().data?.agents.find((a) => a.id === agent.id);
  const chosen = useAgents().data?.connections.filter((c) => c.agentId === agent.id) ?? [];
  const connections = useApps().connections.data?.connections ?? [];
  const apps = connections.filter((c) => chosen.some((x) => x.connectionId === c.id));
  const rules = useQuery({
    queryKey: ["conduct", "rules", ...useScope()],
    queryFn: () => api.conduct.rules(),
    retry: false,
    staleTime: 60_000,
  });
  const { state, expression } = agentState(runs);
  const status = agent.pausedAt === null ? t(`estado.${state}` as MessageKey) : t("parada.parado");
  const area = areaOrDefault(agent.area);
  const spent = runs.reduce((sum, r) => sum + r.spentMicros, 0);
  return (
    <div className="flex flex-col" data-testid="detalhes">
      <div className="flex flex-col items-center gap-1 px-5 pt-6 pb-5 text-center">
        {/* No início o avatar já está no centro da tela. */}
        {conversation && (
          <AgentAvatar
            key={agent.id}
            area={area}
            expression={expression}
            label={t("agentes.avatar", { nome: agent.name, estado: status })}
            size={112}
          />
        )}
        <p className="m-0 max-w-full truncate text-lg font-medium">{agent.name}</p>
        <p className={`${quiet} text-sm`}>
          {t(`area.${area}` as MessageKey)} · {status}
        </p>
        <Link to="/agents/$id" params={{ id: agent.id }} className={`${secondary} mt-3`} data-testid="detalhes-agente">
          {t("detalhes.ajustar")}
        </Link>
      </div>
      {conversation && (
        <Section title={t("detalhes.entregas")} testId="detalhes-entregas">
          <Made agentId={agent.id} runs={runs} />
          {runs.length > 0 && (
            <p className={quiet}>
              {[
                t("detalhes.tarefas", { count: runs.length }),
                ...(spent > 0 ? [dollars(spent / 1e6, locale)] : []),
              ].join(" · ")}
            </p>
          )}
        </Section>
      )}
      <Section title={t("agentes.modelo")}>
        <p className="m-0">{pickText(model?.pick ?? null)}</p>
        {canManage && (
          <ModelSelect
            compact
            testId="detalhes-modelo"
            value={agent.model}
            teams={model?.teams ?? []}
            disabled={setModel.isPending}
            onChange={(m) => setModel.mutate(m)}
          />
        )}
        <Failure error={setModel.error} />
      </Section>
      <Section title={t("criar.apps")} testId="detalhes-apps">
        {apps.length === 0 && <p className={quiet}>{t("detalhes.semApps")}</p>}
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {apps.map((c) => (
            <li key={c.id} className="truncate">
              {c.name}
            </li>
          ))}
        </ul>
        <p className={quiet}>{t(`agente.autonomia.${agent.autonomy}`)}</p>
      </Section>
      <Section title={t("ajustes.item.regras")} testId="detalhes-regras">
        {rules.data?.rules.length === 0 && <p className={quiet}>{t("regras.vazioLeitura")}</p>}
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {rules.data?.rules.slice(0, 4).map((r) => (
            <li key={r} className="[overflow-wrap:anywhere]">
              {r}
            </li>
          ))}
        </ul>
        <Link to="/rules" className={link}>
          {t("detalhes.verRegras")}
        </Link>
      </Section>
      {agent.instructions.trim() !== "" && (
        <Section title={t("agentes.instrucoes")}>
          <p className={`${quiet} line-clamp-6 whitespace-pre-wrap [overflow-wrap:anywhere]`}>{agent.instructions}</p>
        </Section>
      )}
    </div>
  );
}

/** Arquivos e artefatos que saíram destas execuções. */
function Made({ agentId, runs }: { agentId: string; runs: AgentRun[] }) {
  const { t } = usePreferences();
  const scope = useScope();
  const files = useQuery({
    queryKey: ["files", agentId, "", ...scope],
    queryFn: () => api.files.list({ agentId, query: null }),
    retry: false,
    refetchInterval: 5000,
  });
  const artifacts = useQuery({
    queryKey: ["artifacts", ...scope],
    queryFn: () => api.artifacts.list(),
    retry: false,
    refetchInterval: 5000,
  });
  const [reading, setReading] = useState<AgentFile | null>(null);
  const ids = new Set<string | null>(runs.map((r) => r.id));
  const ownFiles = (files.data?.files ?? []).filter((f) => ids.has(f.runId));
  const ownArtifacts = (artifacts.data ?? []).filter((a) => ids.has(a.runId));
  const item =
    "block w-full cursor-pointer truncate rounded-[14px] border border-[var(--border-visible)] bg-transparent px-3 py-2 text-left text-sm text-[var(--text1)] no-underline transition-colors duration-200 hover:bg-[var(--surface2)]";
  if (ownFiles.length + ownArtifacts.length === 0) return <p className={quiet}>{t("detalhes.semEntregas")}</p>;
  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {ownArtifacts.map((a) => (
          <li key={a.id}>
            <Link to="/artifacts" className={item}>
              {a.title}
            </Link>
          </li>
        ))}
        {ownFiles.map((f) => (
          <li key={f.id}>
            <button type="button" data-testid="detalhes-arquivo" className={item} onClick={() => setReading(f)}>
              {f.name}
            </button>
          </li>
        ))}
      </ul>
      {reading !== null && <FilePreview file={reading} onClose={() => setReading(null)} />}
    </>
  );
}

export function saveFile(f: AgentFile & { content: string }) {
  const url = URL.createObjectURL(new Blob([f.content], { type: `${f.mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  a.click();
  URL.revokeObjectURL(url);
}

function FilePreview({ file, onClose }: { file: AgentFile; onClose: () => void }) {
  const { t } = usePreferences();
  const box = useRef<HTMLDialogElement>(null);
  const full = useQuery({ queryKey: ["file", file.id], queryFn: () => api.files.get({ id: file.id }), retry: false });
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog
      ref={box}
      aria-label={file.name}
      data-testid="detalhes-previa"
      onClose={onClose}
      className="m-auto w-[min(720px,92vw)] rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-0 text-[var(--text1)] backdrop:bg-[rgb(7_6_12/0.55)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 min-w-0 flex-1 truncate text-xl font-medium">{file.name}</p>
          <button
            type="button"
            className={secondary}
            disabled={full.data === undefined}
            onClick={() => full.data && saveFile(full.data)}
          >
            {t("biblioteca.baixar")}
          </button>
          <button type="button" className={secondary} onClick={() => box.current?.close()}>
            {t("detalhes.fechar")}
          </button>
        </div>
        <Failure error={full.error} />
        {full.data !== undefined && (
          <pre className="m-0 max-h-[60dvh] overflow-auto whitespace-pre-wrap rounded-[14px] bg-[var(--surface2)] p-4 text-sm">
            {full.data.content}
          </pre>
        )}
      </div>
    </dialog>
  );
}

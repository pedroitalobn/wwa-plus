import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { McpTool } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { takeReturn } from "../app-list.tsx";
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
const row = "flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** Tela "Conexões MCP" (spec 127): conectar só com a URL, tools com o preço de desfazer e a quarentena de definições. */
export function ConnectionsPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Connections canManage={can("agents.manage")} />;

  return (
    <section className="flex flex-col gap-6" data-testid="conexoes">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("conexoes.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("conexoes.subtitulo")}</p>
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

function Connections({ canManage }: { canManage: boolean }) {
  const { t, locale } = usePreferences();
  const me = useReach().data?.user.id;
  const [ownership, setOwnership] = useState<"workspace" | "personal">(canManage ? "workspace" : "personal");
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const view = useQuery({ queryKey: ["mcp", ...scope], queryFn: () => api.mcp.list(), retry: false });
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["mcp"] });
  // Com autorização, o navegador vai ao provedor; a página /connections/oauth termina na volta.
  const follow = (r: { authorizationUrl: string | null }) => {
    if (r.authorizationUrl !== null) globalThis.location.assign(r.authorizationUrl);
  };
  const connect = useMutation({
    mutationFn: () =>
      ownership === "workspace" ? api.mcp.connect({ name, url }) : api.mcp.connectPersonal({ name, url }),
    onSuccess: async (r) => {
      setName("");
      setUrl("");
      await refresh();
      follow(r);
    },
  });
  const update = useMutation({
    mutationFn: (id: string) => api.mcp.refresh({ id }),
    onSuccess: async (r) => {
      await refresh();
      follow(r);
    },
  });
  const accept = useMutation({ mutationFn: (id: string) => api.mcp.acceptTool({ id }), onSuccess: refresh });
  const checkAll = useMutation({ mutationFn: () => api.mcp.checkAll(), onSuccess: refresh });
  // Alerta (spec 129): conexões que não estão saudáveis e tools em quarentena.
  const unhealthy = (view.data?.connections ?? []).filter((c) => c.status !== "active").length;
  const quarantined = (view.data?.tools ?? []).filter((x) => x.status === "quarantined").length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && url.trim() !== "") connect.mutate();
  };
  const failure = connect.error ?? update.error ?? accept.error ?? checkAll.error ?? view.error;

  return (
    <>
      <form onSubmit={submit} className={card}>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("conexoes.nome")}
          <input
            data-testid="mcp-nome"
            className={input}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("conexoes.url")}
          <input
            data-testid="mcp-url"
            className={input}
            type="url"
            maxLength={2048}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("conexoes.escopo")}
          <select
            data-testid="mcp-escopo"
            className={`${input} w-auto`}
            value={ownership}
            onChange={(e) => setOwnership(e.target.value === "workspace" ? "workspace" : "personal")}
          >
            {canManage && <option value="workspace">{t("conexoes.escopo.workspace")}</option>}
            <option value="personal">{t("conexoes.escopo.personal")}</option>
          </select>
        </label>
        <button
          type="submit"
          data-testid="mcp-conectar"
          className={primary}
          disabled={connect.isPending || name.trim() === "" || url.trim() === ""}
        >
          {t("conexoes.conectar")}
        </button>
      </form>
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}
      {(unhealthy > 0 || quarantined > 0) && (
        <p
          role="status"
          data-testid="mcp-alerta"
          className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]"
        >
          {t("conexoes.alerta", { conexoes: unhealthy, tools: quarantined })}
        </p>
      )}
      {canManage && (view.data?.connections.length ?? 0) > 0 && (
        <button
          type="button"
          data-testid="mcp-verificar-todas"
          className={secondary}
          disabled={checkAll.isPending}
          onClick={() => checkAll.mutate()}
        >
          {t("conexoes.verificarTodas")}
        </button>
      )}
      {view.data?.connections.length === 0 && <Plain text={t("conexoes.vazio")} />}
      {view.data?.connections.map((c) => (
        <div key={c.id} data-testid="mcp-conexao" className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">
              {c.name} · <code className="text-sm">{c.url}</code>
            </span>
            <span className="flex items-center gap-2">
              <span data-testid="mcp-estado" className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs">
                {t(`conexoes.estado.${c.status}` as MessageKey)}
              </span>
              {(canManage || c.createdBy === me) && c.status !== "revoked" && (
                <button
                  type="button"
                  data-testid="mcp-atualizar"
                  className={secondary}
                  disabled={update.isPending}
                  onClick={() => update.mutate(c.id)}
                >
                  {t("conexoes.atualizar")}
                </button>
              )}
            </span>
          </div>
          <span data-testid="mcp-saude" className="text-xs text-[var(--text3)]">
            {c.scope === "personal"
              ? t(c.createdBy === me ? "conexoes.pessoal.sua" : "conexoes.pessoal.outra")
              : t("conexoes.escopo.workspace")}
            {c.consecutiveFailures > 0 ? ` · ${t("conexoes.falhas", { n: c.consecutiveFailures })}` : ""}
            {c.lastOkAt !== null ? ` · ${t("conexoes.ultimaBoa", { data: formatDate(c.lastOkAt, locale) })}` : ""}
          </span>
          {c.lastError !== null && <p className="m-0 text-sm text-[var(--error)]">{c.lastError}</p>}
          {c.checkedAt !== null && (
            <span className="text-xs text-[var(--text3)]">
              {t("conexoes.conferida", { data: formatDate(c.checkedAt, locale) })}
            </span>
          )}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {view.data?.tools
              .filter((tool) => tool.connectionId === c.id)
              .map((tool) => (
                <Tool key={tool.id} tool={tool} onAccept={() => accept.mutate(tool.id)} busy={accept.isPending} />
              ))}
          </ul>
        </div>
      ))}
    </>
  );
}

function Tool({ tool, onAccept, busy }: { tool: McpTool; onAccept: () => void; busy: boolean }) {
  const { t } = usePreferences();
  return (
    <li data-testid="mcp-tool" data-status={tool.status} className={row}>
      <span className="flex flex-wrap items-center justify-between gap-2">
        <code className="text-sm font-medium">{tool.name}</code>
        <span className="flex gap-2 text-xs">
          <span data-testid="mcp-desfazer" className="rounded-full bg-[var(--surface1)] px-2 py-0.5">
            {t(`conexoes.desfazer.${tool.undo}` as MessageKey)}
          </span>
          <span data-testid="mcp-tool-estado" className="rounded-full bg-[var(--surface1)] px-2 py-0.5">
            {t(`conexoes.tool.${tool.status}` as MessageKey)}
          </span>
        </span>
      </span>
      <span className="text-sm text-[var(--text2)]">{tool.description}</span>
      {tool.pendingDescription !== null && (
        <div
          data-testid="mcp-quarentena"
          className="flex flex-col gap-2 rounded-[14px] bg-[var(--warning-bg)] px-3 py-2 text-[var(--warning)]"
        >
          <span>{t("conexoes.quarentena")}</span>
          <span className="text-xs">{t("conexoes.antes")}</span>
          <span className="text-sm text-[var(--text1)]">{tool.description}</span>
          <span className="text-xs">{t("conexoes.depois")}</span>
          <span data-testid="mcp-pendente" className="text-sm text-[var(--text1)]">
            {tool.pendingDescription}
          </span>
          <button type="button" data-testid="mcp-aceitar" className={secondary} disabled={busy} onClick={onAccept}>
            {t("conexoes.aceitar")}
          </button>
        </div>
      )}
    </li>
  );
}

/** Retorno do OAuth (spec 127): o provedor manda `code` e `state` para cá; a página termina a conexão com a identidade da pessoa. */
export function ConnectionsOAuthPage() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const params = new URLSearchParams(globalThis.location.search);
  const code = params.get("code") ?? "";
  const state = params.get("state") ?? "";
  const finish = useMutation({
    mutationFn: () => api.mcp.finishAuthorization({ code, state }),
    onSuccess: () => navigate({ to: takeReturn() ?? "/connections" }),
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || code === "" || state === "") return;
    started.current = true;
    finish.mutate();
  }, [code, state, finish]);

  return (
    <section className={card} data-testid="mcp-oauth">
      <p role="status" className="m-0 text-[var(--text2)]">
        {finish.error ? t(errorKey(finish.error)) : t("conexoes.terminando")}
      </p>
    </section>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { ClientConnections } from "../client-connections.tsx";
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
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** O que a API pública expõe nesta fase (specs 007 e 107). */
const PUBLIC_SCOPES = ["agents.run", "notes.read", "notes.write", "audit.read"] as const;

/** Tela "Chaves de API" (spec 007): chaves do workspace e ambiente selecionados. Exige `api_keys.manage`. */
export function ApiKeysPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("api_keys.manage") && !can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else
    body = (
      <>
        {can("agents.run") && <ClientConnections canManage={can("agents.manage")} />}
        {can("api_keys.manage") && (
          <>
            <Keys />
            {can("agents.run") && <Tasks />}
            <Webhooks />
          </>
        )}
      </>
    );

  return (
    <section className="flex flex-col gap-6" data-testid="chaves">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("chaves.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("chaves.subtitulo")}</p>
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

function Keys() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const keys = useQuery({ queryKey: ["apiKeys", ...scope], queryFn: () => api.apiKeys.list(), retry: false });
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["notes.read"]);
  const [secret, setSecret] = useState<string | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["apiKeys"] });
  const create = useMutation({
    mutationFn: () => api.apiKeys.create({ name, scopes }),
    onSuccess: async (r) => {
      setSecret(r.secret);
      setName("");
      await refresh();
    },
  });
  const revoke = useMutation({ mutationFn: (id: string) => api.apiKeys.revoke({ id }), onSuccess: refresh });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && scopes.length > 0) create.mutate();
  };
  const failure = create.error ?? revoke.error ?? keys.error;
  const example = `curl -H "Authorization: Bearer ${secret ?? `wwa_${selection.environment}_…`}" ${globalThis.location.origin}/v1/notes`;

  return (
    <>
      <p className="m-0 text-sm text-[var(--text2)]">
        {t("chaves.ambiente", { ambiente: t(`ambienteTenant.${selection.environment}` as MessageKey) })} ·{" "}
        <a href="/v1/openapi.json" target="_blank" rel="noreferrer" className="text-[var(--accent)]">
          {t("chaves.documentacao")}
        </a>
      </p>
      <form onSubmit={submit} className={card}>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("chaves.nome")}
          <input
            data-testid="chave-nome"
            className={input}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="m-0 flex flex-wrap gap-x-5 gap-y-2 border-0 p-0">
          <legend className="mb-2 text-sm text-[var(--text2)]">{t("chaves.escopos")}</legend>
          {PUBLIC_SCOPES.map((p) => (
            <label key={p} className="flex items-center gap-2 text-[var(--text1)]">
              <input
                type="checkbox"
                checked={scopes.includes(p)}
                onChange={(e) => setScopes(e.target.checked ? [...scopes, p] : scopes.filter((x) => x !== p))}
              />
              {t(`permissao.${p}` as MessageKey)}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          data-testid="chave-criar"
          className={primary}
          disabled={create.isPending || name.trim() === "" || scopes.length === 0}
        >
          {t("chaves.criar")}
        </button>
        {secret && (
          <div className="flex flex-col gap-2 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]">
            <span>{t("chaves.segredo")}</span>
            <code data-testid="chave-segredo" className="break-all text-[var(--text1)]">
              {secret}
            </code>
          </div>
        )}
      </form>

      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}

      <div className={card}>
        {keys.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("chaves.vazio")}</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {keys.data?.map((k) => (
            <li key={k.id} data-testid="chave" className={row}>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{k.name}</span>
                <span className="text-xs text-[var(--text3)]">
                  <code>{k.prefix}…</code> · {k.scopes.map((s) => t(`permissao.${s}` as MessageKey)).join(", ")} ·{" "}
                  {k.lastUsedAt
                    ? t("chaves.ultimoUso", { data: formatDate(k.lastUsedAt, locale) })
                    : t("chaves.nuncaUsada")}
                </span>
              </div>
              {k.revokedAt ? (
                <span className="text-sm text-[var(--text3)]">{t("chaves.revogada")}</span>
              ) : (
                <button type="button" className={secondary} onClick={() => revoke.mutate(k.id)}>
                  {t("chaves.revogar")}
                </button>
              )}
            </li>
          ))}
        </ul>
        <span className="text-xs text-[var(--text3)]">{t("chaves.exemplo")}</span>
        <code className="break-all rounded-[14px] bg-[var(--surface2)] px-4 py-3 text-sm">{example}</code>
      </div>
    </>
  );
}

/** Mandar uma tarefa para um agente pela API (spec 107): o comando pronto para o agente escolhido. */
function Tasks() {
  const { t } = usePreferences();
  const selection = useSelection();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const list = agents.data?.agents;
  const [chosen, setChosen] = useState("");
  const [copied, setCopied] = useState(false);
  const agent = list?.find((a) => a.id === chosen) ?? list?.[0];
  if (list === undefined) return null;
  const body = { input: t("tarefasApi.pedido"), stream: true, metadata: { agent_id: agent?.id } };
  const command = [
    `curl -N ${globalThis.location.origin}/v1/responses \\`,
    `  -H "Authorization: Bearer $WWA_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${JSON.stringify(body).replaceAll("'", "\\u0027")}'`,
  ].join("\n");
  return (
    <div className={card} data-testid="tarefas-api">
      <h2 className="m-0 text-xl font-medium">{t("tarefasApi.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("tarefasApi.texto")}</p>
      {agent === undefined ? (
        <p className="m-0 text-[var(--text2)]">{t("tarefasApi.semAgentes")}</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("tarefasApi.agente")}
            <select
              data-testid="tarefas-api-agente"
              className={input}
              value={agent.id}
              onChange={(e) => {
                setChosen(e.target.value);
                setCopied(false);
              }}
            >
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <pre
            data-testid="tarefas-api-comando"
            className="m-0 whitespace-pre-wrap break-all rounded-[14px] bg-[var(--surface2)] px-4 py-3 text-sm"
          >
            <code>{command}</code>
          </pre>
          <button
            type="button"
            className={`${secondary} self-start`}
            onClick={() =>
              navigator.clipboard.writeText(command).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? t("tarefasApi.copiado") : t("tarefasApi.copiar")}
          </button>
        </>
      )}
    </div>
  );
}

const WEBHOOK_EVENTS = ["note.created", "note.updated", "note.deleted"] as const;

/** Webhooks de saída do workspace e ambiente selecionados (spec 007): endereço, eventos, segredo uma vez e entregas. */
function Webhooks() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const hooks = useQuery({
    queryKey: ["webhooks", ...scope],
    queryFn: () => api.webhooks.list(),
    retry: false,
    refetchInterval: 2000,
  });
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["note.created"]);
  const [secret, setSecret] = useState<string | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["webhooks"] });
  const create = useMutation({
    mutationFn: () => api.webhooks.create({ url, events }),
    onSuccess: async (r) => {
      setSecret(r.secret);
      setUrl("");
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.webhooks.remove({ id }), onSuccess: refresh });
  const redeliver = useMutation({ mutationFn: (id: string) => api.webhooks.redeliver({ id }), onSuccess: refresh });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (url.trim() !== "" && events.length > 0) create.mutate();
  };
  const failure = create.error ?? remove.error ?? redeliver.error ?? hooks.error;
  const eventLabel = (e: string) => t(`evento.${e}` as MessageKey);

  return (
    <div className={card} data-testid="webhooks">
      <h2 className="m-0 text-xl font-medium">{t("webhooks.titulo")}</h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("webhooks.url")}
          <input
            data-testid="webhook-url"
            className={input}
            type="url"
            value={url}
            maxLength={2048}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <fieldset className="m-0 flex flex-wrap gap-x-5 gap-y-2 border-0 p-0">
          <legend className="mb-2 text-sm text-[var(--text2)]">{t("webhooks.eventos")}</legend>
          {WEBHOOK_EVENTS.map((e) => (
            <label key={e} className="flex items-center gap-2 text-[var(--text1)]">
              <input
                type="checkbox"
                checked={events.includes(e)}
                onChange={(ev) => setEvents(ev.target.checked ? [...events, e] : events.filter((x) => x !== e))}
              />
              {eventLabel(e)}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          data-testid="webhook-criar"
          className={primary}
          disabled={create.isPending || url.trim() === "" || events.length === 0}
        >
          {t("webhooks.criar")}
        </button>
        {secret && (
          <div className="flex flex-col gap-2 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]">
            <span>{t("webhooks.segredo")}</span>
            <code data-testid="webhook-segredo" className="break-all text-[var(--text1)]">
              {secret}
            </code>
          </div>
        )}
      </form>
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}
      {hooks.data?.endpoints.length === 0 && <p className="m-0 text-[var(--text2)]">{t("webhooks.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {hooks.data?.endpoints.map((e) => (
          <li key={e.id} data-testid="webhook" className={row}>
            <div className="flex min-w-0 flex-col gap-1">
              <code className="break-all text-sm">{e.url}</code>
              <span className="text-xs text-[var(--text3)]">{e.events.map(eventLabel).join(", ")}</span>
            </div>
            <button type="button" className={secondary} onClick={() => remove.mutate(e.id)}>
              {t("acessos.remover")}
            </button>
          </li>
        ))}
      </ul>
      {(hooks.data?.deliveries.length ?? 0) > 0 && (
        <>
          <h3 className="m-0 text-base font-medium">{t("webhooks.entregas")}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {hooks.data?.deliveries.map((d) => (
              <li key={d.id} data-testid="webhook-entrega" className={row}>
                <span>
                  {eventLabel(d.eventType)} · {t(`webhooks.status.${d.status}` as MessageKey)}
                  {d.lastStatusCode === null ? "" : ` · HTTP ${d.lastStatusCode}`}
                </span>
                <span className="flex items-center gap-3 text-xs text-[var(--text3)]">
                  {t("webhooks.tentativas", { n: d.attempts })} · {formatDate(d.createdAt, locale)}
                  {(d.status === "failed" || d.status === "delivered") && (
                    <button type="button" className={secondary} onClick={() => redeliver.mutate(d.id)}>
                      {t("webhooks.reenviar")}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

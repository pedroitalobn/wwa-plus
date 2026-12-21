import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { McpConnection } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "./api.ts";
import { Failure } from "./gate.tsx";
import { usePermissions } from "./permissions.ts";
import { useApps } from "./queries.ts";
import { field, input, secondary } from "./styles.ts";

const RETURN = "wwa.oauth-return";
/** Para onde voltar depois de autorizar um app no site dele. */
export function takeReturn(): string | null {
  try {
    const path = globalThis.sessionStorage?.getItem(RETURN) ?? null;
    globalThis.sessionStorage?.removeItem(RETURN);
    return path !== null && /^\/(new-agent|agents\/[0-9a-f-]{36}|connections)$/.test(path) ? path : null;
  } catch {
    return null;
  }
}
function keepReturn() {
  try {
    globalThis.sessionStorage?.setItem(RETURN, globalThis.location.pathname);
  } catch {
    // sem armazenamento: a volta cai em Conexões
  }
}

const same = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

interface Row {
  readonly key: string;
  readonly name: string;
  readonly url: string | null;
  readonly connection: McpConnection | undefined;
}

/**
 * Apps que o agente pode usar (spec 138): os sugeridos primeiro, com conectar na hora. Marcar libera o app para este agente; as ações sem
 * volta continuam pedindo aprovação.
 */
export function AppList({
  suggested = [],
  chosen,
  onChoose,
  busy = false,
}: {
  suggested?: readonly string[];
  chosen: readonly string[];
  onChoose: (ids: string[]) => void;
  busy?: boolean;
}) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const canManage = usePermissions().can("agents.manage");
  const { catalog, connections } = useApps();
  const [all, setAll] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const own = (connections.data?.connections ?? []).filter((c) => c.scope === "workspace" && c.status !== "revoked");
  const apps = catalog.data ?? [];

  const follow = async (r: { connection: McpConnection; authorizationUrl: string | null }) => {
    if (!chosen.includes(r.connection.id)) onChoose([...chosen, r.connection.id]);
    await client.invalidateQueries({ queryKey: ["mcp"] });
    if (r.authorizationUrl !== null) {
      keepReturn();
      globalThis.location.assign(r.authorizationUrl);
    }
  };
  const connect = useMutation({
    mutationFn: (app: { name: string; url: string }) => api.mcp.connect(app),
    onSuccess: async (r) => {
      setName("");
      setUrl("");
      await follow(r);
    },
  });
  const authorize = useMutation({ mutationFn: (id: string) => api.mcp.refresh({ id }), onSuccess: follow });

  const rows: Row[] = [
    ...apps.map((a) => ({
      key: a.id,
      name: a.name,
      url: a.url,
      connection: a.url === null ? undefined : own.find((c) => same(c.url, a.url ?? "")),
    })),
    ...own
      .filter((c) => !apps.some((a) => a.url !== null && same(c.url, a.url)))
      .map((c) => ({ key: c.id, name: c.name, url: c.url, connection: c })),
  ];
  const first = (r: Row) => suggested.includes(r.key) || r.connection !== undefined;
  const order = (r: Row) => {
    const i = suggested.indexOf(r.key);
    return i === -1 ? suggested.length : i;
  };
  const top = rows.filter(first).sort((a, b) => order(a) - order(b));
  const rest = rows.filter((r) => !first(r)).sort((a, b) => Number(a.url === null) - Number(b.url === null));
  const shown = all ? [...top, ...rest] : top;
  const pending = connect.isPending || authorize.isPending || busy;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && url.trim() !== "") connect.mutate({ name, url });
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-col p-0" data-testid="apps-agente">
        {shown.map((r) => (
          <li
            key={r.key}
            data-testid="app-linha"
            data-app={r.key}
            className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] py-2 last:border-b-0"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.name}</span>
              {suggested.includes(r.key) && (
                <span className="block text-xs text-[var(--text3)]">{t("apps.sugerido")}</span>
              )}
            </span>
            <AppAction
              row={r}
              chosen={r.connection !== undefined && chosen.includes(r.connection.id)}
              disabled={pending || !canManage}
              onToggle={(id, on) => onChoose(on ? [...chosen, id] : chosen.filter((c) => c !== id))}
              onConnect={() => r.url !== null && connect.mutate({ name: r.name, url: r.url })}
              onAuthorize={(id) => authorize.mutate(id)}
            />
          </li>
        ))}
      </ul>
      <Failure error={connect.error ?? authorize.error ?? connections.error} />
      {rest.length > 0 && (
        <button
          type="button"
          data-testid="apps-todos"
          className={`${secondary} self-start`}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? t("agentes.time.menos") : t("apps.verTodos", { n: rows.length })}
        </button>
      )}
      {all && canManage && (
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-[20px] bg-[var(--surface2)] p-4">
          <p className="m-0 text-sm text-[var(--text2)]">{t("apps.outro")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}>
              {t("conexoes.nome")}
              <input
                data-testid="app-nome"
                className={input}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className={field}>
              {t("conexoes.url")}
              <input
                data-testid="app-url"
                className={input}
                type="url"
                maxLength={2048}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
          </div>
          <button
            type="submit"
            data-testid="app-conectar-url"
            className={`${secondary} self-start`}
            disabled={pending || name.trim() === "" || url.trim() === ""}
          >
            {t("conexoes.conectar")}
          </button>
        </form>
      )}
    </div>
  );
}

function AppAction({
  row,
  chosen,
  disabled,
  onToggle,
  onConnect,
  onAuthorize,
}: {
  row: Row;
  chosen: boolean;
  disabled: boolean;
  onToggle: (id: string, on: boolean) => void;
  onConnect: () => void;
  onAuthorize: (id: string) => void;
}) {
  const { t } = usePreferences();
  const { connection } = row;
  if (connection?.status === "active")
    return (
      <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-[var(--text2)]">
        {t("apps.usar")}
        <input
          type="checkbox"
          data-testid="app-usar"
          className="size-4 accent-[var(--accent)]"
          aria-label={t("apps.usarNome", { nome: row.name })}
          checked={chosen}
          disabled={disabled}
          onChange={(e) => onToggle(connection.id, e.target.checked)}
        />
      </label>
    );
  if (connection !== undefined)
    return (
      <button
        type="button"
        data-testid="app-autorizar"
        className={secondary}
        aria-label={t("apps.autorizarNome", { nome: row.name })}
        disabled={disabled}
        onClick={() => onAuthorize(connection.id)}
      >
        {t("apps.autorizar")}
      </button>
    );
  if (row.url === null) return <span className="shrink-0 text-sm text-[var(--text3)]">{t("apps.emBreve")}</span>;
  return (
    <button
      type="button"
      data-testid="app-conectar"
      className={secondary}
      aria-label={t("apps.conectarNome", { nome: row.name })}
      disabled={disabled}
      onClick={onConnect}
    >
      {t("conexoes.conectar")}
    </button>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProxyKind, ProxyTestResult, ScrapeResult } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach, workspacesOf } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const kinds: readonly ProxyKind[] = ["http", "https", "socks5"];

/** Valor do seletor de proxy: padrão do workspace, sem proxy, ou o id de um perfil. */
const DEFAULT = "__padrao__";
const NONE = "__nenhum__";

function useScope() {
  const s = useSelection();
  return [s.devUserId, s.workspaceId, s.environment] as const;
}

/** Tela "Web" do workspace: raspagem com Crawl4AI e perfis de proxy (spec 156). */
export function WebPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const reach = useReach();
  const session = useSession();
  const workspace = workspacesOf(reach.data).find((w) => w.id === selection.workspaceId);
  const { ready, can } = usePermissions();
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("web.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("web.subtitulo")}</p>
      </div>
      {(selection.devUserId === undefined && session.data === null) || workspace === undefined ? (
        <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
          {t(
            selection.devUserId === undefined && session.data === null
              ? "workspace.semIdentidade"
              : "workspace.semWorkspace",
          )}
        </p>
      ) : !ready ? null : !can("web.scrape") ? (
        <p role="status" data-testid="sem-permissao" className={`m-0 ${card} text-[var(--text2)]`}>
          {t("erro.semPermissao")}
        </p>
      ) : (
        <>
          <Scrape />
          {can("proxies.manage") && <Proxies />}
        </>
      )}
    </section>
  );
}

function Scrape() {
  const { t } = usePreferences();
  const scope = useScope();
  const proxies = useQuery({ queryKey: ["proxies", ...scope], queryFn: () => api.proxies.list(), retry: false });
  const [url, setUrl] = useState("");
  const [proxy, setProxy] = useState(DEFAULT);
  const scrape = useMutation({
    mutationFn: (): Promise<ScrapeResult> =>
      api.web.scrape({
        url: url.trim(),
        ...(proxy === DEFAULT ? {} : { proxyProfileId: proxy === NONE ? null : proxy }),
      }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (url.trim() !== "") scrape.mutate();
  };
  const failure = scrape.error;
  const failureKey =
    failure && typeof failure === "object" && "code" in failure && failure.code === "BAD_REQUEST"
      ? "web.erro.urlInvalida"
      : errorKey(failure);
  const result = scrape.data;

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className={card}>
        <label className={label}>
          {t("web.url")}
          <input
            data-testid="scrape-url"
            className={input}
            type="url"
            inputMode="url"
            value={url}
            maxLength={2048}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className={label}>
            {t("web.proxy")}
            <select
              data-testid="scrape-proxy"
              className={input}
              value={proxy}
              onChange={(e) => setProxy(e.target.value)}
            >
              <option value={DEFAULT}>{t("web.proxyPadrao")}</option>
              <option value={NONE}>{t("web.semProxy")}</option>
              {proxies.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            data-testid="scrape-submit"
            disabled={scrape.isPending || url.trim() === ""}
            className={primary}
          >
            {t(scrape.isPending ? "web.rasparando" : "web.raspar")}
          </button>
        </div>
      </form>

      {failure && (
        <p role="alert" data-testid="scrape-error" className="m-0 text-[var(--error)]">
          {t(failureKey)}
        </p>
      )}

      {result && !scrape.isPending && (
        <article data-testid="scrape-result" className={card}>
          <h2 data-testid="scrape-title" className="m-0 text-2xl font-medium">
            {result.title || result.finalUrl}
          </h2>
          <p className="m-0 break-all text-sm text-[var(--text3)]">
            {result.finalUrl} ·{" "}
            {t("web.meta", {
              status: result.status,
              ms: result.durationMs,
              links: result.links.internal.length + result.links.external.length,
            })}
          </p>
          {result.truncated && <p className="m-0 text-sm text-[var(--warning)]">{t("web.cortado")}</p>}
          <pre
            data-testid="scrape-markdown"
            className="m-0 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-[14px] bg-[var(--surface2)] p-4 text-sm"
          >
            {result.markdown}
          </pre>
        </article>
      )}
    </div>
  );
}

function Proxies() {
  const { t } = usePreferences();
  const scope = useScope();
  const client = useQueryClient();
  const proxies = useQuery({ queryKey: ["proxies", ...scope], queryFn: () => api.proxies.list(), retry: false });
  const [form, setForm] = useState({
    name: "",
    kind: "http" as ProxyKind,
    host: "",
    port: "3128",
    username: "",
    password: "",
    isDefault: false,
  });
  const [tests, setTests] = useState<Record<string, ProxyTestResult | { error: unknown } | "pending">>({});
  const refresh = () => client.invalidateQueries({ queryKey: ["proxies"] });
  const create = useMutation({
    mutationFn: () =>
      api.proxies.create({
        name: form.name.trim(),
        kind: form.kind,
        host: form.host.trim(),
        port: Number(form.port),
        isDefault: form.isDefault,
        ...(form.username ? { username: form.username } : {}),
        ...(form.password ? { password: form.password } : {}),
      }),
    onSuccess: async () => {
      setForm({ name: "", kind: "http", host: "", port: "3128", username: "", password: "", isDefault: false });
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.proxies.remove({ id }), onSuccess: refresh });
  const runTest = async (id: string) => {
    setTests((all) => ({ ...all, [id]: "pending" }));
    try {
      const result = await api.proxies.test({ id });
      setTests((all) => ({ ...all, [id]: result }));
    } catch (error) {
      setTests((all) => ({ ...all, [id]: { error } }));
    }
  };
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const failure = create.error ?? remove.error ?? proxies.error;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="m-0 text-2xl font-medium">
        <Rich text={t("proxies.titulo")} />
      </h2>

      {proxies.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("proxies.vazio")}</p>}
      <ul data-testid="proxies" className="m-0 flex list-none flex-col gap-2 p-0">
        {proxies.data?.map((p) => {
          const test = tests[p.id];
          return (
            <li
              key={p.id}
              data-testid="proxy"
              className="flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  <span className="break-all text-sm text-[var(--text3)]">
                    {p.kind}://{p.host}:{p.port}
                  </span>
                  {p.isDefault && (
                    <span className="rounded-full bg-[var(--accent-subtle)] px-2 py-0.5 text-xs text-[var(--accent)]">
                      {t("proxies.etiquetaPadrao")}
                    </span>
                  )}
                  {p.hasCredentials && (
                    <span className="text-xs text-[var(--text3)]">{t("proxies.etiquetaCredenciais")}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    data-testid="proxy-test"
                    className={secondary}
                    disabled={test === "pending"}
                    onClick={() => runTest(p.id)}
                  >
                    {t(test === "pending" ? "proxies.testando" : "proxies.testar")}
                  </button>
                  <button type="button" className={secondary} onClick={() => remove.mutate(p.id)}>
                    {t("proxies.remover")}
                  </button>
                </div>
              </div>
              {test !== undefined && test !== "pending" && (
                <p
                  data-testid="proxy-test-result"
                  className={`m-0 text-sm ${"error" in test ? "text-[var(--error)]" : "text-[var(--success)]"}`}
                >
                  {"error" in test
                    ? t(errorKey(test.error))
                    : t("proxies.ok", { ms: test.durationMs, amostra: test.sample.slice(0, 120) })}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <form
        className={card}
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            {t("proxies.nome")}
            <input
              data-testid="proxy-name"
              className={input}
              maxLength={80}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
            />
          </label>
          <label className={label}>
            {t("proxies.tipo")}
            <select
              data-testid="proxy-kind"
              className={input}
              value={form.kind}
              onChange={(e) => set("kind", e.target.value as ProxyKind)}
            >
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {kind.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t("proxies.host")}
            <input
              data-testid="proxy-host"
              className={input}
              maxLength={255}
              value={form.host}
              onChange={(e) => set("host", e.target.value)}
            />
          </label>
          <label className={label}>
            {t("proxies.porta")}
            <input
              data-testid="proxy-port"
              className={input}
              type="number"
              min={1}
              max={65535}
              value={form.port}
              onChange={(e) => set("port", e.target.value)}
            />
          </label>
          <label className={label}>
            {t("proxies.usuario")}
            <input
              data-testid="proxy-username"
              className={input}
              autoComplete="off"
              maxLength={300}
              value={form.username}
              onChange={(e) => set("username", e.target.value)}
            />
          </label>
          <label className={label}>
            {t("proxies.senha")}
            <input
              data-testid="proxy-password"
              className={input}
              type="password"
              autoComplete="new-password"
              maxLength={300}
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-[var(--text2)]">
          <input
            data-testid="proxy-default"
            type="checkbox"
            checked={form.isDefault}
            onChange={(e) => set("isDefault", e.target.checked)}
          />
          {t("proxies.padrao")}
        </label>
        <p className="m-0 text-xs text-[var(--text3)]">{t("proxies.senhaAviso")}</p>
        <button
          type="submit"
          data-testid="proxy-create"
          disabled={create.isPending || form.name.trim() === "" || form.host.trim() === ""}
          className={primary}
        >
          {t("proxies.criar")}
        </button>
      </form>

      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}
    </section>
  );
}

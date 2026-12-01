import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { MiniApp, Publication } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { MiniAppFrame } from "../miniapp-frame.tsx";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-24 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 shrink-0 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-9 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-4 text-sm text-[var(--text1)] disabled:opacity-50";

/**
 * Mini apps (specs 122 e 123): o app que o agente escreveu roda isolado; nada funciona antes de uma pessoa aprovar as capacidades do
 * manifesto; publicar fora da empresa pede a aprovação de quem gerencia agentes, vendo a checagem de dados sensíveis.
 */
export function MiniAppsPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Apps />;
  return (
    <section className="flex flex-col gap-6" data-testid="mini-apps">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("miniapps.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("miniapps.subtitulo")}</p>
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

function Apps() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const list = useQuery({
    queryKey: ["mini-apps", ...scope],
    queryFn: () => api.miniApps.list(),
    retry: false,
    refetchInterval: 2000,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const current = chosen ?? list.data?.[0]?.id ?? null;
  if (list.data?.length === 0) return <Plain text={t("miniapps.vazio")} />;
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <ul className="m-0 flex list-none flex-col gap-1 p-0 lg:w-72">
        {list.data?.map((a: MiniApp) => (
          <li key={a.id}>
            <button
              type="button"
              data-testid="mini-app-item"
              aria-pressed={current === a.id}
              onClick={() => setChosen(a.id)}
              className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-[14px] border-0 px-3 py-2 text-left text-[var(--text1)] ${
                current === a.id ? "bg-[var(--surface3)]" : "bg-transparent"
              }`}
            >
              <span className="truncate font-medium">{a.title}</span>
              <span className="text-xs text-[var(--text2)]">
                v{a.currentVersion} · {formatDate(a.updatedAt, locale)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 flex-1">{current !== null && <Viewer key={current} id={current} />}</div>
    </div>
  );
}

function Viewer({ id }: { id: string }) {
  const { t } = usePreferences();
  const { can } = usePermissions();
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["mini-app", id],
    queryFn: () => api.miniApps.get({ id }),
    retry: false,
    refetchInterval: 2000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["mini-app", id] });
  const approve = useMutation({ mutationFn: () => api.miniApps.approve({ id }), onSuccess: refresh });
  const [days, setDays] = useState(7);
  const publish = useMutation({ mutationFn: () => api.miniApps.publish({ id, days }), onSuccess: refresh });
  if (view.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(view.error))}
      </p>
    );
  }
  if (view.data === undefined) return null;
  const { app, approved, versions, publications } = view.data;
  const version = versions.find((v) => v.version === app.currentVersion) ?? versions.at(-1);
  if (version === undefined) return null;
  const canManage = can("agents.manage");
  return (
    <div className="flex flex-col gap-4" data-testid="mini-app-aberto">
      <div className={card} data-testid="mini-app-capacidades">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 flex-1 text-xl font-medium">{app.title}</h2>
          <span
            data-testid="mini-app-estado"
            className={`rounded-full px-3 py-1 text-sm ${
              approved ? "bg-[var(--success-bg)] text-[var(--success)]" : "bg-[var(--warning-bg)] text-[var(--warning)]"
            }`}
          >
            {approved ? t("miniapps.aprovado") : t("miniapps.aguardando")}
          </span>
        </div>
        <p className="m-0 text-sm text-[var(--text2)]">{t("miniapps.capacidadesDica")}</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {version.capabilities.map((c) => (
            <li
              key={c}
              data-testid="mini-app-capacidade"
              className="flex flex-col rounded-[14px] bg-[var(--surface2)] px-3 py-2"
            >
              <span className="font-mono text-sm">{c}</span>
              <span className="text-sm text-[var(--text2)]">{t(`miniapps.cap.${c}` as MessageKey)}</span>
            </li>
          ))}
        </ul>
        {!approved &&
          (canManage ? (
            <button
              type="button"
              data-testid="mini-app-aprovar"
              className={primary}
              disabled={approve.isPending}
              onClick={() => approve.mutate()}
            >
              {t("miniapps.aprovarCapacidades")}
            </button>
          ) : (
            <p className="m-0 text-sm text-[var(--text2)]">{t("miniapps.pecaAprovacao")}</p>
          ))}
      </div>

      <MiniAppFrame
        key={`${version.version}-${approved}`}
        title={app.title}
        source={version.source}
        call={(capability, method, args) => api.miniApps.call({ id, capability, method, args })}
      />

      <div className={card} data-testid="mini-app-publicar">
        <h3 className="m-0 text-lg font-medium">{t("miniapps.publicar")}</h3>
        <p className="m-0 text-sm text-[var(--text2)]">{t("miniapps.publicarDica")}</p>
        {approved ? (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("miniapps.validade")}
              <input
                type="number"
                min={1}
                max={90}
                data-testid="mini-app-dias"
                className={input}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              data-testid="mini-app-pedir-publicacao"
              className={primary}
              disabled={publish.isPending}
              onClick={() => publish.mutate()}
            >
              {t("miniapps.pedirPublicacao")}
            </button>
          </div>
        ) : (
          <p className="m-0 text-sm text-[var(--text3)]">{t("miniapps.publicarAntes")}</p>
        )}
        {publish.error && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(publish.error))}
          </p>
        )}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {publications.map((p) => (
            <PublicationCard key={p.id} publication={p} canManage={canManage} onChange={refresh} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function PublicationCard({
  publication: p,
  canManage,
  onChange,
}: {
  publication: Publication;
  canManage: boolean;
  onChange: () => void;
}) {
  const { t, locale } = usePreferences();
  const [confirmed, setConfirmed] = useState(false);
  const decide = useMutation({
    mutationFn: (decision: "approve" | "reject" | "revoke") =>
      api.miniApps.decide({ id: p.id, decision, confirmFindings: confirmed }),
    onSuccess: onChange,
  });
  const blocked = p.findings.some((f) => f.kind === "segredo");
  const link = `${window.location.origin}/p/${p.token}`;
  return (
    <li
      data-testid="publicacao"
      data-status={p.status}
      className="flex flex-col gap-2 rounded-[20px] bg-[var(--surface2)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t(`miniapps.status.${p.status}` as MessageKey)}</span>
        <span className="text-xs text-[var(--text3)]">
          {t("miniapps.ate", { data: formatDate(p.expiresAt, locale) })} · v{p.version}
        </span>
      </div>
      <div data-testid="checagem" className="flex flex-col gap-1">
        <span className="text-sm text-[var(--text2)]">
          {p.findings.length === 0
            ? t("miniapps.checagemLimpa")
            : t("miniapps.checagemAchou", { count: p.findings.length })}
        </span>
        {p.findings.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {p.findings.map((f) => (
              <li key={`${f.kind}-${f.where}-${f.excerpt}`} data-testid="achado" data-kind={f.kind} className="text-sm">
                <span className={f.kind === "segredo" ? "text-[var(--error)]" : "text-[var(--warning)]"}>
                  {t(`miniapps.achado.${f.kind}` as MessageKey)}
                </span>{" "}
                · {f.where} · <span className="font-mono">{f.excerpt}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {p.status === "pending" &&
        (canManage ? (
          <div className="flex flex-col gap-2">
            {blocked ? (
              <p role="status" className="m-0 text-sm text-[var(--error)]">
                {t("miniapps.bloqueado")}
              </p>
            ) : (
              p.findings.length > 0 && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    data-testid="publicacao-confirmar"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  {t("miniapps.confirmarAchados")}
                </label>
              )
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="publicacao-aprovar"
                className="h-9 cursor-pointer rounded-full border-0 bg-[var(--human)] px-4 text-sm font-medium text-white disabled:opacity-50"
                disabled={blocked || (p.findings.length > 0 && !confirmed) || decide.isPending}
                onClick={() => decide.mutate("approve")}
              >
                {t("miniapps.aprovarPublicacao")}
              </button>
              <button
                type="button"
                data-testid="publicacao-recusar"
                className={secondary}
                disabled={decide.isPending}
                onClick={() => decide.mutate("reject")}
              >
                {t("miniapps.recusar")}
              </button>
            </div>
          </div>
        ) : (
          <p className="m-0 text-sm text-[var(--text2)]">{t("miniapps.aguardandoPublicacao")}</p>
        ))}
      {p.status === "active" && (
        <div className="flex flex-wrap items-center gap-2">
          <a
            data-testid="publicacao-link"
            href={link}
            target="_blank"
            rel="noreferrer"
            className="break-all text-[var(--accent)]"
          >
            {link}
          </a>
          {canManage && (
            <button
              type="button"
              data-testid="publicacao-revogar"
              className={secondary}
              disabled={decide.isPending}
              onClick={() => decide.mutate("revoke")}
            >
              {t("miniapps.revogar")}
            </button>
          )}
        </div>
      )}
      {decide.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(decide.error))}
        </p>
      )}
    </li>
  );
}

/** Página do visitante de fora (spec 123): só o mini app, sem a plataforma em volta. */
export function PublicMiniAppPage({ token }: { token: string }) {
  const { t, locale } = usePreferences();
  const app = useQuery({
    queryKey: ["public-app", token],
    queryFn: () => api.miniApps.openPublic({ token }),
    retry: false,
  });
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-3 px-4 py-8" data-testid="pagina-publica">
      {app.isError && (
        <p role="status" data-testid="publica-indisponivel" className={`m-0 ${card} text-[var(--text2)]`}>
          {t("miniapps.linkIndisponivel")}
        </p>
      )}
      {app.data !== undefined && (
        <>
          <MiniAppFrame
            title={app.data.title}
            source={app.data.source}
            call={(capability, method, args) => api.miniApps.callPublic({ token, capability, method, args })}
          />
          <p className="m-0 text-center text-xs text-[var(--text3)]">
            {t("miniapps.publicoRodape", { data: formatDate(app.data.expiresAt, locale) })}
          </p>
        </>
      )}
    </main>
  );
}

import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { formatDate } from "@wwa/i18n";
import { Rich, usePreferences } from "@wwa/ui";
import { auth, useRefreshIdentity, useSession } from "./auth.ts";
import { ContextBar, useReach, workspacesOf } from "./context-bar.tsx";
import { usePermissions } from "./permissions.ts";
import { Preferences } from "./routes/preferences.tsx";
import { useSelection } from "./selection.ts";

const link = "rounded-full px-4 py-1.5 text-sm font-medium text-[var(--text2)] no-underline";
const active = "bg-[var(--surface2)] text-[var(--text1)]";

/** Moldura comum: marca, navegação, barra de contexto (organização, workspace, ambiente) e preferências. */
export function Shell() {
  const { t } = usePreferences();
  const session = useSession();
  const refresh = useRefreshIdentity();
  const navigate = useNavigate();
  const { can, canInOrg } = usePermissions();
  const signOut = async () => {
    await auth.signOut();
    await refresh();
    await navigate({ to: "/entrar" });
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-4 py-10 sm:px-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-2xl font-medium tracking-tight">
              <Rich text={t("app.marca")} />
            </span>
            <nav className="flex gap-1">
              <Link
                to="/"
                data-testid="nav-workspace"
                className={link}
                activeProps={{ className: active }}
                activeOptions={{ exact: true }}
              >
                {t("nav.workspace")}
              </Link>
              {can("web.scrape") && (
                <Link to="/web" data-testid="nav-web" className={link} activeProps={{ className: active }}>
                  {t("nav.web")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/agentes" data-testid="nav-agentes" className={link} activeProps={{ className: active }}>
                  {t("nav.agentes")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/inbox" data-testid="nav-inbox" className={link} activeProps={{ className: active }}>
                  {t("nav.inbox")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/galeria" data-testid="nav-galeria" className={link} activeProps={{ className: active }}>
                  {t("nav.galeria")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/para-mim" data-testid="nav-para-mim" className={link} activeProps={{ className: active }}>
                  {t("nav.paraMim")}
                </Link>
              )}
              {can("agents.run") && (
                <Link
                  to="/meus-agentes"
                  data-testid="nav-meus-agentes"
                  className={link}
                  activeProps={{ className: active }}
                >
                  {t("nav.meusAgentes")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/time" data-testid="nav-time" className={link} activeProps={{ className: active }}>
                  {t("nav.time")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/artefatos" data-testid="nav-artefatos" className={link} activeProps={{ className: active }}>
                  {t("nav.artefatos")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/apps" data-testid="nav-apps" className={link} activeProps={{ className: active }}>
                  {t("nav.apps")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/skills" data-testid="nav-skills" className={link} activeProps={{ className: active }}>
                  {t("nav.skills")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/painel" data-testid="nav-painel" className={link} activeProps={{ className: active }}>
                  {t("nav.painel")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/mapa" data-testid="nav-mapa" className={link} activeProps={{ className: active }}>
                  {t("nav.mapa")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/tabelas" data-testid="nav-tabelas" className={link} activeProps={{ className: active }}>
                  {t("nav.tabelas")}
                </Link>
              )}
              {(can("agents.run") || can("live.tv")) && (
                <Link to="/ao-vivo" data-testid="nav-ao-vivo" className={link} activeProps={{ className: active }}>
                  {t("nav.aoVivo")}
                </Link>
              )}
              {can("agents.run") && (
                <Link to="/conexoes" data-testid="nav-conexoes" className={link} activeProps={{ className: active }}>
                  {t("nav.conexoes")}
                </Link>
              )}
              {(canInOrg("access.manage") || (canInOrg("teams.manage") && canInOrg("members.read"))) && (
                <Link to="/acessos" data-testid="nav-acessos" className={link} activeProps={{ className: active }}>
                  {t("nav.acessos")}
                </Link>
              )}
              {canInOrg("billing.manage") && (
                <Link to="/cobranca" data-testid="nav-cobranca" className={link} activeProps={{ className: active }}>
                  {t("nav.cobranca")}
                </Link>
              )}
              {can("api_keys.manage") && (
                <Link to="/desenvolvedores" data-testid="nav-api" className={link} activeProps={{ className: active }}>
                  {t("nav.desenvolvedores")}
                </Link>
              )}
              <Link to="/ajustes" data-testid="nav-ajustes" className={link} activeProps={{ className: active }}>
                {t("nav.ajustes")}
              </Link>
              <Link to="/status" className={link} activeProps={{ className: active }}>
                {t("nav.status")}
              </Link>
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {session.data ? (
              <>
                <Link to="/seguranca" data-testid="nav-user" className={link} activeProps={{ className: active }}>
                  {session.data.user.name}
                </Link>
                <button
                  type="button"
                  data-testid="nav-sair"
                  onClick={signOut}
                  className={`${link} cursor-pointer border-0 bg-transparent`}
                >
                  {t("nav.sair")}
                </button>
              </>
            ) : (
              <Link to="/entrar" data-testid="nav-entrar" className={link} activeProps={{ className: active }}>
                {t("nav.entrar")}
              </Link>
            )}
            <Preferences />
          </div>
        </div>
        <ContextBar />
        <SupportNotice />
      </header>
      <Outlet />
    </main>
  );
}

/** Aviso enquanto o suporte WWA tem acesso de leitura à organização do workspace escolhido (spec 008). */
function SupportNotice() {
  const { t, locale } = usePreferences();
  const reach = useReach();
  const selection = useSelection();
  const organization = workspacesOf(reach.data).find((w) => w.id === selection.workspaceId)?.organization;
  const access = organization?.supportAccess;
  if (organization === undefined || access === null || access === undefined) return null;
  return (
    <p
      role="status"
      data-testid="aviso-suporte"
      className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]"
    >
      {t("suporte.aviso", {
        organizacao: organization.name,
        hora: formatDate(access.until, locale),
        motivo: access.reason,
      })}
    </p>
  );
}

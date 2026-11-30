import { Link, Outlet } from "@tanstack/react-router";
import { Rich, usePreferences } from "@wwa/ui";
import { ContextBar } from "./context-bar.tsx";
import { Preferences } from "./routes/preferences.tsx";

const link = "rounded-full px-4 py-1.5 text-sm font-medium text-[var(--text2)] no-underline";
const active = "bg-[var(--surface2)] text-[var(--text1)]";

/** Moldura comum: marca, navegação, barra de contexto (organização, workspace, ambiente) e preferências. */
export function Shell() {
  const { t } = usePreferences();
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-4 py-10 sm:px-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-2xl font-medium tracking-tight">
              <Rich text={t("app.marca")} />
            </span>
            <nav className="flex gap-1">
              <Link to="/" className={link} activeProps={{ className: active }} activeOptions={{ exact: true }}>
                {t("nav.workspace")}
              </Link>
              <Link to="/web" className={link} activeProps={{ className: active }}>
                {t("nav.web")}
              </Link>
              <Link to="/status" className={link} activeProps={{ className: active }}>
                {t("nav.status")}
              </Link>
            </nav>
          </div>
          <Preferences />
        </div>
        <ContextBar />
      </header>
      <Outlet />
    </main>
  );
}

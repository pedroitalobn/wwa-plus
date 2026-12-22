import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { formatDate } from "@wwa/i18n";
import { Rich, usePreferences } from "@wwa/ui";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AttentionPill } from "./attention.tsx";
import { auth, useRefreshIdentity } from "./auth.ts";
import { useReach, useWorkspaceFallback, workspacesOf } from "./context-bar.tsx";
import { useSelection } from "./selection.ts";
import { Sidebar } from "./sidebar.tsx";
import { secondary } from "./styles.ts";

const WIDE = "(min-width: 1024px)";
const useWide = () =>
  useSyncExternalStore(
    (listener) => {
      const query = globalThis.matchMedia(WIDE);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => globalThis.matchMedia(WIDE).matches,
  );

/** Moldura do app (spec 118): barra lateral no computador, gaveta no celular, e a tela ao lado. */
export function Shell() {
  const { t } = usePreferences();
  const refresh = useRefreshIdentity();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const wide = useWide();
  useWorkspaceFallback();
  const signOut = async () => {
    await auth.signOut();
    await refresh();
    await navigate({ to: "/sign-in" });
  };
  const drawer = useRef<HTMLDialogElement>(null);
  const href = useRouterState({ select: (s) => s.location.href });
  // biome-ignore lint/correctness/useExhaustiveDependencies: trocar de tela fecha a gaveta
  useEffect(() => drawer.current?.close(), [href]);
  const menu = <Sidebar onSignOut={() => void signOut()} />;
  // A conversa ocupa a altura toda e cuida do próprio espaço.
  const full = path.startsWith("/conversations/");

  return (
    <div className="flex min-h-dvh">
      {wide && (
        <aside className="sticky top-0 h-dvh w-[272px] shrink-0 border-r border-[var(--border)] bg-[var(--surface1)]">
          {menu}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {!wide && (
          <div className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--background)] px-4">
            <span className="text-xl font-medium tracking-tight">
              <Rich text={t("app.marca")} />
            </span>
            <AttentionPill />
            <button
              type="button"
              data-testid="abrir-menu"
              className={secondary}
              onClick={() => drawer.current?.showModal()}
            >
              {t("lateral.menu")}
            </button>
            <dialog
              ref={drawer}
              aria-label={t("lateral.menu")}
              className="wwa-drawer m-0 h-dvh max-h-none w-[min(320px,88vw)] max-w-none border-0 border-r border-[var(--border)] bg-[var(--surface1)] p-0 text-[var(--text1)]"
              onClick={(e) => {
                // Fora do painel, ou num destino do menu (mesmo o da tela atual, que não muda o endereço).
                const link = e.target instanceof Element && e.target.closest("a") !== null;
                if (e.target === drawer.current || link) drawer.current?.close();
              }}
              onKeyDown={(e) => e.key === "Escape" && drawer.current?.close()}
            >
              {menu}
            </dialog>
          </div>
        )}
        <main
          className={
            full
              ? "flex min-w-0 flex-1 flex-col"
              : "mx-auto flex w-full min-w-0 max-w-4xl flex-1 flex-col gap-8 px-4 py-8 sm:px-8 lg:py-12"
          }
        >
          <SupportNotice />
          <Outlet />
        </main>
      </div>
    </div>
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

import { Link } from "@tanstack/react-router";
import { usePreferences } from "@wwa/ui";
import type { ReactNode } from "react";
import { useSession } from "./auth.ts";
import { useReach, workspacesOf } from "./context-bar.tsx";
import { errorKey } from "./errors.ts";
import { usePermissions } from "./permissions.ts";
import { useSelection } from "./selection.ts";
import { card } from "./styles.ts";

export function Notice({ text, tone }: { text: string; tone?: "error" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`m-0 ${card} ${tone === "error" ? "text-[var(--error)]" : "text-[var(--text2)]"}`}
    >
      {text}
    </p>
  );
}

export function Failure({ error }: { error: unknown }) {
  const { t } = usePreferences();
  if (error === null || error === undefined) return null;
  return (
    <p role="alert" className="m-0 text-[var(--error)]">
      {t(errorKey(error))}
    </p>
  );
}

/** O que falta para a tela abrir: identidade, workspace ou permissão. Com tudo certo, mostra o conteúdo. */
export function Gate({
  permission,
  denied,
  children,
}: {
  permission?: string;
  denied?: ReactNode;
  children: ReactNode;
}) {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const reach = useReach();
  const { ready, can, workspace } = usePermissions();
  if (selection.devUserId === undefined && session.data === null) return <Notice text={t("workspace.semIdentidade")} />;
  if (reach.isError) return <Notice text={t(errorKey(reach.error))} tone="error" />;
  if (reach.data !== undefined && workspacesOf(reach.data).length === 0)
    return (
      <>
        <Notice text={t("workspace.semWorkspace")} />
        <Link to="/new-organization" data-testid="criar-organizacao" className="self-start text-[var(--accent)]">
          {t("workspace.criarOrganizacao")}
        </Link>
      </>
    );
  if (workspace === undefined || !ready) return null;
  if (permission !== undefined && !can(permission)) return denied ?? <Notice text={t("erro.semPermissao")} />;
  return children;
}

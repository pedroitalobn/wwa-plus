import { useQuery } from "@tanstack/react-query";
import type { Reach, TenantEnvironment } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { useEffect } from "react";
import { api } from "./api.ts";
import { useSession } from "./auth.ts";
import { updateSelection, useSelection } from "./selection.ts";

const environments: readonly TenantEnvironment[] = ["live", "test"];
const field =
  "h-9 w-full min-w-0 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 text-[var(--text1)]";

/** Workspaces alcançáveis, na ordem em que a API devolve. */
export const workspacesOf = (reach: Reach | undefined) =>
  reach?.organizations.flatMap((o) => o.workspaces.map((w) => ({ ...w, organization: o }))) ?? [];

/** Alcance da pessoa escolhida (organizações e workspaces). */
export function useReach() {
  const selection = useSelection();
  const session = useSession();
  const sessionUser = session.data?.user.id;
  return useQuery({
    queryKey: ["tenancy", "context", sessionUser ?? selection.devUserId],
    queryFn: () => api.tenancy.context(),
    enabled: sessionUser !== undefined || selection.devUserId !== undefined,
    retry: false,
  });
}

/** Mantém um workspace alcançável escolhido, mesmo com a barra lateral fechada no celular. */
export function useWorkspaceFallback() {
  const selection = useSelection();
  const reach = useReach();
  const workspaces = workspacesOf(reach.data);

  // Workspace guardado que a pessoa não alcança (ou nenhum escolhido): cai no primeiro disponível.
  useEffect(() => {
    if (reach.data === undefined) return;
    if (workspaces.some((w) => w.id === selection.workspaceId)) return;
    const fallback = workspaces[0]?.id;
    // só grava quando muda: sem workspaces, `undefined` → `undefined` não pode disparar outra renderização
    if (fallback !== selection.workspaceId) updateSelection({ workspaceId: fallback });
  }, [reach.data, workspaces, selection.workspaceId]);
}

/**
 * Barra de contexto (spec 002, FR-011): quem está usando (só em desenvolvimento), organização e workspace (só com mais de uma
 * opção) e o ambiente, sempre visível.
 */
export function ContextBar() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const identities = useQuery({ queryKey: ["dev", "identities"], queryFn: () => api.dev.identities(), retry: false });
  const reach = useReach();
  const workspaces = workspacesOf(reach.data);
  const multiOrg = (reach.data?.organizations.length ?? 0) > 1;

  return (
    <div className="flex flex-col gap-2" data-testid="context-bar">
      {identities.data && session.data === null && (
        <label className="flex flex-col gap-1 text-xs text-[var(--text3)]" title={t("contexto.identidadeDev")}>
          {t("contexto.entrarComo")}
          <select
            data-testid="dev-user"
            className={field}
            value={selection.devUserId ?? ""}
            onChange={(event) =>
              updateSelection({ devUserId: event.target.value || undefined, workspaceId: undefined })
            }
          >
            <option value="">{t("contexto.escolherPessoa")}</option>
            {identities.data.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {workspaces.length > 1 && (
        <label className="flex flex-col gap-1 text-xs text-[var(--text3)]">
          {t("contexto.workspace")}
          <select
            data-testid="workspace"
            className={field}
            value={selection.workspaceId ?? ""}
            onChange={(event) => updateSelection({ workspaceId: event.target.value })}
          >
            {reach.data?.organizations.map((organization) => (
              <optgroup key={organization.id} label={organization.name}>
                {organization.workspaces.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {multiOrg ? `${organization.name} · ${workspace.name}` : workspace.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}

      {selection.workspaceId !== undefined && (
        <fieldset className="m-0 flex rounded-full border-0 bg-[var(--surface2)] p-1" data-testid="environment-switch">
          <legend className="sr-only">{t("contexto.ambiente")}</legend>
          {environments.map((environment) => {
            const active = selection.environment === environment;
            const tone =
              environment === "test"
                ? "bg-[var(--warning-bg)] text-[var(--warning)]"
                : "bg-[var(--surface1)] text-[var(--text1)]";
            return (
              <button
                key={environment}
                type="button"
                data-testid={`env-${environment}`}
                aria-pressed={active}
                onClick={() => updateSelection({ environment })}
                className={`h-8 flex-1 cursor-pointer rounded-full border-0 px-4 text-sm font-medium ${
                  active ? tone : "bg-transparent text-[var(--text2)]"
                }`}
              >
                {t(`ambienteTenant.${environment}`)}
              </button>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}

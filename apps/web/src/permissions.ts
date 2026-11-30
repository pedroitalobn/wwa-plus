import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { useSession } from "./auth.ts";
import { useReach, workspacesOf } from "./context-bar.tsx";
import { useSelection } from "./selection.ts";

/**
 * Permissões efetivas no workspace escolhido e na organização dele (spec 004, FR-006). A interface só mostra o que a API aceita (SC-003): enquanto não
 * carregou, nada protegido aparece.
 */
export function usePermissions() {
  const selection = useSelection();
  const session = useSession();
  const reach = useReach();
  const workspace = workspacesOf(reach.data).find((w) => w.id === selection.workspaceId);
  const organizationId = workspace?.organization.id;
  const who = session.data?.user.id ?? selection.devUserId;
  const me = useQuery({
    queryKey: ["authz", "me", who, organizationId, workspace?.id],
    queryFn: () => api.authz.me({ organizationId: organizationId ?? "", workspaceId: workspace?.id }),
    enabled: organizationId !== undefined && who !== undefined,
    retry: false,
  });
  // Nível da organização (sem workspace): o que vale para a organização inteira, como gerir acessos e ver membros, que a API confere
  // sem workspace. Atribuição só num workspace não conta aqui.
  const inOrg = useQuery({
    queryKey: ["authz", "me", who, organizationId, undefined],
    queryFn: () => api.authz.me({ organizationId: organizationId ?? "" }),
    enabled: organizationId !== undefined && who !== undefined,
    retry: false,
  });
  const granted = new Set(me.data?.permissions ?? []);
  const grantedInOrg = new Set(inOrg.data?.permissions ?? []);
  return {
    ready: me.isSuccess && inOrg.isSuccess,
    can: (permission: string) => granted.has(permission),
    canInOrg: (permission: string) => grantedInOrg.has(permission),
    organization: workspace?.organization,
    workspace,
  };
}

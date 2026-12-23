import { useQuery } from "@tanstack/react-query";
import type { ModelOverview } from "@wwa/sdk";
import { api } from "./api.ts";
import { usePermissions } from "./permissions.ts";
import { useSelection } from "./selection.ts";

/** Pessoa, workspace e ambiente: entra na chave de toda leitura, para um não ver o que ficou guardado do outro. */
export function useScope() {
  const s = useSelection();
  return [s.devUserId, s.workspaceId, s.environment] as const;
}

/** Leituras que mais de uma tela usa. Só saem quando a pessoa pode ver os agentes do workspace. */
function useAllowed() {
  const { ready, can } = usePermissions();
  return ready && can("agents.run");
}

export function useAgents() {
  return useQuery({
    queryKey: ["agents", ...useScope()],
    queryFn: () => api.agents.list(),
    enabled: useAllowed(),
    retry: false,
  });
}

export function useRuns(every = 4000) {
  return useQuery({
    queryKey: ["runs", ...useScope()],
    queryFn: () => api.runs.list(),
    enabled: useAllowed(),
    retry: false,
    refetchInterval: every,
  });
}

/** Fila de atenção (spec 135): o que some numa tela some nas outras em até dois segundos. */
export function useAttention() {
  return useQuery({
    queryKey: ["attention", ...useScope()],
    queryFn: () => api.attention.list(),
    enabled: useAllowed(),
    retry: false,
    refetchInterval: 2000,
  });
}

export function useAllConversations() {
  return useQuery({
    queryKey: ["conversations", "all", ...useScope()],
    queryFn: () => api.conversations.list({}),
    enabled: useAllowed(),
    retry: false,
    refetchInterval: 15_000,
  });
}

export function useModels() {
  return useQuery({
    queryKey: ["models", ...useScope()],
    queryFn: () => api.models.overview(),
    enabled: useAllowed(),
    retry: false,
  });
}

export function useApps() {
  const allowed = useAllowed();
  const scope = useScope();
  const catalog = useQuery({
    queryKey: ["mcp-catalog"],
    queryFn: () => api.mcp.catalog(),
    enabled: allowed,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const connections = useQuery({
    queryKey: ["mcp", ...scope],
    queryFn: () => api.mcp.list(),
    enabled: allowed,
    retry: false,
  });
  return { catalog, connections };
}

/** O nome que o modelo tem na API, sem fornecedor nem data: `zai/glm-5.3` e `z-ai/glm-5-3-20261201` são o mesmo. */
const slug = (id: string) =>
  (id.split("/").at(-1) ?? id)
    .toLowerCase()
    .replace(/-\d{8}$/, "")
    .replaceAll(".", "-");

/** Nome de um modelo pelo id do catálogo ou pelo que o fornecedor respondeu; o de demonstração não está no catálogo. */
export const modelName = (overview: ModelOverview | undefined, id: string) =>
  (overview?.catalog.find((m) => m.id === id) ?? overview?.catalog.find((m) => slug(m.id) === slug(id)))?.name ?? null;

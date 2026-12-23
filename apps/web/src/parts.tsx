import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { areaOrDefault, EXPRESSION_OF_STATE, runState } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { Agent, AgentRun, RunApproval } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { AgentAvatar } from "./agent-avatar.tsx";
import { api } from "./api.ts";
import { Approval } from "./approval.tsx";
import { Markdown } from "./markdown.tsx";
import { useAgents, useScope } from "./queries.ts";

const OPEN = ["queued", "running", "awaiting_approval"];

/** As partes de uma execução do Chefe (spec 102). Só ele divide, então só a conversa dele pergunta. */
export function useParts(run: AgentRun, agent: Agent | undefined) {
  const active = OPEN.includes(run.status);
  return useQuery({
    queryKey: ["parts", run.id, active, ...useScope()],
    queryFn: () => api.runs.parts({ id: run.id }),
    enabled: agent?.area === "chefe",
    retry: false,
    refetchInterval: active ? 1000 : false,
  });
}

/** A divisão do pedido: quem ficou com o quê, em que pé está, o que entregou e o que espera por uma pessoa. */
export function Parts({
  parts,
  approvals,
  canManage,
}: {
  parts: AgentRun[];
  approvals: RunApproval[];
  canManage: boolean;
}) {
  const { t } = usePreferences();
  const agents = useAgents().data?.agents ?? [];
  if (parts.length === 0) return null;
  return (
    <section data-testid="partes" className="flex flex-col gap-3 rounded-[20px] border border-[var(--border)] p-4">
      <p data-testid="partes-andamento" className="m-0 text-sm text-[var(--text2)]">
        {t("partes.andamento", { prontas: parts.filter((p) => !OPEN.includes(p.status)).length, total: parts.length })}
      </p>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {parts.map((part) => {
          const agent = agents.find((a) => a.id === part.agentId);
          const name = agent?.name ?? "";
          const status = t(`agentes.status.${part.status}` as MessageKey);
          return (
            <li
              key={part.id}
              data-testid="parte"
              data-area={agent?.area}
              data-status={part.status}
              className="flex gap-3"
            >
              <AgentAvatar
                area={areaOrDefault(agent?.area)}
                expression={EXPRESSION_OF_STATE[runState(part)]}
                label={t("agentes.avatar", { nome: name, estado: status })}
                size={40}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3">
                  <Link
                    to="/agents/$id"
                    params={{ id: part.agentId }}
                    className="font-medium text-[var(--text1)] no-underline"
                  >
                    {name}
                  </Link>
                  <span className="text-sm text-[var(--text2)]">{status}</span>
                </p>
                <p className="m-0 line-clamp-2 text-sm text-[var(--text2)]">{part.input}</p>
                {approvals
                  .filter((a) => a.runId === part.id)
                  .map((a) => (
                    <Approval key={a.id} approval={a} agentName={name} canManage={canManage} />
                  ))}
                {part.output !== null && (
                  <details>
                    <summary data-testid="parte-abrir" className="w-fit cursor-pointer text-sm text-[var(--accent)]">
                      {t("partes.ver")}
                    </summary>
                    <div data-testid="parte-resultado" className="mt-2 flex flex-col gap-3 break-words">
                      <Markdown text={part.output} />
                    </div>
                  </details>
                )}
                {part.error !== null && <p className="m-0 text-sm text-[var(--error)]">{part.error}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

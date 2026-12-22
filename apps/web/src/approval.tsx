import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDate } from "@wwa/i18n";
import type { RunApproval } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { api } from "./api.ts";
import { Failure } from "./gate.tsx";
import { ReviewOpinions } from "./review.tsx";
import { human, label, secondary } from "./styles.ts";

/** O momento em que a pessoa decide: igual na conversa e na fila de atenção. */
export function Approval({
  approval,
  agentName,
  canManage,
  children,
}: {
  approval: RunApproval;
  agentName: string;
  canManage: boolean;
  /** Ao lado da decisão: na fila, o caminho para a conversa. */
  children?: React.ReactNode;
}) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (decision: "approved" | "refused") => api.approvals.decide({ id: approval.id, decision }),
    // Decidido por outra pessoa também sai: a fila e a conversa são lidas de novo mesmo quando dá erro.
    onSettled: () =>
      Promise.all(
        ["attention", "approvals", "conversation", "runs"].map((key) => client.invalidateQueries({ queryKey: [key] })),
      ),
  });
  return (
    <div
      data-testid="aprovacao"
      className="flex flex-col gap-3 rounded-[20px] border border-[var(--human)] bg-[var(--surface1)] p-4"
    >
      <span className={`${label} text-[var(--human)]`}>{t("conversa.suaDecisao")}</span>
      <p className="m-0">
        {t("conversa.querUsar", { nome: agentName, ferramenta: approval.tool })}{" "}
        <span className="text-sm text-[var(--text3)]">{formatDate(approval.requestedAt, locale)}</span>
      </p>
      <dl className="m-0 flex flex-col gap-1 text-sm">
        {Object.entries(approval.arguments).map(([key, value]) => (
          <div key={key} className="flex flex-wrap gap-x-2">
            <dt className="text-[var(--text3)]">{key}</dt>
            <dd className="m-0 min-w-0 whitespace-pre-wrap break-words">
              {typeof value === "string" ? value : JSON.stringify(value)}
            </dd>
          </div>
        ))}
      </dl>
      {approval.conduct !== null && (
        <p
          data-testid="aprovacao-regra"
          className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-3 py-2 text-sm text-[var(--warning)]"
        >
          {approval.conduct.hits.map((h) => t("aprovacao.porRegra", { regra: h.rule })).join(" ")}
        </p>
      )}
      {approval.review !== null && <ReviewOpinions review={approval.review} />}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="aprovar"
            className={human}
            disabled={decide.isPending}
            onClick={() => decide.mutate("approved")}
          >
            {t("agentes.aprovar")}
          </button>
          <button
            type="button"
            data-testid="recusar"
            className={secondary}
            disabled={decide.isPending}
            onClick={() => decide.mutate("refused")}
          >
            {t("agentes.recusar")}
          </button>
          {children}
        </div>
      ) : (
        <p className="m-0 text-sm text-[var(--text3)]">{t("agentes.aprovacaoSemPermissao")}</p>
      )}
      <Failure error={decide.error} />
    </div>
  );
}

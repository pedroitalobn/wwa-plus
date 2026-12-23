import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { agentState, areaOrDefault } from "@wwa/agents-render";
import { formatDate, type MessageKey } from "@wwa/i18n";
import { usePreferences } from "@wwa/ui";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { AppList } from "../app-list.tsx";
import { StopAgent } from "../emergency.tsx";
import { Failure, Gate, Notice } from "../gate.tsx";
import { dollars, ModelSelect, usePickText } from "../model-choice.tsx";
import { usePermissions } from "../permissions.ts";
import { useAgents, useAllConversations, useModels, useRuns, useScope } from "../queries.ts";
import { card, primary } from "../styles.ts";

/** Página de um agente: conversar com ele, trocar o modelo, escolher os apps e ler as instruções. */
export function AgentPage({ id }: { id: string }) {
  return (
    <section className="flex flex-col gap-6" data-testid="agente">
      <Gate permission="agents.run">
        <Details key={id} id={id} />
      </Gate>
    </section>
  );
}

function Details({ id }: { id: string }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const canManage = usePermissions().can("agents.manage");
  const agents = useAgents();
  const runs = useRuns().data ?? [];
  const talks = (useAllConversations().data ?? []).filter((c) => c.agentId === id);
  const models = useModels();
  const text = usePickText();
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["agents"] });
    await client.invalidateQueries({ queryKey: ["models"] });
  };
  const setModel = useMutation({
    mutationFn: (model: string) => api.agents.setModel({ agentId: id, model }),
    onSuccess: refresh,
  });
  const setApps = useMutation({
    mutationFn: (connectionIds: string[]) => api.agents.setConnections({ agentId: id, connectionIds }),
    onSuccess: refresh,
  });
  const setReview = useMutation({
    mutationFn: (reviewDeliveries: boolean) => api.agents.setReview({ agentId: id, reviewDeliveries }),
    onSuccess: refresh,
  });
  const scope = useScope();
  const defaults = useQuery({
    queryKey: ["agent-defaults", ...scope],
    queryFn: () => api.settings.agentDefaults(),
    retry: false,
  });
  const everywhere = defaults.data?.defaults.reviewDeliveries === true;
  if (agents.error) return <Failure error={agents.error} />;
  if (agents.data === undefined) return null;
  const agent = agents.data.agents.find((a) => a.id === id);
  if (agent === undefined) return <Notice text={t("erro.naoEncontrado")} tone="error" />;
  const { state, expression } = agentState(runs.filter((r) => r.agentId === id));
  const status = agent.pausedAt === null ? t(`estado.${state}` as MessageKey) : t("parada.parado");
  const area = areaOrDefault(agent.area);
  const model = models.data?.agents.find((a) => a.id === id);
  const connected = agents.data.connections.filter((c) => c.agentId === id).map((c) => c.connectionId);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <AgentAvatar
          area={area}
          expression={expression}
          label={t("agentes.avatar", { nome: agent.name, estado: status })}
          size={112}
        />
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
          <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">{agent.name}</h1>
          <p className="m-0 text-[var(--text2)]">
            {t(`area.${area}` as MessageKey)} · {status}
          </p>
        </div>
        <Link to="/" search={{ agent: id }} data-testid="agente-conversar" className={primary}>
          {t("agente.conversar")}
        </Link>
        <StopAgent agent={agent} canManage={canManage} />
      </div>

      <div className={card}>
        <h2 className="m-0 text-[22px] font-medium">{t("agentes.modelo")}</h2>
        <p className="m-0" data-testid="agente-modelo-atual">
          {text(model?.pick ?? null)}
          {model?.pick != null && !model.pick.reasons.includes("demo") && (
            <span className="text-[var(--text2)]">
              {" · "}
              {t("modelos.porTarefa", { custo: dollars(model.pick.taskCostUsd, locale) })}
            </span>
          )}
        </p>
        {model?.pick != null && (
          <p className="m-0 text-sm text-[var(--text2)]">
            {model.pick.reasons.map((r) => t(`modelos.motivo.${r}`)).join(" ")}
          </p>
        )}
        {canManage && (
          <ModelSelect
            testId="agente-modelo"
            value={agent.model}
            teams={model?.teams ?? []}
            disabled={setModel.isPending}
            onChange={(m) => setModel.mutate(m)}
          />
        )}
        <p className="m-0 text-xs text-[var(--text3)]">{t("agente.modeloQuando")}</p>
        <Failure error={setModel.error} />
      </div>

      <div className={card}>
        <h2 className="m-0 text-[22px] font-medium">{t("revisao.titulo")}</h2>
        <p className="m-0 text-sm text-[var(--text2)]">{t("revisao.explica")}</p>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            data-testid="agente-revisao"
            className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            checked={agent.reviewDeliveries || everywhere}
            disabled={!canManage || everywhere || setReview.isPending}
            onChange={(e) => setReview.mutate(e.target.checked)}
          />
          <span>{t(everywhere ? "revisao.doWorkspace" : "revisao.entregas")}</span>
        </label>
        <Failure error={setReview.error} />
      </div>

      <div className={card}>
        <h2 className="m-0 text-[22px] font-medium">{t("criar.apps")}</h2>
        <p className="m-0 text-sm text-[var(--text2)]" data-testid="agente-autonomia">
          {t(`agente.autonomia.${agent.autonomy}`)}
        </p>
        <AppList chosen={connected} busy={setApps.isPending} onChoose={(ids) => setApps.mutate(ids)} />
        <Failure error={setApps.error} />
      </div>

      {talks.length > 0 && (
        <div className={card}>
          <h2 className="m-0 text-[22px] font-medium">{t("conversas.titulo")}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {talks.map((c) => (
              <li key={c.id} className="border-b border-[var(--border)] last:border-b-0">
                <Link
                  to="/conversations/$id"
                  params={{ id: c.id }}
                  data-testid="conversa-item"
                  className="flex items-center justify-between gap-4 py-2.5 text-[var(--text1)] no-underline"
                >
                  <span className="min-w-0 truncate">{c.title}</span>
                  <span className="shrink-0 text-sm text-[var(--text3)]">{formatDate(c.createdAt, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {agent.instructions !== "" && (
        <details className={card}>
          <summary className="cursor-pointer text-[22px] font-medium">{t("agentes.instrucoes")}</summary>
          <p className="m-0 mt-3 whitespace-pre-wrap text-sm text-[var(--text2)]">{agent.instructions}</p>
        </details>
      )}
    </>
  );
}

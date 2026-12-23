import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Agent } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "./api.ts";
import { Failure } from "./gate.tsx";
import { secondary } from "./styles.ts";

const danger = secondary.replace("text-[var(--text1)]", "text-[var(--error)]");

function useEmergency() {
  const client = useQueryClient();
  const onSuccess = async () => {
    await client.invalidateQueries({ queryKey: ["agents"] });
    await client.invalidateQueries({ queryKey: ["runs"] });
  };
  return {
    stop: useMutation({ mutationFn: (agentId: string | null) => api.emergency.stop({ agentId }), onSuccess }),
    resume: useMutation({ mutationFn: (agentId: string | null) => api.emergency.resume({ agentId }), onSuccess }),
  };
}

/** Parar ou retomar um agente (spec 116). Parar é de quem usa e vale na hora; retomar é de quem administra. */
export function StopAgent({ agent, canManage }: { agent: Agent; canManage: boolean }) {
  const { t } = usePreferences();
  const { stop, resume } = useEmergency();
  const paused = agent.pausedAt !== null;
  return (
    <>
      {!paused ? (
        <button
          type="button"
          data-testid="agente-parar"
          className={danger}
          disabled={stop.isPending}
          onClick={() => stop.mutate(agent.id)}
        >
          {t("parada.parar")}
        </button>
      ) : canManage ? (
        <button
          type="button"
          data-testid="agente-retomar"
          className={secondary}
          disabled={resume.isPending}
          onClick={() => resume.mutate(agent.id)}
        >
          {t("parada.retomar")}
        </button>
      ) : null}
      {paused && (
        <p
          role="status"
          data-testid="agente-parado"
          className="m-0 basis-full rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--warning)]"
        >
          {t("parada.aviso")}
        </p>
      )}
      <Failure error={stop.error ?? resume.error} />
    </>
  );
}

/** Parar todos pede uma confirmação: atinge o trabalho de todo mundo no workspace. */
export function StopEveryone({ agents, canManage }: { agents: readonly Agent[]; canManage: boolean }) {
  const { t } = usePreferences();
  const { stop, resume } = useEmergency();
  const [asking, setAsking] = useState(false);
  const paused = agents.some((a) => a.pausedAt !== null);
  const running = agents.some((a) => a.pausedAt === null);
  if (agents.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="parada">
      {asking ? (
        <>
          <span className="text-sm">{t("parada.confirmar")}</span>
          <button
            type="button"
            data-testid="parar-todos-sim"
            className={danger}
            disabled={stop.isPending}
            onClick={() => stop.mutate(null, { onSettled: () => setAsking(false) })}
          >
            {t("parada.confirmarSim")}
          </button>
          <button type="button" className={secondary} onClick={() => setAsking(false)}>
            {t("parada.confirmarNao")}
          </button>
        </>
      ) : (
        <>
          {running && (
            <button type="button" data-testid="parar-todos" className={danger} onClick={() => setAsking(true)}>
              {t("parada.pararTodos")}
            </button>
          )}
          {paused && canManage && (
            <button
              type="button"
              data-testid="retomar-todos"
              className={secondary}
              disabled={resume.isPending}
              onClick={() => resume.mutate(null)}
            >
              {t("parada.retomarTodos")}
            </button>
          )}
        </>
      )}
      <Failure error={stop.error ?? resume.error} />
    </div>
  );
}

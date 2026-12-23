import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { agentState, areaOrDefault } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { Composer } from "../composer.tsx";
import { Failure, Gate, Notice } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useAgents, useModels, useRuns } from "../queries.ts";
import { field, input, suggestion } from "../styles.ts";
import { Workbench } from "../workbench.tsx";

/** Tarefas sugeridas na criação, guardadas até a primeira conversa com o agente. */
const firstKey = (agentId: string) => `wwa.first-tasks.${agentId}`;
export function keepFirstTasks(agentId: string, tasks: readonly string[]) {
  try {
    globalThis.sessionStorage?.setItem(firstKey(agentId), JSON.stringify(tasks));
  } catch {
    // sem armazenamento: a página inicial abre sem sugestões
  }
}
function firstTasks(agentId: string): string[] {
  try {
    const raw: unknown = JSON.parse(globalThis.sessionStorage?.getItem(firstKey(agentId)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Página inicial (spec 118): a pessoa diz o que precisa e a conversa começa. Sem agente, ela diz o objetivo e o agente nasce. */
export function HomePage() {
  return (
    <section data-testid="inicio" className="flex min-w-0 flex-1 flex-col">
      <Gate permission="agents.run" denied={<Navigate to="/workspace" replace />}>
        <Start />
      </Gate>
    </section>
  );
}

function Start() {
  const agents = useAgents();
  const { can } = usePermissions();
  const { t } = usePreferences();
  if (agents.error) return <Failure error={agents.error} />;
  if (agents.data === undefined) return null;
  if (agents.data.agents.length > 0) return <Ask />;
  return can("agents.manage") ? (
    <FirstAgent />
  ) : (
    <div className={center}>
      <Notice text={t("inicio.semAgente")} />
    </div>
  );
}

const center = "mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-8 pb-[12vh] sm:px-8";

function FirstAgent() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [objective, setObjective] = useState("");
  return (
    <div className={center}>
      <div className="flex flex-col items-center gap-3 text-center">
        <AgentAvatar area="chefe" expression="inspirado" label={t("area.chefe")} size={132} />
        <h1 className="m-0 text-4xl font-medium leading-[1.05] tracking-[-0.03em] sm:text-5xl">
          <Rich text={t("inicio.primeiro")} />
        </h1>
        <p className="m-0 max-w-[46ch] text-[var(--text2)]">{t("inicio.primeiroExplica")}</p>
      </div>
      <Composer
        value={objective}
        onChange={setObjective}
        onSend={() => void navigate({ to: "/new-agent", search: { objective: objective.trim() } })}
        busy={false}
        label={t("criar.objetivo")}
        placeholder={t("criar.exemplo")}
        testId="inicio-objetivo"
        sendTestId="inicio-criar"
        autoFocus
      />
    </div>
  );
}

function Ask() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const client = useQueryClient();
  const search = useSearch({ from: "/" });
  const agents = useAgents().data?.agents ?? [];
  const runs = useRuns().data ?? [];
  const models = useModels();
  const [picked, setPicked] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [delivery, setDelivery] = useState<"queue" | "steer">("queue");
  const agent = agents.find((a) => a.id === (picked ?? search.agent)) ?? agents[0];
  const start = useMutation({
    mutationFn: async () => {
      if (agent === undefined) throw new Error("sem agente");
      const line = body.trim().split("\n")[0] ?? "";
      const name = title.trim() !== "" ? title.trim() : line.length > 60 ? `${line.slice(0, 57)}…` : line;
      const conversation = await api.conversations.create({ agentId: agent.id, title: name, delivery });
      await api.conversations.send({ conversationId: conversation.id, body, mode: null });
      return conversation;
    },
    onSuccess: async (c) => {
      void client.invalidateQueries({ queryKey: ["conversations"] });
      await navigate({ to: "/conversations/$id", params: { id: c.id } });
    },
  });
  if (agent === undefined) return null;
  const own = runs.filter((r) => r.agentId === agent.id);
  const { state, expression } = agentState(own);
  const tasks = firstTasks(agent.id);

  return (
    <Workbench agent={agent} runs={own} conversation={false}>
      {(toggle) => (
        <>
          <div className="flex justify-end px-4 pt-2 sm:px-8">{toggle}</div>
          <div className={center}>
            <div className="flex flex-col items-center gap-3 text-center">
              <AgentAvatar
                key={agent.id}
                area={areaOrDefault(agent.area)}
                expression={expression}
                label={t("agentes.avatar", { nome: agent.name, estado: t(`estado.${state}` as MessageKey) })}
                size={132}
              />
              <h1 className="m-0 text-4xl font-medium leading-[1.05] tracking-[-0.03em] sm:text-5xl">
                <Rich text={t("inicio.titulo")} />
              </h1>
            </div>
            <Composer
              value={body}
              onChange={setBody}
              onSend={() => start.mutate()}
              busy={start.isPending}
              label={t("inicio.mensagem")}
              placeholder={t("inicio.escreva", { nome: agent.name })}
              testId="inicio-mensagem"
              sendTestId="inicio-enviar"
              autoFocus
            >
              <select
                data-testid="conversa-agente"
                aria-label={t("inicio.agente")}
                className="h-9 min-w-0 max-w-[14rem] truncate rounded-full border border-[var(--border-visible)] bg-[var(--surface1)] px-3 text-sm text-[var(--text1)]"
                value={agent.id}
                onChange={(e) => setPicked(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Composer>
            {tasks.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2" data-testid="inicio-sugestoes">
                {tasks.map((task) => (
                  <button key={task} type="button" className={suggestion} onClick={() => setBody(task)}>
                    {task}
                  </button>
                ))}
              </div>
            )}
            <Failure error={start.error} />
            {models.data?.demo === true && <DemoNotice />}
            <details className="text-sm text-[var(--text2)]">
              <summary data-testid="conversa-opcoes" className="mx-auto w-fit cursor-pointer rounded-full px-3 py-1">
                {t("inicio.opcoes")}
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className={field}>
                  {t("inicio.nomeConversa")}
                  <input
                    data-testid="conversa-titulo"
                    className={input}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className={field}>
                  {t("conversas.padrao")}
                  <select
                    data-testid="conversa-padrao"
                    className={input}
                    value={delivery}
                    onChange={(e) => setDelivery(e.target.value === "steer" ? "steer" : "queue")}
                  >
                    <option value="queue">{t("conversas.modo.queue")}</option>
                    <option value="steer">{t("conversas.modo.steer")}</option>
                  </select>
                </label>
              </div>
            </details>
          </div>
        </>
      )}
    </Workbench>
  );
}

/** Sem fornecedor de modelo conectado, os agentes só demonstram o fluxo. */
export function DemoNotice() {
  const { t } = usePreferences();
  return (
    <p
      role="status"
      data-testid="aviso-demo"
      className="m-0 rounded-[20px] bg-[var(--accent-subtle)] px-4 py-3 text-sm text-[var(--text1)]"
    >
      {t("modelos.avisoDemo")}{" "}
      <Link to="/models" className="text-[var(--accent)]">
        {t("modelos.conectarFornecedor")}
      </Link>
    </p>
  );
}

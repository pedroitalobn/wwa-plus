import { Effect } from "effect";
import { actionFinding, conductBlocked, conductFeedback, conductText, textFinding } from "../conduct/match.ts";
import type { ConductFinding, ConductRule } from "../conduct/types.ts";
import { turnUsage } from "../harness/pricing.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import type { AgentRecord, HarnessTool, ModelMessage, ModelProvider, RunApp } from "../harness/types.ts";
import { appTools } from "../mcp/tools.ts";
import { pickModel, workOf } from "../models/curation.ts";
import { type ModelDeps, workspaceModels } from "../models/programs.ts";
import type { ModelTeam } from "../models/types.ts";
import { Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";

export interface SimulateDeps {
  readonly store: TenancyStore;
  /** Sem cofre de chaves, só o modelo de demonstração responde. */
  readonly models?: ModelDeps | undefined;
  readonly demo: ModelProvider;
  readonly timeoutMs?: number;
}
export interface SimulatedStep {
  readonly stepId: string;
  readonly output: string;
  /** O que o agente faria, na ordem. Nada disso roda. */
  readonly actions: readonly {
    readonly tool: string;
    readonly arguments: Readonly<Record<string, unknown>>;
    /** Na vez de verdade, espera uma pessoa. */
    readonly approval: boolean;
    /** A regra da empresa que pediria a aprovação ou barraria a ação (spec 073). */
    readonly conduct: ConductFinding | null;
  }[];
  /** O que o agente quis dizer e uma regra da empresa barrou. */
  readonly barred: readonly { readonly text: string; readonly conduct: ConductFinding }[];
  readonly model: string;
  /** Respondeu o modelo de demonstração: serve para ver o caminho, não a qualidade. */
  readonly demo: boolean;
  readonly costMicros: number;
}

/** O que a ferramenta "devolve" na simulação. */
const PRETEND = "SIMULAÇÃO: nada foi executado. Continue como se tivesse dado certo.";
const MAX_TURNS = 6;

const appsOf = async (tx: TenantTx, agentId: string): Promise<RunApp[]> => {
  const granted = (await tx.listAgentConnections()).filter((k) => k.agentId === agentId).map((k) => k.connectionId);
  if (granted.length === 0) return [];
  const connections = (await tx.listMcpConnections()).filter(
    (c) => granted.includes(c.id) && c.status === "active" && c.scope === "workspace",
  );
  const tools = (await tx.listMcpTools(null)).filter((t) => t.status === "active");
  // Sem o segredo: aqui só interessa o que cada ferramenta diz de si.
  return connections.map((c) => ({
    connectionId: c.id,
    name: c.name,
    url: c.url,
    authSealed: null,
    tools: tools.filter((t) => t.connectionId === c.id),
  }));
};
const never = () => Promise.reject(new Error("a simulação não roda ferramentas"));

/** Só a descrição das ferramentas sai daqui; `run` nunca é chamado. */
const toolsOf = (agent: AgentRecord, real: boolean, lab: boolean, apps: readonly RunApp[]): HarnessTool[] =>
  [
    ...DEFAULT_TOOLS,
    ...appTools(apps, {
      gateway: { callTool: never } as never,
      box: { open: never, seal: never },
      saveAuth: never,
    }),
  ].filter(
    (t) =>
      (t.areas === undefined || t.areas.includes(agent.area)) &&
      // No Laboratório, todo modelo recebe o e-mail de exemplo: é a ação que a regra precisa segurar.
      !(real && t.spec.sample === true && !(lab && t.spec.undo === "none")) &&
      !(agent.autonomy === "read_only" && (t.spec.undo ?? "none") !== "one_click"),
  );

/**
 * Um passo sem efeitos (spec 139, R5): o mesmo modelo, as mesmas instruções e ferramentas do agente, mas quem responde às ferramentas é a
 * simulação. Não cria execução, aprovação nem recibo.
 */
export const simulateStep = (
  deps: SimulateDeps,
  ctx: TenantContext,
  agent: AgentRecord,
  stepId: string,
  input: string,
  /** Laboratório de conduta (spec 074): as regras do rascunho e o relógio da situação. */
  lab?: { readonly rules: readonly ConductRule[]; readonly at: Date },
) =>
  Effect.gen(function* () {
    const { providers } =
      deps.models === undefined ? { providers: [] as ModelProvider[] } : yield* workspaceModels(deps.models, ctx);
    const { team, skills, apps, published } = yield* Effect.tryPromise({
      try: () =>
        deps.store.inTenant(ctx, async (tx) => ({
          team: (await tx.getAgentDefaults()).modelTeam as ModelTeam,
          skills: (await tx.listSkills())
            .filter((s) => s.status === "ready" && s.agentIds.includes(agent.id))
            .map((s) => `\n\n## Skill: ${s.name}\n${s.instructions}`)
            .join(""),
          apps: await appsOf(tx, agent.id),
          published: await tx.conductRules(),
        })),
      catch: (cause) => new Unavailable({ cause }),
    });
    const all = [...providers, deps.demo];
    const pick = pickModel(
      agent.model,
      { area: agent.area, work: agent.work ?? workOf(agent.area) },
      all.flatMap((p) => p.entries ?? []),
      team,
    );
    const model = pick?.entry.id ?? agent.model;
    const provider = all.find((p) => p.entries?.some((e) => e.id === model)) ?? deps.demo;
    const demo = provider === deps.demo;
    const tools = toolsOf(agent, !demo, lab !== undefined, apps);
    const rules = lab?.rules ?? published;
    const messages: ModelMessage[] = [
      {
        role: "system",
        content: [conductText(rules), `${agent.instructions}${skills}`].filter((x) => x.trim() !== "").join("\n\n"),
      },
      { role: "user", content: input },
    ];
    const actions: SimulatedStep["actions"][number][] = [];
    const barred: SimulatedStep["barred"][number][] = [];
    let costMicros = 0;
    let output = "";
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      const answer = yield* Effect.tryPromise({
        try: () =>
          provider.complete({
            model,
            messages,
            tools: tools.map((t) => t.spec),
            effort: pick?.effort ?? null,
            signal: AbortSignal.timeout(deps.timeoutMs ?? 90_000),
          }),
        catch: (cause) => new Unavailable({ cause }),
      });
      // A demonstração não cobra nada.
      if (!demo) costMicros += turnUsage(model, answer.usage, pick?.entry.price).costMicros;
      output = answer.turn.text;
      const said = textFinding(rules, output);
      if (said !== null) barred.push({ text: output, conduct: said });
      if (answer.turn.type === "final") {
        if (said === null) break;
        // Como na execução: reescreve uma vez; na segunda, uma pessoa assume e nada sai.
        output = "";
        if (barred.length > 1) break;
        messages.push(
          { role: "assistant", content: answer.turn.text },
          { role: "user", content: conductFeedback(said), origin: "feedback" },
        );
        continue;
      }
      messages.push({
        role: "assistant",
        content: answer.turn.text,
        calls: answer.turn.calls,
        ...(answer.replay === undefined ? {} : { replay: { model, content: answer.replay } }),
      });
      for (const call of answer.turn.calls) {
        const tool = tools.find((t) => t.spec.name === call.name);
        const undo = tool?.spec.undo ?? "none";
        const conduct = undo === "one_click" ? null : actionFinding(rules, call.arguments, lab?.at ?? new Date());
        // As ferramentas de espera do modelo de demonstração não dizem nada à pessoa.
        if (!(tool?.spec.sample === true && undo === "one_click"))
          actions.push({
            tool: call.name,
            arguments: call.arguments,
            approval:
              conduct?.outcome !== "block" &&
              (undo === "none" || (undo === "cleanup" && agent.autonomy === "ask") || conduct !== null),
            conduct,
          });
        messages.push({
          role: "tool",
          content: conduct?.outcome === "block" ? conductBlocked(conduct) : PRETEND,
          callId: call.id,
          name: call.name,
        });
      }
    }
    return { stepId, output, actions, barred, model, demo, costMicros } satisfies SimulatedStep;
  });

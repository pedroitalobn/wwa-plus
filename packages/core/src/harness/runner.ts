import { nextStep } from "./kernel.ts";
import { turnUsage } from "./pricing.ts";
import { type ClaimedRun, type HarnessTool, LeaseLost, type ModelProvider, type RunQueue } from "./types.ts";

export interface RunnerDeps {
  readonly queue: RunQueue;
  readonly models: readonly ModelProvider[];
  readonly tools: readonly HarnessTool[];
  readonly worker: string;
  readonly leaseSeconds: number;
  readonly log?: (entry: Record<string, unknown>) => void;
}

/**
 * Executa uma execução já pega até terminar, perder o aluguel ou ser cancelada. Cada passo vai para o diário antes do seguinte; em
 * qualquer momento outro trabalhador pode retomar pelo diário. Renova o aluguel em segundo plano.
 */
export async function executeRun(
  deps: RunnerDeps,
  claim: ClaimedRun,
): Promise<"completed" | "failed" | "canceled" | "escalated" | "lost"> {
  const abort = new AbortController();
  // Estado do aluguel atualizado pela renovação em segundo plano.
  const lease: { state: "ok" | "lost" | "canceled" } = { state: "ok" };
  const beat = setInterval(
    () => {
      deps.queue
        .heartbeat(claim.runId, claim.token, deps.leaseSeconds)
        .then((s) => {
          if (s !== "ok") {
            lease.state = s;
            abort.abort();
          }
        })
        .catch(() => undefined);
    },
    Math.max(1000, (deps.leaseSeconds * 1000) / 3),
  );
  try {
    const provider = deps.models.find((m) => claim.model.startsWith(`${m.id}/`));
    const journal = await deps.queue.journal(claim.runId, claim.token);
    await deps.queue.append(claim.runId, claim.token, "resumed", { worker: deps.worker, claim: claim.token });
    for (let guard = 0; guard < 10_000; guard += 1) {
      if (lease.state !== "ok") break;
      const step = nextStep({
        instructions: claim.instructions,
        task: claim.input,
        journal,
        maxSteps: claim.maxSteps,
        budgetMicros: claim.budgetMicros,
      });
      if (step.action === "escalate") {
        deps.log?.({ level: "info", msg: "execução escalada", run: claim.runId, reason: step.escalation.reason });
        await deps.queue.finish(claim.runId, claim.token, {
          status: "escalated",
          output: null,
          error: null,
          escalation: step.escalation,
        });
        return "escalated";
      }
      if (step.action === "finish" || step.action === "fail") {
        await deps.queue.finish(claim.runId, claim.token, {
          status: step.action === "finish" ? "completed" : "failed",
          output: step.action === "finish" ? step.output : null,
          error: step.action === "fail" ? step.error : null,
        });
        return step.action === "finish" ? "completed" : "failed";
      }
      if (step.action === "call_model") {
        if (provider === undefined) {
          await deps.queue.finish(claim.runId, claim.token, {
            status: "failed",
            output: null,
            error: `modelo indisponível: ${claim.model}`,
          });
          return "failed";
        }
        const { turn, usage } = await provider.complete({
          model: claim.model.slice(provider.id.length + 1),
          messages: step.messages,
          tools: deps.tools.map((t) => t.spec),
        });
        const data = { turn, usage: turnUsage(claim.model, usage) };
        const seq = await deps.queue.append(claim.runId, claim.token, "model_turn", data);
        journal.push({ seq, kind: "model_turn", data });
        continue;
      }
      for (const call of step.calls) {
        const tool = deps.tools.find((t) => t.spec.name === call.name);
        const output =
          tool === undefined ? `ferramenta desconhecida: ${call.name}` : await tool.run(call.arguments, abort.signal);
        const data = { callId: call.id, name: call.name, output };
        const seq = await deps.queue.append(claim.runId, claim.token, "tool_result", data);
        journal.push({ seq, kind: "tool_result", data });
      }
    }
    if (lease.state === "canceled") {
      await deps.queue
        .finish(claim.runId, claim.token, { status: "canceled", output: null, error: "cancelada" })
        .catch(() => undefined);
      return "canceled";
    }
    return "lost";
  } catch (error) {
    if (error instanceof LeaseLost || lease.state === "lost") return "lost";
    if (lease.state === "canceled") {
      await deps.queue
        .finish(claim.runId, claim.token, { status: "canceled", output: null, error: "cancelada" })
        .catch(() => undefined);
      return "canceled";
    }
    deps.log?.({ level: "error", msg: "execução falhou", run: claim.runId, error: String(error) });
    await deps.queue
      .finish(claim.runId, claim.token, {
        status: "failed",
        output: null,
        error: error instanceof Error ? error.message : "falha",
      })
      .catch(() => undefined);
    return "failed";
  } finally {
    clearInterval(beat);
    abort.abort();
  }
}

/** Uma rodada do trabalhador: pega uma execução e roda; `false` se não havia nada na fila. */
export async function runOnce(deps: RunnerDeps): Promise<boolean> {
  const claim = await deps.queue.claim(deps.worker, deps.leaseSeconds);
  if (claim === null) return false;
  deps.log?.({ level: "info", msg: "execução pega", run: claim.runId, token: claim.token });
  const outcome = await executeRun(deps, claim);
  deps.log?.({ level: "info", msg: "execução", run: claim.runId, outcome });
  return true;
}

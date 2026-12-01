import type { Escalation, JournalEvent, ModelMessage, ModelTurn, ToolCall } from "./types.ts";

/** Próximo passo da execução, decidido só pelo diário (função pura: retomar = reler o diário). */
export type NextStep =
  | { readonly action: "call_model"; readonly messages: readonly ModelMessage[] }
  | { readonly action: "run_tools"; readonly calls: readonly ToolCall[] }
  | { readonly action: "finish"; readonly output: string }
  | { readonly action: "fail"; readonly error: string }
  | { readonly action: "escalate"; readonly escalation: Escalation };

/** JSON com chaves ordenadas: `{b:1,a:2}` e `{a:2,b:1}` são a mesma chamada. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Kernel do harness com o Governor e o Supervisor (spec 043) fora do modelo:
 * - Supervisor: a mesma ferramenta, com os mesmos argumentos, devolvendo o mesmo resultado pela segunda vez escala para a pessoa (doc 28).
 * - Governor: com o gasto estimado no teto, a execução para antes de chamar o modelo de novo.
 */
export function nextStep(input: {
  instructions: string;
  task: string;
  journal: readonly JournalEvent[];
  maxSteps: number;
  budgetMicros?: number | null;
}): NextStep {
  const messages: ModelMessage[] = [];
  if (input.instructions.trim() !== "") messages.push({ role: "system", content: input.instructions });
  messages.push({ role: "user", content: input.task });
  let lastTurn: ModelTurn | null = null;
  let turns = 0;
  let spentMicros = 0;
  const done = new Set<string>();
  const calls = new Map<string, ToolCall>();
  const seen = new Map<string, number>();
  let repeated: Escalation | null = null;
  for (const event of input.journal) {
    if (event.kind === "model_turn") {
      turns += 1;
      lastTurn = event.data.turn;
      spentMicros += event.data.usage?.costMicros ?? 0;
      if (lastTurn.type === "tools") for (const c of lastTurn.calls) calls.set(c.id, c);
      messages.push(
        lastTurn.type === "tools"
          ? { role: "assistant", content: lastTurn.text, calls: lastTurn.calls }
          : { role: "assistant", content: lastTurn.text },
      );
    } else if (event.kind === "tool_result") {
      done.add(event.data.callId);
      messages.push({ role: "tool", callId: event.data.callId, name: event.data.name, content: event.data.output });
      const args = calls.get(event.data.callId)?.arguments ?? {};
      const signature = `${event.data.name}\u0000${canonicalJson(args)}\u0000${event.data.output}`;
      const attempts = (seen.get(signature) ?? 0) + 1;
      seen.set(signature, attempts);
      if (attempts >= 2 && repeated === null) {
        repeated = {
          reason: "repeated_result",
          tool: event.data.name,
          arguments: args,
          result: event.data.output,
          attempts,
        };
      }
    }
  }
  if (lastTurn?.type === "final") return { action: "finish", output: lastTurn.text };
  if (repeated !== null) return { action: "escalate", escalation: repeated };
  if (lastTurn?.type === "tools") {
    const pending = lastTurn.calls.filter((c) => !done.has(c.id));
    if (pending.length > 0) return { action: "run_tools", calls: pending };
  }
  const budget = input.budgetMicros ?? null;
  if (budget !== null && spentMicros >= budget) {
    return { action: "escalate", escalation: { reason: "budget", spentMicros, budgetMicros: budget } };
  }
  if (turns >= input.maxSteps) return { action: "fail", error: `limite de ${input.maxSteps} passos atingido` };
  return { action: "call_model", messages };
}

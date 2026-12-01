import type { JournalEvent, ModelMessage, ModelTurn, ToolCall } from "./types.ts";

/** Próximo passo da execução, decidido só pelo diário (função pura: retomar = reler o diário). */
export type NextStep =
  | { readonly action: "call_model"; readonly messages: readonly ModelMessage[] }
  | { readonly action: "run_tools"; readonly calls: readonly ToolCall[] }
  | { readonly action: "finish"; readonly output: string }
  | { readonly action: "fail"; readonly error: string };

export function nextStep(input: {
  instructions: string;
  task: string;
  journal: readonly JournalEvent[];
  maxSteps: number;
}): NextStep {
  const messages: ModelMessage[] = [];
  if (input.instructions.trim() !== "") messages.push({ role: "system", content: input.instructions });
  messages.push({ role: "user", content: input.task });
  let lastTurn: ModelTurn | null = null;
  let turns = 0;
  const done = new Set<string>();
  for (const event of input.journal) {
    if (event.kind === "model_turn") {
      turns += 1;
      lastTurn = event.data.turn;
      messages.push(
        lastTurn.type === "tools"
          ? { role: "assistant", content: lastTurn.text, calls: lastTurn.calls }
          : { role: "assistant", content: lastTurn.text },
      );
    } else if (event.kind === "tool_result") {
      done.add(event.data.callId);
      messages.push({ role: "tool", callId: event.data.callId, name: event.data.name, content: event.data.output });
    }
  }
  if (lastTurn?.type === "final") return { action: "finish", output: lastTurn.text };
  if (lastTurn?.type === "tools") {
    const pending = lastTurn.calls.filter((c) => !done.has(c.id));
    if (pending.length > 0) return { action: "run_tools", calls: pending };
  }
  if (turns >= input.maxSteps) return { action: "fail", error: `limite de ${input.maxSteps} passos atingido` };
  return { action: "call_model", messages };
}

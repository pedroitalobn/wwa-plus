import { conductFeedback } from "../conduct/match.ts";
import type { ConductFinding } from "../conduct/types.ts";
import { externalResult } from "./external.ts";
import type { ReviewSubject } from "./review.ts";
import type {
  CrossReview,
  DoneWhen,
  Escalation,
  Evidence,
  JournalEvent,
  ModelMessage,
  ModelTurn,
  ToolCall,
  UndoPrice,
} from "./types.ts";

/** Próximo passo da execução, decidido só pelo diário (função pura: retomar = reler o diário). */
export type NextStep =
  | { readonly action: "call_model"; readonly messages: readonly ModelMessage[] }
  | { readonly action: "run_tools"; readonly calls: readonly ToolCall[] }
  | {
      readonly action: "finish";
      readonly output: string;
      readonly closing: "delivered" | "needs_review";
      readonly evidence: Evidence | null;
    }
  /** O modelo disse que terminou e o critério não passou (spec 110): ESPERADO × VISTO volta para ele. */
  | { readonly action: "verification_failed"; readonly expected: string; readonly seen: string }
  | { readonly action: "fail"; readonly error: string }
  | { readonly action: "escalate"; readonly escalation: Escalation }
  /** Revisão cruzada (spec 132) antes de pedir a assinatura ou de fechar a entrega; `skip` = sem dinheiro para revisar. */
  | { readonly action: "review"; readonly subject: ReviewSubject; readonly skip: "budget" | null }
  /** Portão (spec 111): chamada sem desfazer espera a assinatura de uma pessoa. */
  | { readonly action: "request_approval"; readonly call: ToolCall; readonly conduct?: ConductFinding }
  /** Uma regra da empresa barra a ação (spec 073), mesmo que alguém já tenha aprovado. */
  | { readonly action: "conduct_block"; readonly call: ToolCall; readonly conduct: ConductFinding }
  /** A pessoa recusou: grava "recusado" sem rodar a ferramenta. */
  | { readonly action: "refuse_tool"; readonly call: ToolCall }
  /** Ação com efeito rodou e ainda não tem recibo (por exemplo, o trabalhador caiu logo depois). */
  | {
      readonly action: "issue_receipt";
      readonly call: ToolCall;
      readonly output: string;
      readonly undo: UndoPrice;
      readonly approval: { readonly id: string; readonly by: string } | null;
    };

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
 * - Portão (spec 111): chamada a ferramenta sem desfazer só roda com a aprovação de uma pessoa no diário; recusa não roda. Toda ação com
 *   efeito (sem desfazer ou com limpeza) que rodou ganha um recibo. Com portão, as chamadas rodam uma de cada vez.
 * - Revisão (spec 132): ação sem desfazer passa por dois revisores antes de ir para a pessoa; a entrega também, quando ligado. Entrega com
 *   revisão só fecha ENTREGUE com evidência e os dois de acordo.
 */
export function nextStep(input: {
  instructions: string;
  task: string;
  journal: readonly JournalEvent[];
  maxSteps: number;
  budgetMicros?: number | null;
  /** Preço de desfazer de cada ferramenta pelo nome (o runner devolve `none` para ferramenta desconhecida). */
  undoOf: (tool: string) => UndoPrice;
  /** "Concluído quando" (spec 110); sem ele, o fechamento é PRECISA CONFERIR. */
  doneWhen?: DoneWhen | null;
  /** Turnos anteriores da conversa (spec 152). */
  history?: readonly { readonly input: string | null; readonly output: string | null }[];
  /** O que passa pela revisão cruzada (spec 132); sem isso, nada é revisado. */
  review?: { readonly deliveries: boolean; readonly actions: boolean };
  /** De qual app de fora vem o resultado desta ferramenta (spec 127); `null` quando é nossa. */
  sourceOf?: (tool: string) => string | null;
  /** O que as regras da empresa dizem de uma ação (spec 073). */
  conductOf?: (call: ToolCall) => ConductFinding | null;
}): NextStep {
  const messages: ModelMessage[] = [];
  if (input.instructions.trim() !== "") messages.push({ role: "system", content: input.instructions });
  for (const turn of input.history ?? []) {
    if (turn.input !== null) messages.push({ role: "user", content: turn.input, origin: "history" });
    if (turn.output !== null) messages.push({ role: "assistant", content: turn.output });
  }
  messages.push({ role: "user", content: input.task });
  let lastTurn: ModelTurn | null = null;
  let turns = 0;
  let spentMicros = 0;
  const done = new Set<string>();
  const calls = new Map<string, ToolCall>();
  const seen = new Map<string, number>();
  let repeated: Escalation | null = null;
  const decisions = new Map<string, { decision: "approved" | "refused"; id: string; by: string }>();
  const results = new Map<string, { output: string; refused: boolean }>();
  const receipts = new Set<string>();
  const failures: string[] = [];
  let verifiedAfterLastTurn = false;
  const reviewed = new Set<string>();
  let deliveryReview: CrossReview | null = null;
  const barred: ConductFinding[] = [];
  for (const event of input.journal) {
    if (event.kind === "model_turn") {
      verifiedAfterLastTurn = false;
      deliveryReview = null;
      turns += 1;
      lastTurn = event.data.turn;
      spentMicros += event.data.usage?.costMicros ?? 0;
      if (lastTurn.type === "tools") for (const c of lastTurn.calls) calls.set(c.id, c);
      messages.push(
        lastTurn.type === "tools"
          ? {
              role: "assistant",
              content: lastTurn.text,
              calls: lastTurn.calls,
              ...(event.data.replay === undefined ? {} : { replay: event.data.replay }),
            }
          : { role: "assistant", content: lastTurn.text },
      );
      if (lastTurn.type === "final" && event.data.conduct !== undefined) {
        barred.push(event.data.conduct);
        messages.push({ role: "user", content: conductFeedback(event.data.conduct), origin: "feedback" });
        lastTurn = null;
      }
    } else if (event.kind === "review") {
      for (const o of event.data.opinions) spentMicros += o.usage.costMicros;
      if (event.data.callId === null) deliveryReview = event.data;
      else reviewed.add(event.data.callId);
    } else if (event.kind === "verification") {
      verifiedAfterLastTurn = true;
      failures.push(event.data.seen);
      messages.push({
        role: "user",
        content: `VERIFICAÇÃO FALHOU · ESPERADO ${event.data.expected} · VISTO ${event.data.seen}`,
        origin: "feedback",
      });
    } else if (event.kind === "steer") {
      messages.push({ role: "user", content: event.data.body, origin: "steer" });
    } else if (event.kind === "approval") {
      decisions.set(event.data.callId, {
        decision: event.data.decision,
        id: event.data.approvalId,
        by: event.data.decidedBy,
      });
    } else if (event.kind === "receipt") {
      receipts.add(event.data.receipt.callId);
    } else if (event.kind === "tool_result") {
      done.add(event.data.callId);
      results.set(event.data.callId, { output: event.data.output, refused: event.data.refused === true });
      // Recusa e regra são texto nosso; o que o app respondeu, não.
      const source = event.data.refused === true ? null : (input.sourceOf?.(event.data.name) ?? null);
      messages.push({
        role: "tool",
        callId: event.data.callId,
        name: event.data.name,
        content: source === null ? event.data.output : externalResult(source, event.data.callId, event.data.output),
      });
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
  // Recibo antes de qualquer outro passo: a ação já rodou, o recibo não pode se perder numa queda.
  for (const [callId, r] of results) {
    const call = calls.get(callId);
    if (call === undefined || r.refused || receipts.has(callId)) continue;
    const undo = input.undoOf(call.name);
    if (undo === "one_click") continue;
    const d = decisions.get(callId);
    return {
      action: "issue_receipt",
      call,
      output: r.output,
      undo,
      approval: d?.decision === "approved" ? { id: d.id, by: d.by } : null,
    };
  }
  const budget = input.budgetMicros ?? null;
  const broke = budget !== null && spentMicros >= budget;
  /** A entrega pronta: revisa antes, se for o caso, e só chama de ENTREGUE o que tem evidência e consenso. */
  const deliver = (output: string, evidence: Evidence | null): NextStep => {
    if (input.review?.deliveries === true && deliveryReview === null)
      return { action: "review", subject: { kind: "delivery", output, evidence }, skip: broke ? "budget" : null };
    const agreed = deliveryReview === null || deliveryReview.outcome === "approved";
    return { action: "finish", output, closing: evidence !== null && agreed ? "delivered" : "needs_review", evidence };
  };
  if (lastTurn?.type === "final" && !verifiedAfterLastTurn) {
    // O harness verifica, o modelo não se declara pronto (doc 28 §2).
    const doneWhen = input.doneWhen ?? null;
    if (doneWhen === null) return deliver(lastTurn.text, null);
    let evidence: Evidence | null = null;
    let lastSeen: string | null = null;
    for (const [callId, r] of results) {
      const call = calls.get(callId);
      if (call?.name !== doneWhen.tool || r.refused) continue;
      lastSeen = r.output;
      if (evidence === null && r.output.includes(doneWhen.contains))
        evidence = { tool: call.name, callId, output: r.output };
    }
    if (evidence !== null) return deliver(lastTurn.text, evidence);
    const expected = `um resultado de ${doneWhen.tool} com "${doneWhen.contains}"`;
    const seen = lastSeen ?? `nenhum resultado de ${doneWhen.tool}`;
    const attempts = failures.filter((f) => f === seen).length + 1;
    if (attempts >= 2)
      return { action: "escalate", escalation: { reason: "verification_failed", expected, seen, attempts } };
    return { action: "verification_failed", expected, seen };
  }
  if (repeated !== null) return { action: "escalate", escalation: repeated };
  // Reescrever uma vez é normal; insistir na mesma regra é caso para uma pessoa.
  const hit = barred.at(-1)?.hits[0];
  const again = barred.filter((f) => f.hits.some((h) => h.ruleId === hit?.ruleId)).length;
  if (hit !== undefined && lastTurn === null && again >= 2)
    return { action: "escalate", escalation: { reason: "conduct", rule: hit.rule, seen: hit.seen, attempts: again } };
  if (lastTurn?.type === "tools") {
    const pending = lastTurn.calls.filter((c) => !done.has(c.id));
    const next = pending[0];
    if (next !== undefined) {
      const conduct = input.conductOf?.(next) ?? null;
      if (conduct?.outcome === "block") return { action: "conduct_block", call: next, conduct };
      if (input.undoOf(next.name) !== "none" && conduct === null) return { action: "run_tools", calls: [next] };
      const d = decisions.get(next.id);
      if (d === undefined && input.review?.actions === true && !reviewed.has(next.id))
        return {
          action: "review",
          subject: { kind: "action", call: next, said: lastTurn.text },
          skip: broke ? "budget" : null,
        };
      if (d === undefined) return { action: "request_approval", call: next, ...(conduct === null ? {} : { conduct }) };
      return d.decision === "approved" ? { action: "run_tools", calls: [next] } : { action: "refuse_tool", call: next };
    }
  }
  if (budget !== null && broke) {
    return { action: "escalate", escalation: { reason: "budget", spentMicros, budgetMicros: budget } };
  }
  if (turns >= input.maxSteps) return { action: "fail", error: `limite de ${input.maxSteps} passos atingido` };
  return { action: "call_model", messages };
}

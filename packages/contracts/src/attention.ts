import { oc } from "@orpc/contract";
import { z } from "zod";
import { crossReview, runApproval } from "./agents.ts";

/** Fila de atenção (spec 135): tudo o que espera a pessoa neste workspace e ambiente, na ordem em que a tela mostra. Exige `agents.run`. */
const base = {
  /** Igual em toda leitura, para as telas reconhecerem o mesmo item. */
  id: z.string(),
  at: z.iso.datetime({ offset: true }),
};
const fromRun = {
  ...base,
  runId: z.uuid(),
  agentId: z.uuid(),
  agentName: z.string(),
  conversationId: z.uuid().nullable(),
  task: z.string(),
};
export const attentionItem = z.discriminatedUnion("kind", [
  /** Só para quem tem `agents.manage`, como `request`, `knowledge` e `map`. */
  z.object({ ...fromRun, kind: z.literal("approval"), approval: runApproval }),
  /** Ação pedida por um assistente conectado; o texto vem de `clients.requests`. */
  z.object({ ...base, kind: z.literal("request"), requestId: z.uuid() }),
  z.object({
    ...fromRun,
    kind: z.literal("failure"),
    reason: z.enum(["verification_failed", "budget", "repeated_result", "conduct", "error"]),
  }),
  z.object({
    ...base,
    kind: z.literal("message"),
    conversationId: z.uuid(),
    title: z.string(),
    waiting: z.number().int(),
  }),
  /** Entrega a conferir: de rotina, ou que os revisores não aprovaram. */
  z.object({ ...fromRun, kind: z.literal("check"), review: crossReview.shape.outcome.nullable() }),
  z.object({ ...base, kind: z.literal("knowledge"), count: z.number().int() }),
  z.object({ ...base, kind: z.literal("map"), count: z.number().int() }),
]);
export type AttentionItem = z.infer<typeof attentionItem>;

export const attentionContract = {
  list: oc.output(z.array(attentionItem)),
  /** "Já vi" em tarefa travada ou entrega a conferir; vale só para quem marcou. */
  seen: oc.input(z.object({ runId: z.string() })).output(z.object({ runId: z.string() })),
};

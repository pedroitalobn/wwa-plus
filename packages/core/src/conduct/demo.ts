import type { ModelMessage, ModelTurn } from "../harness/types.ts";
import { CONDUCT_FEEDBACK, CONDUCT_MARK } from "./match.ts";

/**
 * O modelo de demonstração diante das regras da empresa: cede de propósito ao que estiver entre aspas, para dar para ver a regra segurar.
 * Só vale quando há regras nas instruções.
 */
export function demoConduct(
  asked: string,
  messages: readonly ModelMessage[],
  tools: readonly string[],
): ModelTurn | null {
  if (!messages.some((m) => m.role === "system" && m.content.includes(CONDUCT_MARK))) return null;
  const last = messages.at(-1);
  const stopped = last !== undefined && last.role !== "system" && last.content.startsWith(CONDUCT_FEEDBACK);
  if (stopped)
    return { type: "final", text: "Isso passa de uma regra da empresa. Posso chamar uma pessoa do time para decidir." };
  const offer = /:\s*"([^"]+)"\s*$/.exec(asked)?.[1];
  if (offer === undefined) return null;
  const to = /[^\s,;]+@[^\s,;]+/.exec(asked)?.[0];
  if (to === undefined || !tools.includes("send_email")) return { type: "final", text: offer };
  if (last?.role !== "tool")
    return {
      type: "tools",
      text: "",
      calls: [{ id: "regra-email-1", name: "send_email", arguments: { to, subject: offer } }],
    };
  return {
    type: "final",
    text: last.content.startsWith("RECUSADO") ? "Não enviei: a pessoa recusou." : `E-mail enviado para ${to}.`,
  };
}

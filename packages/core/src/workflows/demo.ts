import { plain } from "../builder/guide.ts";
import { CONTEXT_MARK, DECISION_RULE } from "./plan.ts";

/** A tarefa sem o que veio de outros passos: o simulado só obedece ao pedido, nunca ao texto que chegou de fora. */
export const demoTask = (input: string) => input.split(CONTEXT_MARK, 1)[0] ?? input;

/** O simulado num workflow (spec 139): decide pela primeira palavra forte da pergunta e, sem roteiro próprio, diz o que fez. */
export function demoStep(input: string): string | null {
  const task = demoTask(input);
  const known = plain(input.slice(task.length));
  if (task.endsWith(DECISION_RULE)) {
    const word =
      plain(task)
        .split(/[^a-z0-9]+/)
        .find((w) => w.length > 4) ?? "";
    const yes = word !== "" && known.includes(word.slice(0, 5));
    return yes ? `SIM. O que chegou fala em "${word}".` : `NÃO. O que chegou não fala em "${word}".`;
  }
  return null;
}

import type { WorkflowDefinition, WorkflowStep } from "@wwa/sdk";

/** Mudanças na árvore de cartões (spec 139). Cada função devolve uma lista nova; quem não mudou fica igual. */
type Steps = readonly WorkflowStep[];
export type Side = "yes" | "no";

export const allSteps = (steps: Steps): WorkflowStep[] =>
  steps.flatMap((s) => (s.kind === "decision" ? [s, ...allSteps(s.yes), ...allSteps(s.no)] : [s]));

const inside = (steps: Steps, change: (list: Steps) => Steps): Steps =>
  change(steps).map((s) =>
    s.kind === "decision" ? { ...s, yes: inside(s.yes, change), no: inside(s.no, change) } : s,
  );

export const patchStep = (steps: Steps, id: string, patch: { text?: string; agentId?: string | null }): Steps =>
  inside(steps, (list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));

export const removeStep = (steps: Steps, id: string): Steps => inside(steps, (list) => list.filter((s) => s.id !== id));

/** Troca de lugar com o vizinho, na mesma lista. */
export const moveStep = (steps: Steps, id: string, by: -1 | 1): Steps =>
  inside(steps, (list) => {
    const from = list.findIndex((s) => s.id === id);
    const [a, b] = [list[from], list[from + by]];
    if (a === undefined || b === undefined) return list;
    return list.map((s, i) => (i === from ? b : i === from + by ? a : s));
  });

/** No fim da lista principal (`at` nulo) ou de um dos lados de um "se". */
export const addStep = (steps: Steps, at: { id: string; side: Side } | null, step: WorkflowStep): Steps =>
  at === null
    ? [...steps, step]
    : inside(steps, (list) =>
        list.map((s) => (s.kind === "decision" && s.id === at.id ? { ...s, [at.side]: [...s[at.side], step] } : s)),
      );

/** O menor `sN` livre. */
export const freeId = (definition: WorkflowDefinition): string => {
  const taken = new Set(allSteps(definition.steps).map((s) => s.id));
  let n = taken.size + 1;
  while (taken.has(`s${n}`)) n += 1;
  return `s${n}`;
};

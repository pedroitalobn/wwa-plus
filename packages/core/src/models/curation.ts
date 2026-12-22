import type { AgentArea } from "../harness/types.ts";
import {
  EFFORTS,
  type Effort,
  isModelTeam,
  MODEL_CLASSES,
  type ModelClass,
  type ModelEntry,
  type ModelPick,
  type ModelPrice,
  type ModelRole,
  type ModelTeam,
  type PickReason,
  type WorkKind,
  type WorkProfile,
} from "./types.ts";

/** Trabalho típico de cada área, quando o agente não diz o dele. */
const WORK_OF_AREA: Readonly<Record<AgentArea, WorkKind>> = {
  chefe: "operations",
  atendimento: "service",
  vendas: "sales",
  comercial: "sales",
  financas: "analysis",
  inteligencia: "analysis",
  marketing: "content",
  logistica: "operations",
  rh: "documents",
  juridico: "documents",
  ti: "code",
  compras: "operations",
  administrativo: "operations",
  sucesso: "service",
  producao: "operations",
  contabil: "analysis",
  projetos: "operations",
  qualidade: "analysis",
  assistente: "operations",
  tarefas: "operations",
  comunicacoes: "content",
};
export const workOf = (area: AgentArea): WorkKind => WORK_OF_AREA[area];
export const roleOf = (area: AgentArea): ModelRole => (area === "chefe" ? "coordinator" : "executor");

/** Trabalhos em que um erro de raciocínio sai caro: pedem uma classe acima (plan.md, R4). */
const DEMANDING: readonly WorkKind[] = ["analysis", "documents", "code"];

interface Target {
  readonly class: ModelClass;
  readonly effort: Effort;
}
/** Tabela dos times (doc 22), só com os papéis que rodam hoje. */
const TARGETS: Readonly<Record<ModelTeam, Readonly<Record<ModelRole, Target>>>> = {
  economy: { coordinator: { class: "medium", effort: "medium" }, executor: { class: "light", effort: "low" } },
  balanced: { coordinator: { class: "medium", effort: "high" }, executor: { class: "light", effort: "medium" } },
  quality: { coordinator: { class: "strong", effort: "xhigh" }, executor: { class: "medium", effort: "high" } },
};

export function targetOf(team: ModelTeam, profile: WorkProfile): Target & { readonly role: ModelRole } {
  const role = roleOf(profile.area);
  const base = TARGETS[team][role];
  if (role === "coordinator" || team === "economy" || !DEMANDING.includes(profile.work)) return { ...base, role };
  return { class: MODEL_CLASSES[MODEL_CLASSES.indexOf(base.class) + 1] ?? base.class, effort: base.effort, role };
}

/** O maior esforço aceito que não passa do pedido; se todos passam, o menor aceito; `null` se o modelo não aceita esforço. */
export function effortFor(entry: ModelEntry, wanted: Effort): Effort | null {
  const accepted = EFFORTS.filter((e) => entry.efforts.includes(e));
  const limit = EFFORTS.indexOf(wanted);
  return [...accepted].reverse().find((e) => EFFORTS.indexOf(e) <= limit) ?? accepted[0] ?? null;
}

/** Tarefa típica por tipo de trabalho: turnos, tokens de entrada e de resposta por turno. Suposição nossa, só para comparar custos. */
const TYPICAL: Readonly<Record<WorkKind, { turns: number; input: number; output: number }>> = {
  service: { turns: 3, input: 2500, output: 250 },
  sales: { turns: 4, input: 3000, output: 350 },
  content: { turns: 4, input: 3000, output: 900 },
  analysis: { turns: 8, input: 6000, output: 600 },
  documents: { turns: 6, input: 12000, output: 800 },
  code: { turns: 12, input: 10000, output: 900 },
  operations: { turns: 5, input: 3000, output: 300 },
};
/** Quanto o raciocínio multiplica a saída cobrada, por esforço. Também suposição. */
const THINKING: Readonly<Record<Effort, number>> = { low: 1.2, medium: 1.8, high: 3, xhigh: 4.5, max: 7 };

/** Custo em micro-dólares inteiros, arredondado para cima (um modelo barato nunca vira grátis). */
export function costMicros(price: ModelPrice, inputTokens: number, outputTokens: number): number {
  const rate = price.long !== undefined && inputTokens > price.long.tokens ? price.long : price;
  // Arredonda o ruído de ponto flutuante antes de subir: 0,1 × 30 é 3, não 4.
  return Math.ceil(Number((inputTokens * rate.input + outputTokens * rate.output).toFixed(6)));
}

export function taskCostMicros(entry: ModelEntry, work: WorkKind, effort: Effort | null): number {
  const typical = TYPICAL[work];
  const output = Math.round(typical.output * THINKING[effort ?? "medium"]);
  return typical.turns * costMicros(entry.price, typical.input, output);
}

/** `team/<time>`, um modelo exato ou nada que se reconheça. */
export function parseChoice(choice: string): { readonly team: ModelTeam | "default" } | { readonly id: string } | null {
  if (!choice.startsWith("team/")) return choice.includes("/") ? { id: choice } : null;
  const team = choice.slice("team/".length);
  return team === "default" || isModelTeam(team) ? { team } : null;
}

/**
 * Escolhe o modelo entre os disponíveis (spec 131, FR-002). Time: a classe mais próxima do alvo (empate vai para a de cima no Máxima e
 * para a de baixo nos outros), depois os indicados para o trabalho, depois o mais barato. Modelo exato: ele ou nada, nunca outro no lugar.
 */
export function pickModel(
  choice: string,
  profile: WorkProfile,
  available: readonly ModelEntry[],
  defaultTeam: ModelTeam = "balanced",
): ModelPick | null {
  const parsed = parseChoice(choice);
  if (parsed === null) return null;
  // Modelo exato roda no esforço do Equilibrado, para a tela e a execução dizerem a mesma coisa.
  const team = "id" in parsed ? "balanced" : parsed.team === "default" ? defaultTeam : parsed.team;
  const target = targetOf(team, profile);
  const pick = (entry: ModelEntry, reasons: PickReason[]): ModelPick => {
    const effort = effortFor(entry, target.effort);
    return {
      entry,
      role: target.role,
      effort,
      reasons: entry.simulated === true ? ["demo"] : reasons,
      taskCostMicros: taskCostMicros(entry, profile.work, effort),
    };
  };
  if ("id" in parsed) {
    const entry = available.find((e) => e.id === parsed.id);
    return entry === undefined ? null : pick(entry, ["chosen"]);
  }
  const best = rankModels(team, profile, available)[0];
  if (best === undefined) return null;
  const reasons: PickReason[] = [];
  if (best.class !== target.class) reasons.push("nearest_class");
  if (best.fits.includes(profile.work)) reasons.push("fits_work");
  // O mesmo modelo pode chegar por dois fornecedores (direto e gateway): conta uma vez.
  const peers = new Set(
    available
      .filter(
        (e) =>
          e.simulated !== true &&
          e.class === best.class &&
          e.fits.includes(profile.work) === best.fits.includes(profile.work),
      )
      .map((e) => e.id),
  );
  if (peers.size > 1) reasons.push("cheapest_in_class");
  return pick(best, reasons);
}

/** Todos os disponíveis na ordem da curadoria. Os de demonstração só aparecem quando não há nenhum de verdade. */
export function rankModels(team: ModelTeam, profile: WorkProfile, available: readonly ModelEntry[]): ModelEntry[] {
  const target = targetOf(team, profile);
  const wanted = MODEL_CLASSES.indexOf(target.class);
  const real = available.filter((e) => e.simulated !== true);
  const distance = (e: ModelEntry) => {
    const d = MODEL_CLASSES.indexOf(e.class) - wanted;
    // Meio ponto desempata a favor do lado que o time prefere.
    return Math.abs(d) + (d !== 0 && d > 0 !== (team === "quality") ? 0.5 : 0);
  };
  const cost = (e: ModelEntry) => taskCostMicros(e, profile.work, effortFor(e, target.effort));
  return (real.length > 0 ? real : [...available]).toSorted(
    (a, b) =>
      distance(a) - distance(b) ||
      Number(b.fits.includes(profile.work)) - Number(a.fits.includes(profile.work)) ||
      cost(a) - cost(b) ||
      a.id.localeCompare(b.id),
  );
}

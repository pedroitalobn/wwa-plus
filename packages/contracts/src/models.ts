import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea, workKind } from "./agents.ts";

/**
 * Curadoria de modelos (spec 131). Ler e pedir recomendação exigem `agents.run`; conectar fornecedor e trocar o time padrão,
 * `agents.manage`. A chave só entra: nenhuma resposta a devolve, só os últimos caracteres. Custos em dólar, sempre estimados.
 */
export const modelTeam = z.enum(["economy", "balanced", "quality"]);
export const modelClass = z.enum(["light", "medium", "strong", "strongest"]);
export const modelEffort = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type ModelTeam = z.infer<typeof modelTeam>;
export type ModelClass = z.infer<typeof modelClass>;
export type ModelEffort = z.infer<typeof modelEffort>;

const price = z.object({ input: z.number(), output: z.number() });
export const modelEntry = z.object({
  id: z.string(),
  vendor: z.string(),
  name: z.string(),
  class: modelClass,
  /** US$ por milhão de tokens; `long` vale para o pedido inteiro quando a entrada passa de `tokens`. */
  price: price.extend({ long: price.extend({ tokens: z.number().int() }).nullable() }),
  contextTokens: z.number().int(),
  fits: z.array(workKind),
  /** Página do fornecedor com o preço. */
  source: z.string().nullable(),
  /** O fornecedor guarda os dados por 30 dias. */
  retention30d: z.boolean(),
});
export type ModelEntry = z.infer<typeof modelEntry>;

/** O modelo escolhido pela curadoria (ou pela pessoa) e por quê. */
export const modelPick = z.object({
  id: z.string(),
  name: z.string(),
  vendor: z.string(),
  class: modelClass,
  effort: modelEffort.nullable(),
  reasons: z.array(z.enum(["fits_work", "cheapest_in_class", "nearest_class", "chosen", "demo"])),
  taskCostUsd: z.number(),
  retention30d: z.boolean(),
});
export type ModelPick = z.infer<typeof modelPick>;

export const teamOption = z.object({ team: modelTeam, pick: modelPick.nullable() });
export type TeamOption = z.infer<typeof teamOption>;

export const modelVendor = z.object({
  id: z.string(),
  name: z.string(),
  /** País da sede (ISO 3166-1). */
  country: z.string(),
  keyUrl: z.string(),
  gateway: z.boolean(),
  connection: z.object({ keyHint: z.string(), checkedAt: z.iso.datetime({ offset: true }) }).nullable(),
  /** A instalação já oferece este fornecedor. */
  shared: z.boolean(),
  /** Modelos do catálogo ao alcance da chave. */
  served: z.number().int(),
});
export type ModelVendor = z.infer<typeof modelVendor>;

export const modelOverview = z.object({
  /** Nenhum fornecedor conectado: os agentes rodam em demonstração. */
  demo: z.boolean(),
  defaultTeam: modelTeam,
  vendors: z.array(modelVendor),
  catalog: z.array(modelEntry.extend({ available: z.boolean() })),
  agents: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      area: agentArea,
      /** O que ficou gravado: `team/<time>` ou um modelo exato. */
      model: z.string(),
      pick: modelPick.nullable(),
      teams: z.array(teamOption),
    }),
  ),
});
export type ModelOverview = z.infer<typeof modelOverview>;

export const modelRecommendation = z.object({
  demo: z.boolean(),
  /** Com o que já está conectado. */
  teams: z.array(teamOption),
  /** Os melhores do catálogo inteiro para o trabalho, conectados ou não. */
  best: z.array(z.object({ entry: modelEntry, available: z.boolean(), taskCostUsd: z.number() })),
});
export type ModelRecommendation = z.infer<typeof modelRecommendation>;

const vendor = z.string().min(1).max(40);
export const modelsContract = {
  overview: oc.output(modelOverview),
  recommend: oc
    .input(z.object({ area: agentArea, work: workKind.nullable().optional(), team: modelTeam }))
    .output(modelRecommendation),
  /** Confere a chave com o fornecedor antes de guardar. `CONFLICT`: chave recusada ou sem nenhum modelo do catálogo. */
  connect: oc
    .input(z.object({ vendor, key: z.string().trim().min(8).max(500) }))
    .output(z.object({ vendor: z.string(), served: z.number().int() })),
  /** Apaga a chave guardada. */
  disconnect: oc.input(z.object({ vendor })).output(z.object({ vendor: z.string() })),
  setDefaultTeam: oc.input(z.object({ team: modelTeam })).output(z.object({ team: modelTeam })),
};

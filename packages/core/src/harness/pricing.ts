import { costMicros } from "../models/curation.ts";
import { SIMULATED_MODELS } from "../models/simulated.ts";
import type { ModelPrice } from "../models/types.ts";
import type { TurnUsage } from "./types.ts";

/**
 * Custo estimado de um turno, em micro-dólares inteiros (specs 043 e 131). O preço vem da entrada do catálogo; sem ele, vale o fictício do
 * modelo simulado, e modelo sem preço conhecido custa 0.
 */
export function turnUsage(
  model: string,
  usage: { readonly inputTokens: number; readonly outputTokens: number } | undefined,
  price: ModelPrice | undefined = SIMULATED_MODELS.find((e) => e.id === model)?.price,
): TurnUsage {
  const inputTokens = Math.max(0, Math.floor(usage?.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.floor(usage?.outputTokens ?? 0));
  return {
    inputTokens,
    outputTokens,
    costMicros: price === undefined ? 0 : costMicros(price, inputTokens, outputTokens),
  };
}

/** Converte dólares (entrada da pessoa) em micro-dólares inteiros. */
export const usdToMicros = (usd: number) => Math.round(usd * 1_000_000);

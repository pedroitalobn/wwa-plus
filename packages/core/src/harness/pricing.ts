import type { TurnUsage } from "./types.ts";

/**
 * Preço por modelo em US$ por milhão de tokens (spec 043), que é o mesmo número em micro-dólares por token. O simulado tem preço
 * fictício, só para exercitar o teto de gasto; os provedores reais trazem o preço com a spec 006.
 */
export const MODEL_PRICES: Readonly<Record<string, { readonly input: number; readonly output: number }>> = {
  "simulated/scripted": { input: 2, output: 8 },
};

/** Custo estimado de um turno, em micro-dólares inteiros (modelo sem preço conhecido custa 0). */
export function turnUsage(model: string, usage: { inputTokens: number; outputTokens: number } | undefined): TurnUsage {
  const inputTokens = Math.max(0, Math.floor(usage?.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.floor(usage?.outputTokens ?? 0));
  const price = MODEL_PRICES[model];
  const costMicros = price === undefined ? 0 : inputTokens * price.input + outputTokens * price.output;
  return { inputTokens, outputTokens, costMicros };
}

/** Converte dólares (entrada da pessoa) em micro-dólares inteiros. */
export const usdToMicros = (usd: number) => Math.round(usd * 1_000_000);

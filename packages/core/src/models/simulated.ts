import { EFFORTS, type ModelClass, type ModelEntry, WORK_KINDS } from "./types.ts";

const entry = (name: string, modelClass: ModelClass, input: number, output: number): ModelEntry => ({
  id: `simulated/${name}`,
  vendor: "simulated",
  name,
  class: modelClass,
  price: { input, output },
  contextTokens: 200_000,
  fits: WORK_KINDS,
  efforts: EFFORTS,
  source: null,
  simulated: true,
});

/** Entradas de demonstração, com preço fictício só para exercitar times, estimativa e teto de gasto sem chave de fornecedor. */
export const SIMULATED_MODELS: readonly ModelEntry[] = [
  entry("light", "light", 1, 4),
  entry("medium", "medium", 2, 8),
  entry("strong", "strong", 6, 24),
  entry("scripted", "medium", 2, 8),
];

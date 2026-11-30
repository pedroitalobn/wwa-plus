export interface Feature {
  id: string;
  category: string;
  description: string;
  steps: string[];
  passes: boolean;
}

export interface FeatureCheckResult {
  ok: boolean;
  errors: string[];
  total: number;
  passing: number;
}

const ID_PATTERN = /^[A-Z][A-Z0-9]*-\d{3}$/;

function isFeature(value: unknown): value is Feature {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.category === "string" &&
    typeof v.description === "string" &&
    Array.isArray(v.steps) &&
    v.steps.every((s) => typeof s === "string") &&
    typeof v.passes === "boolean"
  );
}

/** Valida a lista de features: formato, ids únicos e passos de verificação presentes. */
export function checkFeatures(data: unknown): FeatureCheckResult {
  const errors: string[] = [];
  if (!Array.isArray(data)) {
    return { ok: false, errors: ["features.json precisa ser uma lista"], total: 0, passing: 0 };
  }
  const seen = new Set<string>();
  let passing = 0;
  data.forEach((item, index) => {
    if (!isFeature(item)) {
      errors.push(`item ${index}: campos obrigatórios id, category, description, steps[] e passes (booleano)`);
      return;
    }
    if (!ID_PATTERN.test(item.id)) errors.push(`${item.id}: id fora do padrão PREFIXO-000`);
    if (seen.has(item.id)) errors.push(`${item.id}: id repetido`);
    seen.add(item.id);
    if (item.steps.length === 0) errors.push(`${item.id}: precisa de pelo menos um passo de verificação`);
    if (item.description.trim().length === 0) errors.push(`${item.id}: descrição vazia`);
    if (item.passes) passing += 1;
  });
  return { ok: errors.length === 0, errors, total: data.length, passing };
}

/** Ids que existiam antes e sumiram: features não podem ser apagadas para a lista parecer completa. */
export function removedIds(before: readonly Feature[], after: readonly Feature[]): string[] {
  const now = new Set(after.map((f) => f.id));
  return before.map((f) => f.id).filter((id) => !now.has(id));
}

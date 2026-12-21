import type { EntityKind } from "../map/types.ts";
import { fold, nameKey } from "./text.ts";
import type { BrainSource } from "./types.ts";

/** Saúde do Cérebro (doc 25): o que pede atenção de uma pessoa, achado por regra, sem modelo. */
export type BrainIssue =
  | { readonly kind: "empty" | "isolated" | "large"; readonly page: PageRef }
  | { readonly kind: "similar"; readonly page: PageRef; readonly other: PageRef }
  | { readonly kind: "conflict"; readonly page: PageRef; readonly label: string; readonly values: readonly string[] }
  | {
      readonly kind: "unread";
      readonly source: { readonly id: string; readonly name: string };
      readonly parts: number;
    };
interface PageRef {
  readonly id: string;
  readonly name: string;
}

const LARGE_PAGE = 8_000;
const MAX_ISSUES = 50;
const STOPPED = new Set(["failed", "canceled", "escalated"]);

/** Distância de edição até `limit`; para cedo quando passa. */
function near(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1)
      next.push(
        Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)),
      );
    if (Math.min(...next) > limit) return false;
    row = next;
  }
  return (row[b.length] ?? limit + 1) <= limit;
}
const digits = (text: string) => text.replace(/\D+/g, " ").trim();
/** Nomes que podem ser a mesma coisa escrita de dois jeitos. Número diferente é outra coisa ("Contrato 12" e "Contrato 13"). */
export const looksAlike = (a: string, b: string) => {
  const [x, y] = [nameKey(a), nameKey(b)];
  if (x === y) return true;
  if (digits(x) !== digits(y) || Math.min(x.length, y.length) < 5) return false;
  return near(x, y, Math.min(x.length, y.length) < 9 ? 1 : 2);
};

export function brainHealth(input: {
  entities: readonly { readonly id: string; readonly kind: EntityKind; readonly name: string }[];
  /** Só os aceitos. */
  facts: readonly { readonly entityId: string; readonly text: string }[];
  links: readonly { readonly fromId: string; readonly toId: string }[];
  sources: readonly BrainSource[];
}): BrainIssue[] {
  const issues: BrainIssue[] = [];
  for (const s of input.sources) {
    const stopped = s.readings.filter((r) => STOPPED.has(r.status)).length;
    if (stopped > 0) issues.push({ kind: "unread", source: { id: s.id, name: s.name }, parts: stopped });
  }
  const factsOf = new Map<string, string[]>();
  for (const f of input.facts) factsOf.set(f.entityId, [...(factsOf.get(f.entityId) ?? []), f.text]);
  const linked = new Set(input.links.flatMap((l) => [l.fromId, l.toId]));
  const pages = input.entities.map((e) => ({
    ref: { id: e.id, name: e.name },
    kind: e.kind,
    facts: factsOf.get(e.id) ?? [],
  }));
  for (const p of pages) {
    const values = new Map<string, Map<string, string>>();
    const labels = new Map<string, string>();
    for (const text of p.facts) {
      const pair = /^([^:]{2,40}):\s+(.+)$/.exec(text);
      if (pair?.[1] === undefined || pair[2] === undefined) continue;
      const label = nameKey(pair[1]);
      labels.set(label, labels.get(label) ?? pair[1].trim());
      const of = values.get(label) ?? new Map<string, string>();
      of.set(fold(pair[2]).replace(/[\s.]+$/, ""), pair[2].trim());
      values.set(label, of);
    }
    for (const [label, of] of values)
      if (of.size > 1)
        issues.push({
          kind: "conflict",
          page: p.ref,
          label: labels.get(label) ?? label,
          values: [...of.values()].slice(0, 4),
        });
  }
  const byKind = new Map<EntityKind, typeof pages>();
  for (const p of pages) byKind.set(p.kind, [...(byKind.get(p.kind) ?? []), p]);
  for (const group of byKind.values()) {
    // Comparar todos com todos só em grupo pequeno; acima disso, vizinhos na ordem alfabética.
    const list = [...group].sort((a, b) => nameKey(a.ref.name).localeCompare(nameKey(b.ref.name)));
    const reach = list.length <= 400 ? list.length : 5;
    for (const [i, a] of list.entries())
      for (const b of list.slice(i + 1, i + 1 + reach))
        if (looksAlike(a.ref.name, b.ref.name)) issues.push({ kind: "similar", page: a.ref, other: b.ref });
  }
  for (const p of pages) {
    if (p.facts.reduce((n, f) => n + f.length, 0) > LARGE_PAGE) issues.push({ kind: "large", page: p.ref });
    if (p.facts.length === 0 && !linked.has(p.ref.id)) issues.push({ kind: "empty", page: p.ref });
    else if (pages.length > 1 && !linked.has(p.ref.id)) issues.push({ kind: "isolated", page: p.ref });
  }
  return issues.slice(0, MAX_ISSUES);
}

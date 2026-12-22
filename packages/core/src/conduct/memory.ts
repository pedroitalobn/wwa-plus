import type { TenantContext } from "../tenancy/types.ts";
import type { ConductRule, ConductTx, ConductVersion } from "./types.ts";

/** Regras da empresa na memória, com as mesmas travas da migração 0041. */
export function createMemoryConduct(now: () => Date) {
  const versions: (ConductVersion & { readonly organizationId: string })[] = [];
  const of = (organizationId: string) =>
    versions.filter((v) => v.organizationId === organizationId).sort((a, b) => b.version - a.version);
  const rulesOf = (organizationId: string): readonly ConductRule[] =>
    structuredClone(of(organizationId).find((v) => v.publishedAt !== null)?.rules ?? []);
  const change = (
    organizationId: string,
    base: { version: number; revision: number },
    patch: (v: ConductVersion) => Partial<ConductVersion>,
  ) => {
    const i = versions.findIndex(
      (v) =>
        v.organizationId === organizationId &&
        v.version === base.version &&
        v.revision === base.revision &&
        v.publishedAt === null,
    );
    const found = versions[i];
    if (found === undefined) return false;
    versions[i] = { ...found, ...structuredClone(patch(found)) };
    return true;
  };
  const tx = (ctx: TenantContext): ConductTx => ({
    async listConductVersions(limit) {
      return structuredClone(of(ctx.organizationId).slice(0, limit)).map(({ organizationId: _, ...v }) => v);
    },
    async conductRules() {
      return rulesOf(ctx.organizationId);
    },
    async saveConductDraft(base, rules) {
      const last = of(ctx.organizationId)[0];
      if ((last?.version ?? 0) !== base.version || (last?.revision ?? 0) !== base.revision) return false;
      if (last !== undefined && last.publishedAt === null)
        return change(ctx.organizationId, base, () => ({
          rules,
          trials: {},
          revision: base.revision + 1,
          createdBy: ctx.userId,
          updatedAt: now(),
        }));
      versions.push({
        organizationId: ctx.organizationId,
        version: base.version + 1,
        revision: 1,
        rules: structuredClone(rules),
        trials: {},
        createdBy: ctx.userId,
        updatedAt: now(),
        publishedBy: null,
        publishedAt: null,
      });
      return true;
    },
    async addConductTrial(base, scenarioId, trial) {
      return change(ctx.organizationId, base, (v) => ({ trials: { ...v.trials, [scenarioId]: trial } }));
    },
    async publishConduct(base) {
      return change(ctx.organizationId, base, () => ({ publishedBy: ctx.userId, publishedAt: now() }));
    },
  });
  return { tx, rulesOf };
}

import type { ConductRule, ConductTrial, ConductTx, ConductVersion, TenantContext } from "@wwa/core";
import type pg from "pg";

interface Row {
  version: number;
  revision: number;
  rules: ConductRule[];
  trials: Record<string, ConductTrial>;
  created_by: string;
  updated_at: Date;
  published_by: string | null;
  published_at: Date | null;
}
const toVersion = (r: Row): ConductVersion => ({
  version: r.version,
  revision: r.revision,
  rules: r.rules,
  trials: r.trials,
  createdBy: r.created_by,
  updatedAt: r.updated_at,
  publishedBy: r.published_by,
  publishedAt: r.published_at,
});

/** Regras da empresa (specs 073 e 074), na transação do tenant. */
export function conductOps(c: pg.PoolClient, ctx: TenantContext): ConductTx {
  const org = ctx.organizationId;
  const DRAFT = "organization_id = $1 and version = $2 and revision = $3 and published_at is null";
  return {
    async listConductVersions(limit) {
      const r = await c.query<Row>(
        `select version, revision, rules, trials, created_by, updated_at, published_by, published_at
           from conduct_versions where organization_id = $1 order by version desc limit $2`,
        [org, limit],
      );
      return r.rows.map(toVersion);
    },
    async conductRules() {
      const r = await c.query<{ rules: ConductRule[] }>(
        `select rules from conduct_versions where organization_id = $1 and published_at is not null
          order by version desc limit 1`,
        [org],
      );
      return r.rows[0]?.rules ?? [];
    },
    async saveConductDraft(base, rules) {
      const value = JSON.stringify(rules);
      const edited = await c.query(
        `update conduct_versions set rules = $4, trials = '{}', revision = revision + 1, created_by = $5, updated_at = now()
          where ${DRAFT}`,
        [org, base.version, base.revision, value, ctx.userId],
      );
      if (edited.rowCount === 1) return true;
      // Rascunho novo só sobre a versão publicada que a pessoa leu; de duas ao mesmo tempo, a chave primária deixa uma.
      const made = await c.query(
        `insert into conduct_versions (organization_id, enterprise_id, partner_id, version, rules, created_by)
         select $1, $2, $3, $4 + 1, $6, $7
          where coalesce((select row(v.version, v.revision, v.published_at is not null) = row($4::integer, $5::integer, true)
                            from conduct_versions v where v.organization_id = $1 order by v.version desc limit 1),
                         $4 = 0 and $5 = 0)
         on conflict do nothing`,
        [org, ctx.enterpriseId, ctx.partnerId, base.version, base.revision, value, ctx.userId],
      );
      return made.rowCount === 1;
    },
    async addConductTrial(base, scenarioId, trial) {
      const r = await c.query(
        `update conduct_versions set trials = trials || jsonb_build_object($4::text, $5::jsonb) where ${DRAFT}`,
        [org, base.version, base.revision, scenarioId, JSON.stringify(trial)],
      );
      return r.rowCount === 1;
    },
    async publishConduct(base) {
      const r = await c.query(`update conduct_versions set published_by = $4, published_at = now() where ${DRAFT}`, [
        org,
        base.version,
        base.revision,
        ctx.userId,
      ]);
      return r.rowCount === 1;
    },
  };
}

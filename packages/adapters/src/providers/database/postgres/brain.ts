import type {
  BrainCandidates,
  BrainPart,
  BrainReceipt,
  BrainRouter,
  BrainRuns,
  BrainSource,
  BrainTx,
  BrainWriteResult,
  RunStatus,
  SourceKind,
  TenantContext,
} from "@wwa/core";
import type pg from "pg";

interface SourceRow {
  id: string;
  kind: SourceKind;
  name: string;
  url: string | null;
  characters: number;
  parts: number;
  created_by: string;
  created_at: Date;
  readings: { part: number; runId: string; status: RunStatus }[];
}
const toSource = (r: SourceRow): BrainSource => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  url: r.url,
  characters: r.characters,
  parts: r.parts,
  createdBy: r.created_by,
  createdAt: r.created_at,
  readings: r.readings,
});
const SOURCE = "id, kind, name, url, characters, parts, created_by, created_at";

type Transaction = <A>(settings: Record<string, string>, work: (c: pg.PoolClient) => Promise<A>) => Promise<A>;

/** O Cérebro na fila de execuções (migração 0035): cada função confere o aluguel. `leased` traduz a perda dele. */
export function brainRuns(transaction: Transaction, leased: <A>(work: () => Promise<A>) => Promise<A>): BrainRuns {
  const call = <A>(sql: string, values: unknown[]) =>
    leased(() =>
      transaction({}, async (c) => {
        const r = await c.query<{ result: A }>(`select ${sql} as result`, values);
        return (r.rows[0] as { result: A }).result;
      }),
    );
  return {
    brainPart: (runId, token) => call<BrainPart | null>("wwa_run_brain_part($1, $2)", [runId, token]),
    brainWrite: (runId, token, entries) =>
      call<BrainWriteResult>("wwa_run_brain_write($1, $2, $3)", [runId, token, JSON.stringify(entries)]),
    brainSearch: (runId, token, terms) =>
      call<BrainCandidates>("wwa_run_brain_search($1, $2, $3)", [runId, token, [...terms]]),
    brainRouter: (runId, token) => call<BrainRouter>("wwa_run_brain_router($1, $2)", [runId, token]),
  };
}

/** A parte do Cérebro na transação do tenant. `scope` filtra por organização, workspace e ambiente em $1 a $3. */
export function brainOps(c: pg.PoolClient, ctx: TenantContext, scope: string, scopeArgs: readonly unknown[]): BrainTx {
  const tenant = [ctx.partnerId, ctx.enterpriseId, ctx.organizationId, ctx.workspaceId, ctx.environment];
  const TENANT = "partner_id, enterprise_id, organization_id, workspace_id, environment";
  return {
    async listBrainSources() {
      const r = await c.query<SourceRow>(
        `select ${SOURCE}, coalesce((
           select jsonb_agg(jsonb_build_object('part', l.part, 'runId', l.run_id, 'status', l.status) order by l.part)
             from (select distinct on (b.part) b.part, b.run_id, a.status
                     from brain_readings b join agent_runs a on a.id = b.run_id
                    where b.source_id = brain_sources.id order by b.part, b.created_at desc, b.id) l), '[]'::jsonb) as readings
           from brain_sources where ${scope} and deleted_at is null order by created_at desc, id`,
        [...scopeArgs],
      );
      return r.rows.map(toSource);
    },
    async insertBrainSource(input) {
      const r = await c.query<Omit<SourceRow, "readings">>(
        `insert into brain_sources (${TENANT}, kind, name, url, sha256, characters, parts, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         on conflict (workspace_id, environment, sha256) where deleted_at is null do nothing returning ${SOURCE}`,
        [...tenant, input.kind, input.name, input.url, input.sha256, input.characters, input.parts, ctx.userId],
      );
      const row = r.rows[0];
      if (row === undefined) return "duplicate";
      await c.query(
        `insert into brain_passages (${TENANT}, source_id, part, position, heading, content)
         select $1, $2, $3, $4, $5, $6, p.part, p.position, p.heading, p.content
           from jsonb_to_recordset($7::jsonb) as p(part integer, position integer, heading text, content text)`,
        [...tenant, row.id, JSON.stringify(input.passages)],
      );
      return toSource({ ...row, readings: [] });
    },
    async insertBrainReading(sourceId, part, runId) {
      // `clock_timestamp`: duas leituras da mesma parte na mesma transação ainda têm ordem.
      await c.query(
        `insert into brain_readings (${TENANT}, source_id, part, run_id, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, clock_timestamp())`,
        [...tenant, sourceId, part, runId],
      );
    },
    async removeBrainSource(id) {
      const gone = await c.query(
        `update brain_sources set deleted_at = now() where ${scope} and id = $4 and deleted_at is null`,
        [...scopeArgs, id],
      );
      if (gone.rowCount !== 1) return null;
      await c.query("delete from brain_passages where source_id = $1", [id]);
      const lost = await c.query<{ fact_id: string | null; link_id: string | null }>(
        "delete from brain_receipts where source_id = $1 returning fact_id, link_id",
        [id],
      );
      const withdraw = async (table: "map_facts" | "map_links", column: "fact_id" | "link_id") => {
        const ids = [...new Set(lost.rows.map((x) => x[column]).filter((x) => x !== null))];
        const r = await c.query(
          `update ${table} t set status = 'withdrawn' where t.id = any($1::uuid[]) and t.source_kind = 'document' and t.status = 'accepted'
              and not exists (select 1 from brain_receipts b where b.${column} = t.id)`,
          [ids],
        );
        return r.rowCount ?? 0;
      };
      return { facts: await withdraw("map_facts", "fact_id"), links: await withdraw("map_links", "link_id") };
    },
    async listBrainReceipts(entityId) {
      const r = await c.query<{
        fact_id: string | null;
        link_id: string | null;
        source_id: string;
        source: string;
        part: number;
        quote: string;
      }>(
        `select b.fact_id, b.link_id, b.source_id, s.name as source, b.part, b.quote
           from brain_receipts b join brain_sources s on s.id = b.source_id
          where b.fact_id in (select id from map_facts where entity_id = $1)
             or b.link_id in (select id from map_links where from_id = $1 or to_id = $1)
          order by b.created_at, b.id`,
        [entityId],
      );
      return r.rows.map(
        (x): BrainReceipt => ({
          factId: x.fact_id,
          linkId: x.link_id,
          sourceId: x.source_id,
          source: x.source,
          part: x.part,
          quote: x.quote,
        }),
      );
    },
    async brainCandidates(terms) {
      const r = await c.query<{ found: BrainCandidates }>("select wwa_brain_candidates($1, $2, $3) as found", [
        ctx.workspaceId,
        ctx.environment,
        [...terms],
      ]);
      return (r.rows[0] as { found: BrainCandidates }).found;
    },
    async getBrainCurator() {
      const r = await c.query<{ id: string }>(
        `select a.id from brain_settings s join agents a on a.id = s.curator_agent_id and a.archived_at is null
          where s.workspace_id = $1 and s.environment = $2`,
        [ctx.workspaceId, ctx.environment],
      );
      return r.rows[0]?.id ?? null;
    },
    async setBrainCurator(agentId) {
      await c.query(
        `insert into brain_settings (${TENANT}, curator_agent_id) values ($1, $2, $3, $4, $5, $6)
         on conflict (workspace_id, environment) do update set curator_agent_id = excluded.curator_agent_id, updated_at = now()`,
        [...tenant, agentId],
      );
    },
  };
}

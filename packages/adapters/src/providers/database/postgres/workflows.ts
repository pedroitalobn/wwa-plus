import type {
  StepResult,
  TenantContext,
  WorkflowDefinition,
  WorkflowQueue,
  WorkflowRecord,
  WorkflowRunRecord,
  WorkflowStop,
  WorkflowTx,
} from "@wwa/core";
import type pg from "pg";

interface WorkflowRow {
  id: string;
  name: string;
  version: number;
  definition: WorkflowDefinition;
  active_version: number | null;
  simulated_version: number | null;
  next_run_at: Date | null;
  has_address: boolean;
  created_at: Date;
  updated_at: Date;
}
const toWorkflow = (r: WorkflowRow): WorkflowRecord => ({
  id: r.id,
  name: r.name,
  version: r.version,
  definition: r.definition,
  activeVersion: r.active_version,
  simulatedVersion: r.simulated_version,
  nextRunAt: r.next_run_at,
  hasAddress: r.has_address,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const SELECT = `select w.id, w.name, w.version, v.definition, w.active_version, w.simulated_version, w.next_run_at,
                       w.event_hash is not null as has_address, w.created_at, w.updated_at
                  from workflows w join workflow_versions v on v.workflow_id = w.id and v.version = w.version`;

type Transaction = <A>(settings: Record<string, string>, work: (c: pg.PoolClient) => Promise<A>) => Promise<A>;

/** O que o trabalhador e o endereço secreto usam (funções da migração 0040). */
export function workflowQueue(transaction: Transaction): WorkflowQueue {
  const one = <A>(sql: string, values: unknown[]) =>
    transaction({}, async (c) => {
      const r = await c.query<{ result: A }>(`select ${sql} as result`, values);
      return (r.rows[0] as { result: A }).result;
    });
  return {
    dueWorkflows(limit) {
      return transaction({}, async (c) => {
        const r = await c.query("select * from wwa_workflows_due($1)", [limit]);
        return r.rows.map((x) => ({ id: x.id, schedule: x.schedule, nextRunAt: x.next_run_at }));
      });
    },
    fireWorkflow: (id, expected, next) => one<string | null>("wwa_workflow_fire($1, $2, $3)", [id, expected, next]),
    workflowEvent: ({ hash, key, data }) => one("wwa_workflow_event($1, $2, $3)", [hash, key, data]),
    readyWorkflows(limit) {
      return transaction({}, async (c) => {
        const r = await c.query<{ id: string; definition: WorkflowDefinition; data: string; results: StepResult[] }>(
          "select * from wwa_workflows_ready($1)",
          [limit],
        );
        return r.rows;
      });
    },
    advanceWorkflow: ({ id, done, stepId, agentId, input }) =>
      one("wwa_workflow_advance($1, $2, $3, $4, $5)", [id, done, stepId, agentId, input]),
    finishWorkflow: ({ id, done, output, stop }) =>
      one<boolean>("wwa_workflow_finish($1, $2, $3, $4)", [
        id,
        done,
        output,
        stop === null ? null : JSON.stringify(stop),
      ]),
  };
}

export function workflowOps(c: pg.PoolClient, ctx: TenantContext, scope: string, scopeArgs: string[]): WorkflowTx {
  const place = [ctx.partnerId, ctx.enterpriseId, ctx.organizationId, ctx.workspaceId, ctx.environment];
  const inScope = scope.replaceAll(/\b(organization_id|workspace_id|environment)\b/g, "w.$1");
  const get = async (id: string) => {
    const r = await c.query<WorkflowRow>(`${SELECT} where ${inScope} and w.id = $4 and w.deleted_at is null`, [
      ...scopeArgs,
      id,
    ]);
    const row = r.rows[0];
    return row === undefined ? null : toWorkflow(row);
  };
  const addVersion = (id: string, version: number, name: string, definition: WorkflowDefinition) =>
    c.query(
      `insert into workflow_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, workflow_id, version, name,
                                      definition, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [...place, id, version, name, JSON.stringify(definition), ctx.userId],
    );
  return {
    async listWorkflows() {
      const r = await c.query<WorkflowRow>(
        `${SELECT} where ${inScope} and w.deleted_at is null order by w.created_at desc, w.id`,
        scopeArgs,
      );
      return r.rows.map(toWorkflow);
    },
    async insertWorkflow({ name, definition }) {
      const r = await c.query<{ id: string }>(
        `insert into workflows (partner_id, enterprise_id, organization_id, workspace_id, environment, name, created_by)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [...place, name, ctx.userId],
      );
      const id = r.rows[0]?.id ?? "";
      await addVersion(id, 1, name, definition);
      const made = await get(id);
      if (made === null) throw new Error("insert sem retorno");
      return made;
    },
    async saveWorkflowVersion({ id, expected, name, definition }) {
      const r = await c.query<{ version: number }>(
        `update workflows set version = version + 1, name = $5, updated_at = now()
          where ${scope} and id = $4 and version = $6 and deleted_at is null returning version`,
        [...scopeArgs, id, name, expected],
      );
      const version = r.rows[0]?.version;
      if (version === undefined) return (await get(id)) === null ? null : "conflict";
      await addVersion(id, version, name, definition);
      return get(id);
    },
    async listWorkflowVersions(id) {
      const r = await c.query<{
        version: number;
        name: string;
        definition: WorkflowDefinition;
        created_by: string;
        created_at: Date;
      }>(
        `select version, name, definition, created_by, created_at from workflow_versions
          where ${scope} and workflow_id = $4 order by version desc`,
        [...scopeArgs, id],
      );
      return r.rows.map((v) => ({
        version: v.version,
        name: v.name,
        definition: v.definition,
        createdBy: v.created_by,
        createdAt: v.created_at,
      }));
    },
    async updateWorkflow(id, patch) {
      const values: unknown[] = [...scopeArgs, id];
      const sets: string[] = [];
      const put = (column: string, value: unknown) => {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      };
      if (patch.activeVersion !== undefined) put("active_version", patch.activeVersion);
      if (typeof patch.activeVersion === "number") put("activated_by", ctx.userId);
      if (patch.nextRunAt !== undefined) put("next_run_at", patch.nextRunAt);
      if (patch.simulatedVersion !== undefined) put("simulated_version", patch.simulatedVersion);
      if (patch.eventHash !== undefined) put("event_hash", patch.eventHash);
      if (patch.deleted === true) sets.push("deleted_at = now()");
      if (sets.length === 0) return;
      await c.query(
        `update workflows set ${sets.join(", ")} where ${scope} and id = $4 and deleted_at is null`,
        values,
      );
    },
    async insertWorkflowRun({ workflowId, version, definition, data }) {
      const r = await c.query<{ id: string }>(
        `insert into workflow_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, workflow_id, version, definition,
                                    data, started_by, created_by)
         select $1, $2, $3, $4, $5, w.id, $7, $8, $9, 'manual', $10 from workflows w
          where w.id = $6 and w.organization_id = $3 and w.workspace_id = $4 and w.environment = $5 and w.deleted_at is null
         returning id`,
        [...place, workflowId, version, JSON.stringify(definition), data, ctx.userId],
      );
      const id = r.rows[0]?.id;
      if (id === undefined) throw new Error("workflow fora do tenant");
      return id;
    },
    async listWorkflowRuns(workflowId, limit) {
      const r = await c.query<{
        id: string;
        workflow_id: string;
        version: number;
        definition: WorkflowDefinition;
        data: string;
        started_by: WorkflowRunRecord["startedBy"];
        status: WorkflowRunRecord["status"];
        output: string | null;
        stop: WorkflowStop | null;
        created_at: Date;
        finished_at: Date | null;
        steps: WorkflowRunRecord["steps"];
      }>(
        `select w.id, w.workflow_id, w.version, w.definition, w.data, w.started_by, w.status, w.output, w.stop, w.created_at, w.finished_at,
                coalesce((select jsonb_agg(jsonb_build_object('stepId', a.workflow_step, 'runId', a.id, 'agentId', a.agent_id,
                                                              'status', a.status, 'output', a.output) order by a.created_at)
                            from agent_runs a where a.workflow_run_id = w.id), '[]'::jsonb) as steps
           from workflow_runs w
          where ${inScope} and ($4::uuid is null or w.workflow_id = $4)
          order by w.created_at desc, w.id limit $5`,
        [...scopeArgs, workflowId, limit],
      );
      return r.rows.map((x) => ({
        id: x.id,
        workflowId: x.workflow_id,
        version: x.version,
        definition: x.definition,
        data: x.data,
        startedBy: x.started_by,
        status: x.status,
        output: x.output,
        stop: x.stop,
        createdAt: x.created_at,
        finishedAt: x.finished_at,
        steps: x.steps,
      }));
    },
    async cancelWorkflowRun(id) {
      const r = await c.query(
        `update workflow_runs set status = 'canceled', finished_at = clock_timestamp()
          where ${scope} and id = $4 and status = 'running'`,
        [...scopeArgs, id],
      );
      if (r.rowCount !== 1) return false;
      await c.query(
        `update agent_runs set cancel_requested = true
          where ${scope} and workflow_run_id = $4 and status in ('queued', 'running', 'awaiting_approval')`,
        [...scopeArgs, id],
      );
      return true;
    },
  };
}

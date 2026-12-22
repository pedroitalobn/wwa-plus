import type { AgentRecord, RunStatus } from "../harness/types.ts";
import type { TenantContext } from "../tenancy/types.ts";
import type {
  WorkflowDefinition,
  WorkflowQueue,
  WorkflowRecord,
  WorkflowRunRecord,
  WorkflowTx,
  WorkflowVersionRecord,
} from "./types.ts";

interface Scope {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: string;
}
interface Stored extends Scope {
  readonly id: string;
  readonly version: number;
  readonly activeVersion: number | null;
  readonly simulatedVersion: number | null;
  readonly nextRunAt: Date | null;
  readonly eventHash: string | null;
  readonly activatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deleted: boolean;
}
type StoredRun = Omit<WorkflowRunRecord, "steps"> &
  Scope & { readonly createdBy: string; readonly dedup: string | null };
export interface MemoryStep {
  readonly id: string;
  readonly agentId: string;
  readonly stepId: string;
  readonly status: RunStatus;
  readonly output: string | null;
}
const OPEN: readonly RunStatus[] = ["queued", "running", "awaiting_approval"];

/** Workflows na memória, com as mesmas regras das funções da migração 0040. */
export function createMemoryWorkflows(deps: {
  now: () => Date;
  nextId: () => string;
  agents: (AgentRecord & Scope)[];
  isMember: (userId: string, organizationId: string) => boolean;
  /** Passos já criados de uma vez, na ordem. */
  steps: (workflowRunId: string) => MemoryStep[];
  startStep: (run: Scope & { id: string; createdBy: string }, stepId: string, agentId: string, input: string) => void;
  cancelStep: (runId: string) => void;
  audit: (scope: Scope, actorId: string, action: string, workflowId: string, data: Record<string, unknown>) => void;
}) {
  const { now, nextId } = deps;
  const workflows: Stored[] = [];
  const versions: (WorkflowVersionRecord & { workflowId: string })[] = [];
  const runs: StoredRun[] = [];
  const copy = <T>(value: T): T => structuredClone(value);
  const set = <T extends { id: string }>(list: T[], id: string, change: Partial<T>) => {
    const i = list.findIndex((x) => x.id === id);
    const found = list[i];
    if (found !== undefined) list[i] = { ...found, ...change };
  };
  const versionOf = (id: string, version: number | null) =>
    versions.find((v) => v.workflowId === id && v.version === version);
  const toRecord = (w: Stored): WorkflowRecord => {
    const v = versionOf(w.id, w.version);
    if (v === undefined) throw new Error("workflow sem versão");
    return {
      id: w.id,
      name: v.name,
      version: w.version,
      definition: copy(v.definition),
      activeVersion: w.activeVersion,
      simulatedVersion: w.simulatedVersion,
      nextRunAt: w.nextRunAt,
      hasAddress: w.eventHash !== null,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    };
  };
  const toRun = (r: StoredRun): WorkflowRunRecord => ({
    id: r.id,
    workflowId: r.workflowId,
    version: r.version,
    definition: copy(r.definition),
    data: r.data,
    startedBy: r.startedBy,
    status: r.status,
    output: r.output,
    stop: r.stop,
    createdAt: r.createdAt,
    finishedAt: r.finishedAt,
    steps: deps.steps(r.id).map(({ id, ...s }) => ({ ...s, runId: id })),
  });
  const insertRun = (
    w: Stored,
    input: {
      version: number;
      definition: WorkflowDefinition;
      data: string;
      startedBy: WorkflowRunRecord["startedBy"];
      createdBy: string;
      dedup: string | null;
    },
  ) => {
    const id = nextId();
    runs.push({
      id,
      workflowId: w.id,
      organizationId: w.organizationId,
      workspaceId: w.workspaceId,
      environment: w.environment,
      status: "running",
      output: null,
      stop: null,
      createdAt: now(),
      finishedAt: null,
      ...input,
      definition: copy(input.definition),
    });
    return id;
  };
  const begin = (w: Stored, how: "schedule" | "event", data: string, dedup: string | null) => {
    const live = versionOf(w.id, w.activeVersion);
    if (live === undefined || w.deleted || w.activatedBy === null) return null;
    if (!deps.isMember(w.activatedBy, w.organizationId)) return null;
    const id = insertRun(w, {
      version: live.version,
      definition: live.definition,
      data: data.slice(0, 20_000),
      startedBy: how,
      createdBy: w.activatedBy,
      dedup,
    });
    deps.audit(w, w.activatedBy, "workflow.started", w.id, { workflowRunId: id, by: how });
    return id;
  };
  /** A vez ainda está como o trabalhador a leu. */
  const asRead = (id: string, done: number) => {
    const r = runs.find((x) => x.id === id);
    return r !== undefined && r.status === "running" && deps.steps(id).length === done ? r : null;
  };

  const queue: WorkflowQueue = {
    async dueWorkflows(limit) {
      return workflows
        .flatMap((w) => {
          const trigger = versionOf(w.id, w.activeVersion)?.definition.trigger;
          return !w.deleted && w.nextRunAt !== null && w.nextRunAt <= now() && trigger?.kind === "schedule"
            ? [{ id: w.id, schedule: trigger.schedule, nextRunAt: w.nextRunAt }]
            : [];
        })
        .slice(0, limit);
    },
    async fireWorkflow(id, expected, next) {
      const w = workflows.find((x) => x.id === id);
      if (w === undefined || w.nextRunAt?.getTime() !== expected.getTime() || next <= expected) return null;
      set(workflows, id, { nextRunAt: next });
      return begin(w, "schedule", "", null);
    },
    async workflowEvent({ hash, key, data }) {
      const w = workflows.find((x) => x.eventHash === hash && !x.deleted);
      if (w === undefined || versionOf(w.id, w.activeVersion)?.definition.trigger.kind !== "event") return "not_found";
      const mine = runs.filter((r) => r.workflowId === w.id);
      if (key !== null && mine.some((r) => r.dedup === key)) return "repeated";
      if (mine.filter((r) => r.status === "running").length >= 100) return "busy";
      return begin(w, "event", data, key) === null ? "not_found" : "started";
    },
    async readyWorkflows(limit) {
      return runs
        .filter((r) => r.status === "running" && !deps.steps(r.id).some((s) => OPEN.includes(s.status)))
        .slice(0, limit)
        .map((r) => ({
          id: r.id,
          definition: copy(r.definition),
          data: r.data,
          results: deps.steps(r.id).map(({ stepId, status, output }) => ({ stepId, status, output })),
        }));
    },
    async advanceWorkflow({ id, done, stepId, agentId, input }) {
      const r = asRead(id, done);
      if (r === null) return "stale";
      if (!deps.isMember(r.createdBy, r.organizationId)) return "no_person";
      const agent = deps.agents.find(
        (a) => a.id === agentId && a.workspaceId === r.workspaceId && a.environment === r.environment,
      );
      if (agent === undefined) return "no_agent";
      deps.startStep(r, stepId, agentId, input);
      return "ok";
    },
    async finishWorkflow({ id, done, output, stop }) {
      const r = asRead(id, done);
      if (r === null) return false;
      set(runs, id, { status: stop === null ? "completed" : "stopped", output, stop, finishedAt: now() });
      deps.audit(r, r.createdBy, stop === null ? "workflow.completed" : "workflow.stopped", r.workflowId, {
        workflowRunId: id,
        ...stop,
      });
      return true;
    },
  };

  const tx = (ctx: TenantContext): WorkflowTx => {
    const here = (x: Scope) =>
      x.organizationId === ctx.organizationId && x.workspaceId === ctx.workspaceId && x.environment === ctx.environment;
    const mine = (id: string) => workflows.find((w) => w.id === id && here(w) && !w.deleted);
    const addVersion = (workflowId: string, version: number, name: string, definition: WorkflowDefinition) =>
      versions.push({
        workflowId,
        version,
        name,
        definition: copy(definition),
        createdBy: ctx.userId,
        createdAt: now(),
      });
    return {
      async listWorkflows() {
        return workflows
          .filter((w) => here(w) && !w.deleted)
          .reverse()
          .map(toRecord);
      },
      async insertWorkflow({ name, definition }) {
        const w: Stored = {
          id: nextId(),
          organizationId: ctx.organizationId,
          workspaceId: ctx.workspaceId,
          environment: ctx.environment,
          version: 1,
          activeVersion: null,
          simulatedVersion: null,
          nextRunAt: null,
          eventHash: null,
          activatedBy: null,
          createdAt: now(),
          updatedAt: now(),
          deleted: false,
        };
        workflows.push(w);
        addVersion(w.id, 1, name, definition);
        return toRecord(w);
      },
      async saveWorkflowVersion({ id, expected, name, definition }) {
        const w = mine(id);
        if (w === undefined) return null;
        if (w.version !== expected) return "conflict";
        addVersion(id, expected + 1, name, definition);
        const saved = { ...w, version: expected + 1, updatedAt: now() };
        set(workflows, id, saved);
        return toRecord(saved);
      },
      async listWorkflowVersions(id) {
        return mine(id) === undefined
          ? []
          : versions
              .filter((v) => v.workflowId === id)
              .reverse()
              .map(({ workflowId: _w, ...v }) => copy(v));
      },
      async updateWorkflow(id, patch) {
        if (mine(id) === undefined) return;
        set(workflows, id, {
          ...(patch.activeVersion === undefined
            ? {}
            : {
                activeVersion: patch.activeVersion,
                ...(patch.activeVersion === null ? {} : { activatedBy: ctx.userId }),
              }),
          ...(patch.nextRunAt === undefined ? {} : { nextRunAt: patch.nextRunAt }),
          ...(patch.simulatedVersion === undefined ? {} : { simulatedVersion: patch.simulatedVersion }),
          ...(patch.eventHash === undefined ? {} : { eventHash: patch.eventHash }),
          ...(patch.deleted === undefined ? {} : { deleted: true }),
        });
      },
      async insertWorkflowRun({ workflowId, version, definition, data }) {
        const w = mine(workflowId);
        if (w === undefined) throw new Error("workflow fora do tenant");
        return insertRun(w, {
          version,
          definition,
          data,
          startedBy: "manual",
          createdBy: ctx.userId,
          dedup: null,
        });
      },
      async listWorkflowRuns(workflowId, limit) {
        return runs
          .filter((r) => here(r) && (workflowId === null || r.workflowId === workflowId))
          .reverse()
          .slice(0, limit)
          .map(toRun);
      },
      async cancelWorkflowRun(id) {
        const r = runs.find((x) => x.id === id && here(x));
        if (r?.status !== "running") return false;
        set(runs, id, { status: "canceled", finishedAt: now() });
        for (const s of deps.steps(id)) if (OPEN.includes(s.status)) deps.cancelStep(s.id);
        return true;
      },
    };
  };
  return { queue, tx };
}

import type { AgentRecord, ApprovalRecord, RunRecord, RunStatus } from "../harness/types.ts";
import type { LiveAgent, LiveEdge, LiveEdgeKind, LivePerson, LiveRef, LiveTeam } from "./types.ts";

const ACTIVE: ReadonlySet<RunStatus> = new Set(["queued", "running"]);
const PRIORITY: Readonly<Record<RunStatus, number>> = {
  awaiting_approval: 3,
  escalated: 3,
  running: 2,
  queued: 1,
  completed: 0,
  failed: 0,
  canceled: 0,
};
/** Fila que vira gargalo: 3 ou mais esperando, ou alguém esperando há 10 minutos. */
const BOTTLENECK_QUEUE = 3;
const BOTTLENECK_MS = 10 * 60_000;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/** O agente que delegou: o último elo do tipo agente na cadeia de quem pediu. */
const delegatorOf = (run: RunRecord) => [...run.requesterChain].reverse().find((l) => l.kind === "agent")?.id ?? null;

/**
 * Projeção pura do time ao vivo (doc 32): só evento real vira linha. `runs` traz as ativas, as da janela e a mais recente de cada agente;
 * `approvals`, os pedidos pendentes. Com `redact` (modo TV) não sai conteúdo: sem tarefa e pessoas só com as iniciais.
 */
export function projectLiveTeam(input: {
  agents: readonly AgentRecord[];
  runs: readonly RunRecord[];
  approvals: readonly ApprovalRecord[];
  people: readonly { userId: string; name: string }[];
  now: Date;
  windowMinutes: number;
  redact: boolean;
}): LiveTeam {
  const { now, redact } = input;
  const since = now.getTime() - input.windowMinutes * 60_000;
  const inWindow = (d: Date | null) => d !== null && d.getTime() >= since;
  const runById = new Map(input.runs.map((r) => [r.id, r]));

  const agents: LiveAgent[] = input.agents.map((a) => {
    const own = input.runs.filter((r) => r.agentId === a.id);
    let lead: RunRecord | null = null;
    for (const r of own) {
      if (lead === null) lead = r;
      else {
        const pa = PRIORITY[r.status];
        const pb = PRIORITY[lead.status];
        if (pa > pb || (pa === pb && r.createdAt > lead.createdAt)) lead = r;
      }
    }
    const working = lead !== null && (ACTIVE.has(lead.status) || lead.status === "awaiting_approval");
    return {
      agentId: a.id,
      memberId: a.memberId,
      name: a.name,
      area: a.area,
      status: lead?.status ?? null,
      closing: lead?.closing ?? null,
      task: redact || lead === null || !working ? null : lead.input,
      since: lead === null ? null : working ? lead.createdAt : (lead.finishedAt ?? lead.createdAt),
      active: own.filter((r) => ACTIVE.has(r.status)).length,
      waiting: own.filter((r) => r.status === "awaiting_approval").length,
    };
  });

  const edges = new Map<
    string,
    { kind: LiveEdgeKind; from: LiveRef; to: LiveRef; count: number; queue: number; oldest: Date | null; last: Date }
  >();
  const touch = (
    kind: LiveEdgeKind,
    from: LiveRef,
    to: LiveRef,
    at: Date,
    counted: boolean,
    waitingSince: Date | null,
  ) => {
    const key = `${kind}|${from.kind}:${from.id}|${to.kind}:${to.id}`;
    const e = edges.get(key) ?? { kind, from, to, count: 0, queue: 0, oldest: null, last: at };
    if (counted) e.count += 1;
    if (waitingSince !== null) {
      e.queue += 1;
      if (e.oldest === null || waitingSince < e.oldest) e.oldest = waitingSince;
    }
    if (at > e.last) e.last = at;
    edges.set(key, e);
  };
  const agentIds = new Set(input.agents.map((a) => a.id));
  for (const r of input.runs) {
    if (!agentIds.has(r.agentId)) continue;
    const to: LiveRef = { kind: "agent", id: r.agentId };
    const created = inWindow(r.createdAt);
    const waitingHere = r.status === "queued" ? r.createdAt : null;
    if (r.parentRunId === null) {
      const person = r.requesterChain[0];
      if (person?.kind === "person" && (created || waitingHere !== null)) {
        touch("request", { kind: "person", id: person.id }, to, r.createdAt, created, waitingHere);
      }
      continue;
    }
    const delegator = runById.get(r.parentRunId)?.agentId ?? delegatorOf(r);
    if (delegator === null || !agentIds.has(delegator)) continue;
    const from: LiveRef = { kind: "agent", id: delegator };
    if (created || waitingHere !== null) touch("delegation", from, to, r.createdAt, created, waitingHere);
    if (r.status === "completed" && inWindow(r.finishedAt) && r.finishedAt !== null) {
      touch("delivery", to, from, r.finishedAt, true, null);
    }
  }
  for (const a of input.approvals) {
    const run = runById.get(a.runId);
    const person = run?.requesterChain[0];
    if (run === undefined || person?.kind !== "person" || !agentIds.has(run.agentId)) continue;
    touch(
      "approval",
      { kind: "agent", id: run.agentId },
      { kind: "person", id: person.id },
      a.requestedAt,
      inWindow(a.requestedAt),
      a.requestedAt,
    );
  }

  const liveEdges: LiveEdge[] = [...edges.values()].map((e) => ({
    kind: e.kind,
    from: e.from,
    to: e.to,
    count: e.count,
    queue: e.queue,
    oldestWaitingAt: e.oldest,
    lastAt: e.last,
    bottleneck:
      e.queue >= BOTTLENECK_QUEUE || (e.oldest !== null && now.getTime() - e.oldest.getTime() >= BOTTLENECK_MS),
  }));
  const involved = new Set(
    liveEdges
      .flatMap((e) => [e.from, e.to])
      .filter((r) => r.kind === "person")
      .map((r) => r.id),
  );
  const people: LivePerson[] = input.people
    .filter((p) => involved.has(p.userId))
    .map((p) => ({ userId: p.userId, name: redact ? initials(p.name) : p.name }));

  return {
    at: now,
    windowMinutes: input.windowMinutes,
    redacted: redact,
    agents,
    people,
    edges: liveEdges,
    indicators: {
      tasksLastHour: input.runs.filter(
        (r) => r.status === "completed" && r.finishedAt !== null && now.getTime() - r.finishedAt.getTime() <= 3_600_000,
      ).length,
      active: input.runs.filter((r) => ACTIVE.has(r.status)).length,
      waitingApprovals: input.approvals.length,
      blocked: agents.filter(
        (a) =>
          a.status === "failed" || a.status === "escalated" || (a.status === "completed" && a.closing === "blocked"),
      ).length,
    },
  };
}

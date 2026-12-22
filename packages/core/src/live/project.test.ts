import { describe, expect, it } from "vitest";
import type { AgentRecord, ApprovalRecord, RunRecord } from "../harness/types.ts";
import { projectLiveTeam } from "./project.ts";

const NOW = new Date("2026-12-01T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const ANA = "00000000-0000-4000-8000-00000000aaaa";
const agent = (id: string, name: string, area: AgentRecord["area"] = "atendimento"): AgentRecord => ({
  id,
  name,
  instructions: "",
  model: "simulated/scripted",
  maxConcurrency: 2,
  memberId: null,
  area,
  runBudgetMicros: null,
  pausedAt: null,
  work: null,
  autonomy: "undoable",
  reviewDeliveries: false,
  createdAt: ago(600),
});
const run = (over: Partial<RunRecord> & Pick<RunRecord, "id" | "agentId" | "status">): RunRecord => ({
  input: `tarefa ${over.id}`,
  output: null,
  error: null,
  claims: 0,
  budgetMicros: null,
  spentMicros: 0,
  escalation: null,
  doneWhen: null,
  closing: null,
  evidence: null,
  review: null,
  conversationId: null,
  parentRunId: null,
  requesterChain: [{ kind: "person", id: ANA }],
  routineId: null,
  createdAt: ago(5),
  finishedAt: null,
  ...over,
});
const approval = (runId: string, minutes: number): ApprovalRecord => ({
  id: `ap-${runId}`,
  runId,
  callId: "c1",
  tool: "send_email",
  arguments: { to: "x@y.z" },
  status: "pending",
  requestedAt: ago(minutes),
  decidedBy: null,
  decidedAt: null,
  review: null,
  conduct: null,
});

const agents = [agent("chefe", "Chefe", "chefe"), agent("fin", "Caixa", "financas"), agent("rh", "Pessoas", "rh")];
const runs = [
  run({ id: "p1", agentId: "chefe", status: "running", createdAt: ago(3) }),
  // Chefe delegou ao Caixa: uma na fila, uma entregue de volta.
  run({
    id: "d1",
    agentId: "fin",
    status: "queued",
    parentRunId: "p1",
    requesterChain: [
      { kind: "person", id: ANA },
      { kind: "agent", id: "chefe" },
    ],
    createdAt: ago(2),
  }),
  run({
    id: "d2",
    agentId: "fin",
    status: "completed",
    closing: "delivered",
    parentRunId: "p1",
    requesterChain: [
      { kind: "person", id: ANA },
      { kind: "agent", id: "chefe" },
    ],
    createdAt: ago(4),
    finishedAt: ago(1),
  }),
  // Pessoas pediu aprovação há 12 minutos: gargalo.
  run({ id: "e1", agentId: "rh", status: "awaiting_approval", createdAt: ago(13) }),
  // Antiga, fora da janela: não vira linha.
  run({ id: "old", agentId: "rh", status: "completed", closing: "blocked", createdAt: ago(300), finishedAt: ago(290) }),
];

describe("projeção do time ao vivo (spec 125)", () => {
  const live = projectLiveTeam({
    agents,
    runs,
    approvals: [approval("e1", 12)],
    people: [{ userId: ANA, name: "Ana Alfa" }],
    now: NOW,
    windowMinutes: 15,
    redact: false,
  });

  it("cada agente com o estado da execução que manda e a tarefa em andamento", () => {
    const byId = Object.fromEntries(live.agents.map((a) => [a.agentId, a]));
    expect(byId.chefe).toMatchObject({ status: "running", task: "tarefa p1", area: "chefe", active: 1 });
    expect(byId.fin).toMatchObject({ status: "queued", active: 1 });
    expect(byId.rh).toMatchObject({ status: "awaiting_approval", task: "tarefa e1", waiting: 1 });
  });

  it("linhas só de eventos reais: pedido, delegação com fila, entrega de volta e aprovação esperando a pessoa", () => {
    const edge = (kind: string, from: string, to: string) =>
      live.edges.find((e) => e.kind === kind && e.from.id === from && e.to.id === to);
    expect(edge("request", ANA, "chefe")).toMatchObject({ count: 1, queue: 0 });
    expect(edge("delegation", "chefe", "fin")).toMatchObject({ count: 2, queue: 1, bottleneck: false });
    expect(edge("delivery", "fin", "chefe")).toMatchObject({ count: 1, lastAt: ago(1) });
    expect(edge("approval", "rh", ANA)).toMatchObject({ queue: 1, oldestWaitingAt: ago(12), bottleneck: true });
    expect(live.edges.some((e) => e.to.id === "rh" && e.kind === "request" && e.count > 0 && e.lastAt < ago(15))).toBe(
      false,
    );
    expect(live.people).toEqual([{ userId: ANA, name: "Ana Alfa" }]);
    expect(live.indicators).toEqual({ tasksLastHour: 1, active: 2, waitingApprovals: 1, blocked: 0 });
  });

  it("modo TV: só números e estados, nunca o conteúdo", () => {
    const tv = projectLiveTeam({
      agents,
      runs,
      approvals: [approval("e1", 12)],
      people: [{ userId: ANA, name: "Ana Alfa" }],
      now: NOW,
      windowMinutes: 15,
      redact: true,
    });
    expect(tv.redacted).toBe(true);
    expect(tv.agents.every((a) => a.task === null)).toBe(true);
    expect(tv.people).toEqual([{ userId: ANA, name: "AA" }]);
    expect(tv.edges).toHaveLength(live.edges.length);
  });

  it("sem nada acontecendo nada se mexe: sem linhas", () => {
    const quiet = projectLiveTeam({
      agents,
      runs: [runs[4] as RunRecord],
      approvals: [],
      people: [],
      now: NOW,
      windowMinutes: 15,
      redact: false,
    });
    expect(quiet.edges).toEqual([]);
    expect(quiet.agents.find((a) => a.agentId === "rh")).toMatchObject({
      status: "completed",
      closing: "blocked",
      task: null,
    });
    expect(quiet.indicators.blocked).toBe(1);
  });
});

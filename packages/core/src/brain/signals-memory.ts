import type { RunStatus } from "../harness/types.ts";
import type { EntityKind, MapEntity, MapFact } from "../map/types.ts";
import type { SkillRecord } from "../skills/types.ts";
import type { TenantContext } from "../tenancy/types.ts";
import type { createMemoryBrain } from "./memory.ts";
import type { FlagResult, KnowledgeSignal, NewSignal, SignalChange, SignalRuns, SignalTx } from "./signals.ts";
import { fold, nameKey } from "./text.ts";

interface Scope {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: string;
}
type Stored = Omit<KnowledgeSignal, "curation"> & Scope & { readonly curationRunId: string | null };
interface Actor {
  readonly kind: "person" | "agent";
  readonly id: string;
  readonly runId: string | null;
}

/** Os sinais na memória, com as mesmas regras das funções da migração 0036. */
export function createMemorySignals(deps: {
  now: () => Date;
  nextId: () => string;
  entities: (MapEntity & Scope)[];
  facts: (MapFact & Scope)[];
  skills: (SkillRecord & Scope & { deleted: boolean })[];
  proofs: ReturnType<typeof createMemoryBrain>["proofs"];
  upsertEntity: (scope: Scope, kind: EntityKind, name: string) => MapEntity;
  runStatus: (runId: string) => RunStatus;
  holder: (runId: string, token: number) => Scope & { readonly agentId: string };
  audit: (
    scope: Scope,
    actor: { kind: "person" | "agent"; id: string },
    action: string,
    signalId: string,
    data: Record<string, unknown>,
  ) => void;
}) {
  const { now, nextId, entities, facts, skills, proofs } = deps;
  const signals: Stored[] = [];
  const at = (a: Scope) => (b: Scope) =>
    a.organizationId === b.organizationId && a.workspaceId === b.workspaceId && a.environment === b.environment;
  const placeOf = (s: Scope): Scope => ({
    organizationId: s.organizationId,
    workspaceId: s.workspaceId,
    environment: s.environment,
  });
  const set = <T extends { id: string }>(list: T[], id: string, change: Partial<T>) => {
    const i = list.findIndex((x) => x.id === id);
    const found = list[i];
    if (found !== undefined) list[i] = { ...found, ...change };
  };
  const toSignal = ({
    organizationId: _o,
    workspaceId: _w,
    environment: _e,
    curationRunId,
    ...s
  }: Stored): KnowledgeSignal => ({
    ...s,
    curation: curationRunId === null ? null : { runId: curationRunId, status: deps.runStatus(curationRunId) },
  });

  const flag = (scope: Scope, actor: Actor, signal: NewSignal): FlagResult => {
    const here = at(scope);
    const wanted = signal.subject.toLowerCase();
    const byIdFirst = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === wanted) ?? list[0];
    const entity = byIdFirst(
      entities.filter((e) => here(e) && (e.id === wanted || nameKey(e.name) === nameKey(signal.subject))),
    );
    const skill =
      entity !== undefined
        ? undefined
        : byIdFirst(
            skills.filter((s) => here(s) && !s.deleted && (s.id === wanted || fold(s.name) === fold(signal.subject))),
          );
    const target = { entityId: entity?.id ?? null, skillId: skill?.id ?? null };
    const subject = entity?.name ?? skill?.name ?? signal.subject;
    const same = signals.find(
      (s) =>
        here(s) &&
        (s.status === "open" || s.status === "proposed") &&
        s.entityId === target.entityId &&
        s.skillId === target.skillId &&
        fold(s.subject) === fold(subject) &&
        fold(s.detail) === fold(signal.detail),
    );
    const id = same?.id ?? nextId();
    let times = 1;
    if (same !== undefined) {
      times = same.times + (actor.runId !== null && same.runId === actor.runId ? 0 : 1);
      set(signals, id, {
        times,
        evidence: same.evidence ?? signal.evidence,
        suggestion: same.suggestion ?? signal.suggestion,
        updatedAt: now(),
      });
    } else
      signals.push({
        id,
        ...signal,
        subject,
        ...target,
        originKind: actor.kind,
        originId: actor.id,
        runId: actor.runId,
        times,
        status: "open",
        reason: null,
        hold: null,
        change: null,
        curationRunId: null,
        attempts: 0,
        decidedBy: null,
        createdAt: now(),
        updatedAt: now(),
        ...placeOf(scope),
      });
    deps.audit(scope, actor, "knowledge.flagged", id, { problem: signal.problem, runId: actor.runId });
    return { id, subject, known: target.entityId !== null || target.skillId !== null, times };
  };

  /** Como `wwa_signal_apply`: primeiro o que pode recusar, depois as escritas. */
  const apply = (s: Stored, entityId: string | null, change: SignalChange, actor: Actor): SignalChange | null => {
    if (s.skillId !== null) {
      const skill = skills.find((x) => x.id === s.skillId && !x.deleted);
      if (skill === undefined) return null;
      if (change.before !== null && skill.instructions.split(change.before).length !== 2) return null;
      const body =
        change.before === null
          ? `${skill.instructions}\n\n${change.after}`
          : skill.instructions.split(change.before).join(change.after ?? "");
      if (body.length < 1 || body.length > 50_000) return null;
      set(skills, skill.id, { instructions: body, contextTokens: Math.ceil(body.length / 4) });
      return change;
    }
    if (entityId === null) return null;
    if (change.factId !== null) {
      const old = facts.find(
        (f) => f.id === change.factId && f.entityId === entityId && f.status === "accepted" && f.text === change.before,
      );
      if (old === undefined || (actor.kind === "agent" && old.sourceKind !== "document")) return null;
    }
    const after = change.after;
    const source = change.quote === null || change.sourceId === null ? null : proofs.source(change.sourceId);
    const twins =
      after === null
        ? []
        : facts.filter((f) => f.entityId === entityId && f.id !== change.factId && fold(f.text) === fold(after));
    const twin = twins.find((f) => f.status === "accepted") ?? twins[0];
    if (after !== null) {
      if (source === null && actor.kind === "agent") return null;
      if (twin?.status === "accepted" || (twin?.status === "rejected" && actor.kind === "agent")) return null;
    }
    if (change.factId !== null) set(facts, change.factId, { status: "rejected" });
    if (after === null) return change;
    const id = twin?.id ?? nextId();
    const origin = {
      status: "accepted" as const,
      sourceKind: source === null ? ("person" as const) : ("document" as const),
      sourceId: source?.id ?? actor.id,
      runId: actor.runId,
      text: after,
    };
    if (twin === undefined) facts.push({ id, entityId, ...origin, createdAt: now(), ...placeOf(s) });
    else set(facts, id, origin);
    if (source !== null) proofs.add(id, source.id, change.part ?? 1, change.quote ?? "");
    return { ...change, newFactId: id };
  };

  const curated = (runId: string) => signals.find((s) => s.curationRunId === runId && s.status === "open");
  const runs: SignalRuns = {
    async flagKnowledge(runId, token, signal) {
      const scope = deps.holder(runId, token);
      return flag(scope, { kind: "agent", id: scope.agentId, runId }, signal);
    },
    async signalPart(runId, token) {
      const scope = deps.holder(runId, token);
      const s = curated(runId);
      if (s === undefined) return null;
      const entity = entities.find((e) => e.id === s.entityId);
      const skill = skills.find((x) => x.id === s.skillId && !x.deleted);
      const mine = facts.filter((f) => f.entityId === entity?.id);
      return {
        problem: s.problem,
        subject: s.subject,
        detail: s.detail,
        evidence: s.evidence,
        suggestion: s.suggestion,
        page:
          entity === undefined
            ? null
            : {
                id: entity.id,
                kind: entity.kind,
                name: entity.name,
                facts: mine
                  .filter((f) => f.status === "accepted")
                  .slice(0, 200)
                  .map((f) => {
                    const from = proofs.of(f.id).flatMap((r) => proofs.source(r.sourceId) ?? []);
                    const newest = Math.max(...from.map((x) => x.createdAt.getTime()));
                    return {
                      id: f.id,
                      text: f.text,
                      sourceKind: f.sourceKind,
                      sources: [...new Set(from.map((x) => x.name))].sort(),
                      newest: from.length === 0 ? null : new Date(newest).toISOString(),
                    };
                  }),
                refused: mine.filter((f) => f.status === "rejected").map((f) => f.text),
              },
        skill: skill === undefined ? null : { id: skill.id, name: skill.name, instructions: skill.instructions },
        sources: proofs.sources(scope).map((x) => ({ id: x.id, createdAt: x.createdAt.toISOString() })),
      };
    },
    async signalClose(runId, token, outcome) {
      const scope = deps.holder(runId, token);
      const s = curated(runId);
      if (s === undefined) return { status: "gone" };
      let { change } = outcome;
      let entityId = s.entityId;
      if (outcome.status === "applied") {
        if (s.skillId !== null || change === null) return { status: "stale" };
        const page = change.page;
        const existing = entities.length;
        if (entityId === null && page !== null) entityId = deps.upsertEntity(placeOf(scope), page.kind, page.name).id;
        const kind = entities.find((e) => e.id === entityId)?.kind;
        change = kind === "politica" ? null : apply(s, entityId, change, { kind: "agent", id: scope.agentId, runId });
        if (change === null) {
          entities.length = existing;
          return { status: "stale" };
        }
      }
      set(signals, s.id, {
        status: outcome.status,
        reason: outcome.reason,
        hold: outcome.hold,
        change,
        entityId,
        updatedAt: now(),
      });
      deps.audit(scope, { kind: "agent", id: scope.agentId }, "knowledge.curated", s.id, {
        runId,
        status: outcome.status,
      });
      return { status: "ok" };
    },
  };

  const assign = (id: string, runId: string) => {
    const s = signals.find((x) => x.id === id);
    if (s !== undefined) set(signals, id, { curationRunId: runId, attempts: s.attempts + 1, updatedAt: now() });
  };
  const tx = (ctx: TenantContext): SignalTx => {
    const here = at(ctx);
    const find = (id: string) => signals.find((s) => s.id === id && here(s));
    return {
      async listSignals() {
        return signals.filter(here).reverse().slice(0, 500).map(toSignal);
      },
      async getSignal(id) {
        const s = find(id);
        return s === undefined ? null : toSignal(s);
      },
      async flagSignal(signal) {
        return flag(ctx, { kind: "person", id: ctx.userId, runId: null }, signal);
      },
      async curateSignal(id, runId) {
        if (find(id) !== undefined) assign(id, runId);
      },
      async acceptSignal(id) {
        const s = find(id);
        if (s?.status !== "proposed" || s.change === null) return "stale";
        const page = s.change.page;
        const entityId =
          s.entityId ?? (page === null ? null : deps.upsertEntity(placeOf(ctx), page.kind, page.name).id);
        const change = apply(s, entityId, s.change, { kind: "person", id: ctx.userId, runId: s.curationRunId });
        if (change === null) return "stale";
        set(signals, id, { status: "applied", change, entityId, decidedBy: ctx.userId, updatedAt: now() });
        return "ok";
      },
      async dismissSignal(id) {
        const s = find(id);
        if (s?.status !== "proposed" && s?.status !== "open") return "stale";
        set(signals, id, { status: "dismissed", decidedBy: ctx.userId, updatedAt: now() });
        return "ok";
      },
      async undoSignal(id) {
        const s = find(id);
        if (s?.status !== "applied" || s.change === null) return "stale";
        const { before, after, factId, newFactId } = s.change;
        if (s.skillId !== null) {
          const skill = skills.find((x) => x.id === s.skillId && !x.deleted);
          const piece = before === null ? `\n\n${after}` : after;
          if (skill === undefined || piece === null || skill.instructions.split(piece).length !== 2) return "stale";
          const body = skill.instructions.split(piece).join(before ?? "");
          set(skills, skill.id, { instructions: body, contextTokens: Math.ceil(body.length / 4) });
        } else {
          if (facts.find((f) => f.id === newFactId)?.status === "accepted")
            set(facts, newFactId ?? "", { status: "rejected" });
          const old = facts.find((f) => f.id === factId);
          if (old?.status === "rejected")
            set(facts, old.id, {
              status: old.sourceKind !== "document" || proofs.of(old.id).length > 0 ? "accepted" : "withdrawn",
            });
        }
        set(signals, id, { status: "undone", decidedBy: ctx.userId, updatedAt: now() });
        return "ok";
      },
    };
  };

  /** Os que a passada noturna pega: abertos, sem execução viva e com até 3 tentativas. */
  const due = (scope: Scope) =>
    signals
      .filter(
        (s) =>
          at(scope)(s) &&
          s.status === "open" &&
          s.attempts < 3 &&
          (s.curationRunId === null ||
            !["queued", "running", "awaiting_approval"].includes(deps.runStatus(s.curationRunId))),
      )
      .slice(0, 50);
  return { runs, tx, due, assign };
}

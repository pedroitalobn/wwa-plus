import type { RunStatus } from "../harness/types.ts";
import type { EntityKind, MapEntity, MapFact, MapLink } from "../map/types.ts";
import type { TenantContext } from "../tenancy/types.ts";
import { fold, partText } from "./text.ts";
import type { BrainCandidates, BrainReceipt, BrainRouter, BrainRuns, BrainSource, BrainTx, Passage } from "./types.ts";

interface Scope {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: string;
}
type StoredReceipt = Omit<BrainReceipt, "source">;

/** O Cérebro na memória, com as mesmas regras das funções da migração 0035. Páginas, fatos e ligações são os do Mapa Vivo. */
export function createMemoryBrain(deps: {
  now: () => Date;
  nextId: () => string;
  entities: (MapEntity & Scope)[];
  facts: (MapFact & Scope)[];
  links: (MapLink & Scope)[];
  upsertEntity: (scope: Scope, kind: EntityKind, name: string) => MapEntity;
  runStatus: (runId: string) => RunStatus;
  agentExists: (agentId: string) => boolean;
  /** Confere o aluguel (lança `LeaseLost`) e devolve onde a execução roda. */
  holder: (runId: string, token: number) => Scope & { readonly agentId: string };
  audit: (scope: Scope, agentId: string, sourceId: string, data: Record<string, unknown>) => void;
}) {
  const { now, nextId, entities, facts, links } = deps;
  const sources: (Omit<BrainSource, "readings"> & Scope & { sha256: string; deleted: boolean })[] = [];
  const passages: (Passage & Scope & { sourceId: string })[] = [];
  const readings: { sourceId: string; part: number; runId: string }[] = [];
  const receipts: StoredReceipt[] = [];
  const curators = new Map<string, string>();
  const at = (a: Scope) => (b: Scope) =>
    a.organizationId === b.organizationId && a.workspaceId === b.workspaceId && a.environment === b.environment;
  const source = (id: string) => sources.find((s) => s.id === id && !s.deleted);
  const patch = <T extends { id: string }>(list: T[], id: string, change: Partial<T>) => {
    const i = list.findIndex((x) => x.id === id);
    const found = list[i];
    if (found !== undefined) list[i] = { ...found, ...change };
  };
  const toSource = (s: (typeof sources)[number]): BrainSource => {
    const latest = new Map(readings.filter((r) => r.sourceId === s.id).map((r) => [r.part, r]));
    return {
      id: s.id,
      kind: s.kind,
      name: s.name,
      url: s.url,
      characters: s.characters,
      parts: s.parts,
      createdBy: s.createdBy,
      createdAt: s.createdAt,
      readings: [...latest.values()]
        .sort((a, b) => a.part - b.part)
        .map((r) => ({ part: r.part, runId: r.runId, status: deps.runStatus(r.runId) })),
    };
  };
  const candidates = (scope: Scope, terms: readonly string[]): BrainCandidates => {
    const here = at(scope);
    const score = (text: string) => {
      const words = fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
      return terms.filter((t) => words.some((w) => w.startsWith(t))).length;
    };
    const mine = entities.filter(here);
    const factsOf = (id: string) => facts.filter((f) => f.entityId === id && f.status === "accepted");
    return {
      totals: {
        pages: mine.length,
        passages: passages.filter(here).length,
        sources: sources.filter((s) => here(s) && !s.deleted).length,
        characters: sources.filter((s) => here(s) && !s.deleted).reduce((n, s) => n + s.characters, 0),
      },
      pages: mine
        .map((e) => ({ e, n: 3 * score(e.name) + factsOf(e.id).reduce((n, f) => n + score(f.text), 0) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 40)
        .map(({ e }) => ({
          id: e.id,
          kind: e.kind,
          name: e.name,
          facts: factsOf(e.id)
            .slice(0, 200)
            .map((f) => ({
              text: f.text,
              sources: receipts
                .filter((r) => r.factId === f.id)
                .map((r) => ({ id: r.sourceId, name: source(r.sourceId)?.name ?? "", part: r.part })),
            })),
          links: links
            .filter((l) => (l.fromId === e.id || l.toId === e.id) && l.status === "accepted")
            .flatMap((l) => {
              const outgoing = l.fromId === e.id;
              const o = entities.find((x) => x.id === (outgoing ? l.toId : l.fromId));
              return o === undefined ? [] : [{ relation: l.relation, outgoing, id: o.id, kind: o.kind, name: o.name }];
            }),
        })),
      found: passages
        .filter(here)
        .map((p) => ({ p, n: score(`${p.heading ?? ""} ${p.content}`) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 40)
        .map(({ p }) => ({
          sourceId: p.sourceId,
          source: source(p.sourceId)?.name ?? "",
          part: p.part,
          position: p.position,
          heading: p.heading,
          content: p.content,
        })),
    };
  };
  const reading = (runId: string) => {
    const r = readings.find((x) => x.runId === runId);
    const s = r === undefined ? undefined : source(r.sourceId);
    return r === undefined || s === undefined ? null : { part: r.part, source: s };
  };

  const runs: BrainRuns = {
    async brainPart(runId, token) {
      const scope = deps.holder(runId, token);
      const r = reading(runId);
      if (r === null) return null;
      const content = partText(passages.filter((p) => p.sourceId === r.source.id && p.part === r.part));
      const text = fold(content);
      return {
        source: r.source.name,
        part: r.part,
        parts: r.source.parts,
        content,
        known: entities
          .filter((e) => at(scope)(e) && text.includes(fold(e.name)))
          .slice(0, 100)
          .map((e) => ({ kind: e.kind, name: e.name })),
      };
    },
    async brainWrite(runId, token, entries) {
      const scope = deps.holder(runId, token);
      const r = reading(runId);
      if (r === null) return { status: "gone" };
      const place = {
        organizationId: scope.organizationId,
        workspaceId: scope.workspaceId,
        environment: scope.environment,
      };
      const origin = { status: "accepted" as const, sourceKind: "document" as const, sourceId: r.source.id, runId };
      const receipt = (target: { factId: string | null; linkId: string | null }, quote: string) => {
        const same = (x: StoredReceipt) =>
          x.factId === target.factId && x.linkId === target.linkId && x.sourceId === r.source.id && x.part === r.part;
        if (!receipts.some(same)) receipts.push({ ...target, sourceId: r.source.id, part: r.part, quote });
      };
      const pages = new Set<string>();
      let newFacts = 0;
      let newLinks = 0;
      /** A linha que já diz isso: a recusada ganha, porque ela trava a volta. */
      const existing = <T extends MapFact | MapLink>(list: readonly T[]) =>
        list.find((x) => x.status === "rejected") ?? list[0];
      for (const entry of entries) {
        const entity = deps.upsertEntity(place, entry.kind, entry.name);
        pages.add(entity.id);
        for (const f of entry.facts) {
          const old = existing(facts.filter((x) => x.entityId === entity.id && fold(x.text) === fold(f.text)));
          if (old?.status === "rejected") continue;
          const id = old?.id ?? nextId();
          if (old === undefined)
            facts.push({ id, entityId: entity.id, text: f.text, ...origin, createdAt: now(), ...place });
          else if (old.status !== "accepted") patch(facts, id, origin);
          if (old?.status !== "accepted") newFacts += 1;
          receipt({ factId: id, linkId: null }, f.quote);
        }
        for (const l of entry.links) {
          const target = deps.upsertEntity(place, l.kind, l.name);
          if (target.id === entity.id) continue;
          pages.add(target.id);
          const old = existing(
            links.filter(
              (x) => x.fromId === entity.id && x.toId === target.id && fold(x.relation) === fold(l.relation),
            ),
          );
          if (old?.status === "rejected") continue;
          const id = old?.id ?? nextId();
          if (old === undefined)
            links.push({
              id,
              fromId: entity.id,
              toId: target.id,
              relation: l.relation,
              ...origin,
              createdAt: now(),
              ...place,
            });
          else if (old.status !== "accepted") patch(links, id, origin);
          if (old?.status !== "accepted") newLinks += 1;
          receipt({ factId: null, linkId: id }, l.quote);
        }
      }
      deps.audit(place, scope.agentId, r.source.id, { runId, part: r.part, facts: newFacts, links: newLinks });
      return { status: "ok", pages: pages.size, facts: newFacts, links: newLinks };
    },
    async brainSearch(runId, token, terms) {
      return candidates(deps.holder(runId, token), terms);
    },
    async brainRouter(runId, token) {
      const here = at(deps.holder(runId, token));
      const groups = new Map<EntityKind, { name: string; facts: number }[]>();
      for (const e of entities.filter(here)) {
        const n = facts.filter((f) => f.entityId === e.id && f.status === "accepted").length;
        if (n > 0) groups.set(e.kind, [...(groups.get(e.kind) ?? []), { name: e.name, facts: n }]);
      }
      const kinds: BrainRouter["kinds"][number][] = [...groups].map(([kind, list]) => ({
        kind,
        pages: list.length,
        names: list
          .sort((a, b) => b.facts - a.facts || a.name.localeCompare(b.name))
          .slice(0, 8)
          .map((x) => x.name),
      }));
      return {
        sources: sources.filter((s) => here(s) && !s.deleted).length,
        kinds: kinds.sort((a, b) => b.pages - a.pages || a.kind.localeCompare(b.kind)),
      };
    },
  };

  const tx = (ctx: TenantContext): BrainTx => {
    const place = { organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, environment: ctx.environment };
    const here = at(place);
    const key = `${ctx.workspaceId}|${ctx.environment}`;
    return {
      async listBrainSources() {
        return sources
          .filter((s) => here(s) && !s.deleted)
          .reverse()
          .map(toSource);
      },
      async insertBrainSource(input) {
        if (sources.some((s) => here(s) && !s.deleted && s.sha256 === input.sha256)) return "duplicate";
        const { passages: list, ...rest } = input;
        const saved = { id: nextId(), ...rest, createdBy: ctx.userId, createdAt: now(), deleted: false, ...place };
        sources.push(saved);
        for (const p of list) passages.push({ ...p, sourceId: saved.id, ...place });
        return toSource(saved);
      },
      async insertBrainReading(sourceId, part, runId) {
        readings.push({ sourceId, part, runId });
      },
      async removeBrainSource(id) {
        const s = source(id);
        if (s === undefined || !here(s)) return null;
        const lost = receipts.filter((r) => r.sourceId === id);
        for (let i = passages.length - 1; i >= 0; i -= 1) if (passages[i]?.sourceId === id) passages.splice(i, 1);
        for (let i = receipts.length - 1; i >= 0; i -= 1) if (receipts[i]?.sourceId === id) receipts.splice(i, 1);
        patch(sources, id, { deleted: true });
        const withdraw = <T extends MapFact | MapLink>(list: T[], pick: (r: StoredReceipt) => string | null) => {
          const alone = [...new Set(lost.map(pick))].filter(
            (x) =>
              x !== null &&
              !receipts.some((r) => pick(r) === x) &&
              list.some((i) => i.id === x && i.sourceKind === "document" && i.status === "accepted"),
          ) as string[];
          for (const x of alone) patch(list as (MapFact | MapLink)[], x, { status: "withdrawn" });
          return alone.length;
        };
        return { facts: withdraw(facts, (r) => r.factId), links: withdraw(links, (r) => r.linkId) };
      },
      async listBrainReceipts(entityId) {
        const mine = new Set(
          [
            ...facts.filter((f) => here(f) && f.entityId === entityId),
            ...links.filter((l) => here(l) && (l.fromId === entityId || l.toId === entityId)),
          ].map((x) => x.id),
        );
        return receipts
          .filter((r) => mine.has(r.factId ?? r.linkId ?? ""))
          .map((r) => ({ ...r, source: source(r.sourceId)?.name ?? "" }));
      },
      async brainCandidates(terms) {
        return candidates(place, terms);
      },
      async getBrainCurator() {
        const id = curators.get(key);
        return id !== undefined && deps.agentExists(id) ? id : null;
      },
      async setBrainCurator(agentId) {
        curators.set(key, agentId);
      },
    };
  };
  /** O que os sinais (spec 117) precisam das fontes. */
  const proofs = {
    source: (id: string) => source(id) ?? null,
    sources: (scope: Scope) => sources.filter((s) => at(scope)(s) && !s.deleted),
    of: (factId: string) => receipts.filter((r) => r.factId === factId),
    add: (factId: string, sourceId: string, part: number, quote: string) => {
      if (!receipts.some((r) => r.factId === factId && r.sourceId === sourceId && r.part === part))
        receipts.push({ factId, linkId: null, sourceId, part, quote });
    },
  };
  return { runs, tx, proofs };
}

import { Effect } from "effect";
import { sha256Hex } from "../apikeys/programs.ts";
import { createAgent } from "../harness/programs.ts";
import { isVisible } from "../map/programs.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict, ScrapeFailed } from "../web/errors.ts";
import { scrapePage } from "../web/programs.ts";
import type { SecretBox, WebScraper } from "../web/types.ts";
import { UnreadableSource } from "./errors.ts";
import { brainHealth } from "./health.ts";
import { recall, searchTerms } from "./recall.ts";
import type { KnowledgeSignal } from "./signals.ts";
import { cleanText, SOURCE_CHARACTERS, splitSource } from "./text.ts";
import { CURATOR_INSTRUCTIONS, CURATOR_NAME } from "./tools.ts";
import { type BrainSource, type DocumentReader, type SourceKind, UnreadableDocument } from "./types.ts";

/**
 * Cérebro da empresa (specs 097 e 101). Ler, perguntar e enviar exigem `agents.run`; retirar e reler, `agents.manage` (a rota confere).
 * As páginas são as entidades do Mapa Vivo; a leitura de cada parte é uma execução comum do Curador.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fontes, páginas e saúde. */
export const getBrain = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const [sources, entities, allFacts, allLinks, curatorId, agents] = await Promise.all([
      tx.listBrainSources(),
      tx.listMapEntities(),
      tx.listMapFacts(),
      tx.listMapLinks(),
      tx.getBrainCurator(),
      tx.listAgents(),
    ]);
    const facts = allFacts.filter((f) => f.status === "accepted");
    const links = allLinks.filter((l) => l.status === "accepted");
    const counts = new Map(entities.map((e) => [e.id, { facts: 0, links: 0, updatedAt: e.createdAt }]));
    const touch = (id: string, field: "facts" | "links", at: Date) => {
      const c = counts.get(id);
      if (c === undefined) return;
      c[field] += 1;
      if (at > c.updatedAt) c.updatedAt = at;
    };
    for (const f of facts) touch(f.entityId, "facts", f.createdAt);
    for (const l of links) for (const id of [l.fromId, l.toId]) touch(id, "links", l.createdAt);
    const curator = agents.find((a) => a.id === curatorId);
    return {
      sources,
      pages: entities.map((e) => ({
        id: e.id,
        kind: e.kind,
        name: e.name,
        ...(counts.get(e.id) ?? { facts: 0, links: 0, updatedAt: e.createdAt }),
      })),
      health: brainHealth({ entities, facts, links, sources }),
      curator: curator === undefined ? null : { id: curator.id, name: curator.name, model: curator.model },
    };
  });

/** Os sinais que a página mostra: o que espera e o que mudou. */
const ON_PAGE: ReadonlySet<KnowledgeSignal["status"]> = new Set(["open", "proposed", "applied"]);

/** Uma página: o que se sabe, com quem se liga e o recibo de cada afirmação. */
export const getBrainPage = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const page = yield* inTenant(store, ctx, async (tx) => {
      const [entities, facts, links, receipts, agents, signals] = await Promise.all([
        tx.listMapEntities(),
        tx.listMapFacts(),
        tx.listMapLinks(),
        tx.listBrainReceipts(id),
        tx.listAgents(),
        tx.listSignals(),
      ]);
      const entity = entities.find((e) => e.id === id);
      if (entity === undefined) return null;
      const byId = new Map(entities.map((e) => [e.id, e]));
      const proofs = (match: (r: (typeof receipts)[number]) => boolean) =>
        receipts.filter(match).map(({ sourceId, source, part, quote }) => ({ sourceId, source, part, quote }));
      return {
        id: entity.id,
        kind: entity.kind,
        name: entity.name,
        facts: facts
          .filter((f) => f.entityId === id)
          .filter(isVisible)
          .map((f) => ({ ...f, receipts: proofs((r) => r.factId === f.id) })),
        links: links
          .filter((l) => l.fromId === id || l.toId === id)
          .filter(isVisible)
          .flatMap((l) => {
            const outgoing = l.fromId === id;
            const other = byId.get(outgoing ? l.toId : l.fromId);
            return other === undefined
              ? []
              : [
                  {
                    ...l,
                    outgoing,
                    other: { id: other.id, kind: other.kind, name: other.name },
                    receipts: proofs((r) => r.linkId === l.id),
                  },
                ];
          }),
        agents: agents.map((a) => ({ id: a.id, name: a.name })),
        signals: signals.filter((s) => s.entityId === id && ON_PAGE.has(s.status)),
      };
    });
    if (page === null) return yield* Effect.fail(new NotFound());
    return page;
  });

/** Pergunta sem modelo: páginas, fatos e trechos que respondem. */
export const askBrain = (store: TenancyStore, ctx: TenantContext, question: string) =>
  Effect.gen(function* () {
    const text = question.trim();
    const terms = searchTerms(text);
    if (text.length > 500 || terms.length === 0) return yield* Effect.fail(new InvalidInput({ field: "question" }));
    return recall(text, yield* inTenant(store, ctx, (tx) => tx.brainCandidates(terms.map((t) => t.key))));
  });

/** O texto que a pessoa vê na tarefa do Curador; as regras de leitura entram pelo runner. */
const readingTask = (source: string, part: number, parts: number) =>
  parts === 1
    ? `Leia a fonte "${source}" para o Cérebro.`
    : `Leia a fonte "${source}" para o Cérebro (parte ${part} de ${parts}).`;

async function startReadings(tx: TenantTx, curatorId: string, source: BrainSource, parts: readonly number[]) {
  const curator = (await tx.listAgents()).find((a) => a.id === curatorId);
  const budgetMicros = curator?.runBudgetMicros ?? (await tx.getAgentDefaults()).runBudgetMicros;
  for (const part of parts) {
    const run = await tx.insertRun({
      agentId: curatorId,
      input: readingTask(source.name, part, source.parts),
      budgetMicros,
      doneWhen: null,
      purpose: "brain_reading",
    });
    if (run === null) throw new Error("curador sem agente");
    await tx.insertBrainReading(source.id, part, run.id);
  }
}

/** O Curador do workspace; nasce na primeira vez que faz falta. */
export const curatorOf = (store: TenancyStore, ctx: TenantContext) =>
  Effect.gen(function* () {
    const current = yield* inTenant(store, ctx, (tx) => tx.getBrainCurator());
    if (current !== null) return current;
    // O primeiro documento ou sinal cria o Curador: um agente comum, que a pessoa pode ajustar como os outros.
    const agent = yield* createAgent(store, ctx, {
      name: CURATOR_NAME,
      instructions: CURATOR_INSTRUCTIONS,
      area: "inteligencia",
      work: "documents",
      autonomy: "undoable",
    });
    yield* inTenant(store, ctx, (tx) => tx.setBrainCurator(agent.id));
    return agent.id;
  });

export const addBrainSource = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { kind: SourceKind; name: string; url?: string | null; text: string },
) =>
  Effect.gen(function* () {
    const name = input.name.replace(/\s+/g, " ").trim().slice(0, 200);
    if (name === "") return yield* Effect.fail(new InvalidInput({ field: "name" }));
    const text = cleanText(input.text);
    if (text === "") return yield* Effect.fail(new UnreadableSource({ problem: "empty" }));
    if (text.length > SOURCE_CHARACTERS) return yield* Effect.fail(new UnreadableSource({ problem: "too_large" }));
    const passages = splitSource(text);
    const parts = passages.at(-1)?.part ?? 1;
    const sha256 = yield* Effect.promise(() => sha256Hex(text));
    const curatorId = yield* curatorOf(store, ctx);
    const source = yield* inTenant(store, ctx, async (tx) => {
      const saved = await tx.insertBrainSource({
        kind: input.kind,
        name,
        url: input.url ?? null,
        sha256,
        characters: text.length,
        parts,
        passages,
      });
      if (saved === "duplicate") return saved;
      await startReadings(
        tx,
        curatorId,
        saved,
        Array.from({ length: parts }, (_, i) => i + 1),
      );
      await tx.appendAudit({
        action: "brain.source_added",
        targetType: "brain_source",
        targetId: saved.id,
        data: { kind: input.kind, name, characters: text.length, parts },
      });
      return saved;
    });
    if (source === "duplicate") return yield* Effect.fail(new Conflict());
    return { id: source.id, parts };
  });

export const addBrainFile = (
  deps: { store: TenancyStore; reader: DocumentReader },
  ctx: TenantContext,
  file: { name: string; bytes: Uint8Array },
) =>
  Effect.gen(function* () {
    const text = yield* Effect.tryPromise({
      try: () => deps.reader.read(file),
      catch: (cause) =>
        cause instanceof UnreadableDocument
          ? new UnreadableSource({ problem: cause.problem })
          : new Unavailable({ cause }),
    });
    return yield* addBrainSource(deps.store, ctx, { kind: "file", name: file.name, text });
  });

/** Uma página da web como fonte: a raspagem segue as regras e os créditos de `scrapePage`. */
export const addBrainPage = (
  deps: { store: TenancyStore; scraper: WebScraper; box: SecretBox },
  ctx: TenantContext,
  url: string,
) =>
  Effect.gen(function* () {
    const page = yield* scrapePage(deps, ctx, { url, timeoutMs: 30_000 });
    if (page.status >= 400) return yield* Effect.fail(new ScrapeFailed({ code: "FETCH_FAILED" }));
    return yield* addBrainSource(deps.store, ctx, {
      kind: "web",
      name: page.title.trim() || new URL(page.finalUrl).hostname,
      url: page.finalUrl.slice(0, 2048),
      text: page.markdown,
    });
  });

const LIVE = new Set(["queued", "running", "awaiting_approval"]);

/** Lê de novo o que parou; se nada parou, a fonte inteira. */
export const rereadBrainSource = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const curatorId = yield* curatorOf(store, ctx);
    const parts = yield* inTenant(store, ctx, async (tx) => {
      const source = (await tx.listBrainSources()).find((s) => s.id === id);
      if (source === undefined) return null;
      const idle = source.readings.filter((r) => !LIVE.has(r.status));
      const stopped = idle.filter((r) => r.status !== "completed");
      const again = (stopped.length > 0 ? stopped : idle).map((r) => r.part);
      if (again.length === 0) return 0;
      await startReadings(tx, curatorId, source, again);
      await tx.appendAudit({
        action: "brain.source_reread",
        targetType: "brain_source",
        targetId: id,
        data: { parts: again.length },
      });
      return again.length;
    });
    if (parts === null) return yield* Effect.fail(new NotFound());
    return { id, parts };
  });

/** Retira a fonte: o texto, os recibos e o que só dependia dela. Leituras em curso são canceladas. */
export const removeBrainSource = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const removed = yield* inTenant(store, ctx, async (tx) => {
      const source = (await tx.listBrainSources()).find((s) => s.id === id);
      if (source === undefined) return null;
      const result = await tx.removeBrainSource(id);
      if (result === null) return null;
      for (const r of source.readings) if (LIVE.has(r.status)) await tx.requestCancel(r.runId);
      await tx.appendAudit({
        action: "brain.source_removed",
        targetType: "brain_source",
        targetId: id,
        data: { name: source.name, facts: result.facts, links: result.links },
      });
      return result;
    });
    if (removed === null) return yield* Effect.fail(new NotFound());
    return { id, ...removed };
  });

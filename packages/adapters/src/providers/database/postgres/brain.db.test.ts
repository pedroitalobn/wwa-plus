import {
  addBrainSource,
  addEntity,
  addLink,
  askBrain,
  createMemoryTenancyStore,
  createReceiptSigner,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  DEV_SEED,
  fold,
  getBrain,
  getBrainPage,
  getMap,
  LeaseLost,
  listAgents,
  listRuns,
  nameKey,
  removeBrainSource,
  rereadBrainSource,
  runOnce,
  startRun,
  type TenancyStore,
  type TenantContext,
} from "@wwa/core";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPostgresTenancy, type PostgresTenancy } from "./tenancy.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

/** Cérebro (spec 097) contra Postgres real. Precisa de WWA_TEST_DATABASE_URL. */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;
const ctx = (over: Partial<TenantContext> = {}): TenantContext => ({
  userId: DEV_IDS.ana,
  partnerId: DEV_IDS.partner,
  enterpriseId: DEV_IDS.grupoAlfa,
  organizationId: DEV_IDS.alfaVarejo,
  workspaceId: DEV_IDS.atendimento,
  environment: "live",
  ...over,
});
const run = <A, E>(e: Effect.Effect<A, E>) => Effect.runPromise(e);
const tagOf = async <A, E extends { _tag: string }>(e: Effect.Effect<A, E>) => {
  const r = await run(Effect.result(e));
  return r._tag === "Failure" ? r.failure._tag : "ok";
};
const A = `## Cliente: Loja Azul Ltda.
- Prazo de entrega: 5 dias úteis
- Paga por boleto
- é atendida por -> pessoa Bia Souza

## Política: Devoluções
- Prazo de devolução: 30 dias`;
const B = "Cliente: loja azul\n- Paga por boleto\n- Tem 3 filiais";

describe.skipIf(ADMIN_URL === undefined)("Cérebro no Postgres (spec 097)", () => {
  let db: TestDatabase;
  let tenancy: PostgresTenancy;
  let store: TenancyStore;
  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
    tenancy = createPostgresTenancy(db.appUrl, { max: 4 });
    store = tenancy.store;
  }, 120_000);
  afterAll(async () => {
    await tenancy?.close();
    await db?.drop();
  });
  const work = async (of: TenancyStore) => {
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const deps = {
      queue: of.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 30,
      receipts,
    };
    for (let i = 0; i < 30 && (await runOnce(deps)); i += 1);
  };

  /** O mesmo roteiro na memória e no banco: as duas respostas precisam ser iguais. */
  const story = async (of: TenancyStore, c: TenantContext) => {
    const a = await run(addBrainSource(of, c, { kind: "text", name: "A", text: A }));
    await run(addBrainSource(of, c, { kind: "text", name: "B", text: B }));
    const again = await tagOf(addBrainSource(of, c, { kind: "file", name: "C", text: `${A}\n` }));
    const raw = (await run(askBrain(of, c, "devolucoes"))).passages.map((p) => p.heading);
    await work(of);
    const brain = await run(getBrain(of, c));
    const loja = brain.pages.find((p) => p.kind === "cliente");
    const page = async () => {
      const p = await run(getBrainPage(of, c, loja?.id ?? ""));
      return {
        name: p.name,
        facts: p.facts.map((f) => [f.text, f.sourceKind, f.receipts.map((r) => [r.source, r.part, r.quote])]),
        links: p.links.map((l) => [l.relation, l.outgoing, l.other.name, l.receipts.length]),
      };
    };
    const before = await page();
    const asked = await run(askBrain(of, c, "Qual o prazo de entrega da loja azul em Marte?"));
    const removed = await run(removeBrainSource(of, c, a.id));
    return {
      parts: a.parts,
      again,
      raw,
      sources: brain.sources.map((s) => [s.name, s.parts, s.readings.map((r) => [r.part, r.status])]).sort(),
      pages: brain.pages.map((p) => [p.kind, p.name, p.facts, p.links]).sort(),
      health: brain.health.map((h) => h.kind).sort(),
      curator: brain.curator?.name,
      before,
      asked: {
        pages: asked.pages.map((p) => [p.name, p.facts.map((f) => [f.text, f.sources.map((s) => s.name)])]),
        missing: asked.missing,
        read: asked.read,
        total: asked.total,
      },
      removed: [removed.facts, removed.links],
      after: await page(),
    };
  };

  it("faz o mesmo que a memória: ler, recibos, busca e retirada", async () => {
    const expected = await story(createMemoryTenancyStore(DEV_SEED), ctx());
    expect(expected.after.facts).toEqual([
      ["Paga por boleto", "document", [["B", 1, "Paga por boleto"]]],
      ["Tem 3 filiais", "document", [["B", 1, "Tem 3 filiais"]]],
    ]);
    expect(await story(store, ctx())).toEqual(expected);
  });

  it("sem acento e chave de nome iguais no SQL e no TypeScript", async () => {
    for (const name of [
      "Loja Azul Ltda.",
      "AÇÃO & Cia S/A",
      "Ñandú",
      "株式会社",
      "SA",
      " Café  № 5 ",
      "O'Brien-Müller ME",
    ]) {
      const [row] = await db.query<{ f: string; k: string }>("select wwa_fold($1) as f, wwa_name_key($1) as k", [name]);
      expect(row).toEqual({ f: fold(name), k: nameKey(name) });
    }
  });

  it("um agente cita a página; o que a pessoa afirma volta e fica", async () => {
    const c = ctx({ environment: "test" });
    const source = await run(addBrainSource(store, c, { kind: "text", name: "A", text: A }));
    await work(store);
    const map = await run(getMap(store, c));
    const [loja, bia] = [map.entities.find((e) => e.kind === "cliente"), map.entities.find((e) => e.kind === "pessoa")];
    const agent = (await run(listAgents(store, c))).find((a) => a.name === "Curador");
    await run(startRun(store, c, { agentId: agent?.id ?? "", input: "Qual o prazo de entrega da Loja Azul?" }));
    await work(store);
    expect((await run(listRuns(store, c)))[0]?.output).toContain(`[Loja Azul Ltda.](/brain/${loja?.id})`);

    expect((await run(addEntity(store, c, { kind: "cliente", name: "LOJA AZUL", fact: null }))).id).toBe(loja?.id);
    await run(removeBrainSource(store, c, source.id));
    expect((await run(getMap(store, c))).links).toEqual([]);
    await run(addLink(store, c, { fromId: loja?.id ?? "", relation: "é atendida por", toId: bia?.id ?? "" }));
    expect((await run(getMap(store, c))).links).toMatchObject([{ status: "accepted", sourceKind: "person" }]);
  });

  it("texto e recibos somem de verdade, e a retirada fica na auditoria", async () => {
    const c = ctx({ workspaceId: DEV_IDS.ecommerce });
    const s = await run(addBrainSource(store, c, { kind: "text", name: "Sigiloso", text: A }));
    await work(store);
    await run(removeBrainSource(store, c, s.id));
    for (const table of ["brain_passages", "brain_receipts"])
      expect(await db.query(`select 1 from ${table} where source_id = $1`, [s.id])).toEqual([]);
    const log = await db.query<{ action: string }>("select action from audit_log where target_id = $1 order by at", [
      s.id,
    ]);
    expect(log.map((x) => x.action)).toEqual(["brain.source_added", "brain.written", "brain.source_removed"]);
  });

  it("outro workspace, outro ambiente e outra empresa não veem nada, nem pelo SQL", async () => {
    const c = ctx();
    const id = (await run(getBrain(store, c))).pages[0]?.id ?? "";
    const others = [
      ctx({ workspaceId: DEV_IDS.ecommerce, environment: "test" }),
      ctx({
        userId: DEV_IDS.bruno,
        enterpriseId: DEV_IDS.beta,
        organizationId: DEV_IDS.betaServicos,
        workspaceId: DEV_IDS.suporte,
      }),
    ];
    for (const other of others) {
      expect(await run(getBrain(store, other))).toMatchObject({ sources: [], pages: [] });
      expect(await tagOf(getBrainPage(store, other, id))).toBe("NotFound");
      // Mesmo pedindo os candidatos do workspace alheio, o RLS responde vazio.
      const stolen = await store.inTenant({ ...other, workspaceId: other.workspaceId }, (tx) =>
        tx.brainCandidates(["azul"]),
      );
      expect(stolen.pages).toEqual([]);
    }
    const source = (await run(getBrain(store, c))).sources[0]?.id ?? "";
    expect(await tagOf(removeBrainSource(store, others[1] as TenantContext, source))).toBe("NotFound");
    expect(await tagOf(rereadBrainSource(store, others[1] as TenantContext, source))).toBe("NotFound");
  });

  it("aluguel perdido não lê nem grava; fonte retirada no meio responde que saiu", async () => {
    const c = ctx({ workspaceId: DEV_IDS.ecommerce, environment: "test" });
    const s = await run(addBrainSource(store, c, { kind: "text", name: "A", text: A }));
    const claim = await store.runs.claim("w", 30);
    expect(claim).toMatchObject({ purpose: "brain_reading" });
    const { runId, token } = claim ?? { runId: "", token: 0 };
    expect(await store.runs.brainPart(runId, token)).toMatchObject({ source: "A", part: 1, known: [] });
    for (const call of [
      () => store.runs.brainPart(runId, token + 1),
      () => store.runs.brainWrite(runId, token + 1, []),
      () => store.runs.brainSearch(runId, token + 1, ["azul"]),
      () => store.runs.brainRouter(runId, token + 1),
    ])
      await expect(call()).rejects.toBeInstanceOf(LeaseLost);
    await db.query("update brain_sources set deleted_at = now() where id = $1", [s.id]);
    expect(await store.runs.brainPart(runId, token)).toBeNull();
    const entry = { kind: "cliente" as const, name: "X", facts: [{ text: "x", quote: "x" }], links: [] };
    expect(await store.runs.brainWrite(runId, token, [entry])).toEqual({ status: "gone" });
    await store.runs.finish(runId, token, { status: "canceled", output: null, error: null });
  });

  it("duas partes ao mesmo tempo escrevem uma página só", async () => {
    const c = ctx({ workspaceId: DEV_IDS.ecommerce, environment: "test" });
    const filler = "linha de texto sem importância. ".repeat(400);
    const text = Array.from(
      { length: 4 },
      (_, i) => `## Cliente: Mercado Sol\n- Filial ${i}\n\n## Anexo\n${filler}`,
    ).join("\n\n");
    const added = await run(addBrainSource(store, c, { kind: "text", name: "Grande", text }));
    expect(added.parts).toBeGreaterThan(3);
    await Promise.all([work(store), work(store), work(store)]);
    const pages = (await run(getBrain(store, c))).pages.filter((p) => p.name === "Mercado Sol");
    expect(pages).toHaveLength(1);
    expect(pages[0]?.facts).toBe(4);
  });
});

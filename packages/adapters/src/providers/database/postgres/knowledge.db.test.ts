import {
  addBrainSource,
  agenda,
  createAgent,
  createMemoryTenancyStore,
  createReceiptSigner,
  createSimulatedModel,
  curateSignals,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  DEV_SEED,
  decideSignal,
  flagSignal,
  getBrain,
  getBrainPage,
  getSignals,
  importSkillFile,
  LeaseLost,
  listRuns,
  listSkills,
  removeBrainSource,
  runOnce,
  type SignalOutcome,
  setNightly,
  startRun,
  type TenancyStore,
  type TenantContext,
  undoSignal,
} from "@wwa/core";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPostgresTenancy, type PostgresTenancy } from "./tenancy.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

/** Fábrica de conhecimento (spec 117) contra Postgres real. Precisa de WWA_TEST_DATABASE_URL. */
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
const OLD =
  "Cliente: Loja Azul\n- Prazo de entrega: 5 dias úteis\n- Paga por boleto\n\nPolítica: Trocas\n- Prazo: 30 dias";
const NEW = "Aditivo de dezembro\n- Prazo de entrega: 10 dias úteis\n- Prazo: 45 dias\n- Atende só pessoa jurídica";
const says = (subject: string, detail: string, suggestion: string | null = null) => ({
  problem: "wrong",
  subject,
  detail,
  evidence: null,
  suggestion,
});

describe.skipIf(ADMIN_URL === undefined)("Fábrica de conhecimento no Postgres (spec 117)", () => {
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
    for (let i = 0; i < 40 && (await runOnce(deps)); i += 1);
  };
  const pause = () => new Promise((r) => setTimeout(r, 5));

  /** O mesmo roteiro na memória e no banco: as respostas precisam ser iguais. */
  const story = async (of: TenancyStore, c: TenantContext) => {
    const steps: unknown[] = [];
    await run(addBrainSource(of, c, { kind: "text", name: "Contrato", text: OLD }));
    await pause();
    const amendment = await run(addBrainSource(of, c, { kind: "text", name: "Aditivo", text: NEW }));
    await run(importSkillFile(of, c, { fileName: "Troca.md", content: "Peça a nota fiscal." }));
    await work(of);
    const view = async () => {
      const brain = await run(getBrain(of, c));
      const pages = await Promise.all(brain.pages.map((p) => run(getBrainPage(of, c, p.id))));
      return pages
        .map((p) => [
          p.name,
          p.facts.map((f) => [f.text, f.sourceKind, f.receipts.map((r) => [r.source, r.quote])]),
          p.signals.length,
        ])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    };
    const signals = async () =>
      (await run(getSignals(of, c))).signals.map((s) => [
        s.subject,
        s.originKind,
        s.times,
        s.status,
        s.hold,
        s.reason,
        s.change === null ? null : [s.change.before, s.change.after, s.change.quote, s.change.source, s.change.page],
        s.entityId !== null,
        s.skillId !== null,
        s.curation?.status ?? null,
        s.attempts,
      ]);
    const idOf = async (detail: string) =>
      (await run(getSignals(of, c))).signals.find((s) => s.detail === detail)?.id ?? "";

    const agent = await run(createAgent(of, c, { name: "Bia", instructions: "Atenda.", area: "atendimento" }));
    const input = "Sinalize a página Loja Azul: o prazo mudou. Deveria ser: Prazo de entrega: 10 dias úteis";
    for (let i = 0; i < 2; i += 1) await run(startRun(of, c, { agentId: agent.id, input }));
    await work(of);
    await pause();
    await run(flagSignal(of, c, says("Trocas", "O prazo é outro.", "Prazo: 45 dias")));
    await pause();
    await run(flagSignal(of, c, says("loja azul ltda", "Falta o CNPJ.", "CNPJ: 12.345")));
    await pause();
    await run(flagSignal(of, c, says("Loja Verde", "Sem página.", "Atende só pessoa jurídica")));
    await pause();
    await run(flagSignal(of, c, says("troca", "Falta o prazo.", "O prazo é de 30 dias.")));
    steps.push(await signals(), await run(curateSignals(of, c, null)));
    await work(of);
    steps.push(await signals(), await view(), (await run(getSignals(of, c))).metrics);

    // Aceitar a política, a skill e o fato sem fonte; desfazer o prazo e a skill.
    for (const d of ["O prazo é outro.", "Falta o prazo.", "Falta o CNPJ."])
      await run(decideSignal(of, c, { id: await idOf(d), decision: "accept" }));
    steps.push(
      await view(),
      (await run(listSkills(of, c))).map((s) => [s.instructions, s.contextTokens]),
    );
    await run(undoSignal(of, c, await idOf("o prazo mudou.")));
    await run(undoSignal(of, c, await idOf("Falta o prazo.")));
    steps.push(
      await signals(),
      await view(),
      (await run(listSkills(of, c))).map((s) => [s.instructions, s.contextTokens]),
    );
    steps.push([
      await tagOf(undoSignal(of, c, await idOf("o prazo mudou."))),
      await tagOf(decideSignal(of, c, { id: await idOf("Falta o CNPJ."), decision: "dismiss" })),
      await tagOf(decideSignal(of, c, { id: agent.id, decision: "accept" })),
      await tagOf(curateSignals(of, c, await idOf("Falta o CNPJ."))),
    ]);
    // Sem o aditivo, a política perde o fato novo, e desfazer devolve o antigo.
    await run(removeBrainSource(of, c, amendment.id));
    await run(undoSignal(of, c, await idOf("O prazo é outro.")));
    steps.push(await view());
    const tasks = (await run(listRuns(of, c))).map((r) => r.input).filter((x) => x.startsWith("Revise"));
    return { steps, tasks: tasks.sort() };
  };

  it("faz o mesmo que a memória: sinalizar, corrigir, propor, aceitar e desfazer", async () => {
    const expected = await story(createMemoryTenancyStore(DEV_SEED), ctx());
    const actual = await story(store, ctx());
    expect(actual).toEqual(expected);
    // E o roteiro passa pelo que importa.
    const after = expected.steps[2] as unknown[][];
    expect(after.map((s) => [s[0], s[3], s[4]])).toEqual([
      ["Troca", "proposed", "skill"],
      ["Loja Verde", "applied", null],
      ["Loja Azul", "proposed", "no_source"],
      ["Trocas", "proposed", "policy"],
      ["Loja Azul", "applied", null],
    ]);
  });

  it("isolamento: outro ambiente e outra organização não veem nem decidem", async () => {
    const id = (await run(getSignals(store, ctx()))).signals[0]?.id ?? "";
    const other = ctx({ environment: "test" });
    expect((await run(getSignals(store, other))).signals).toEqual([]);
    expect(await tagOf(decideSignal(store, other, { id, decision: "dismiss" }))).toBe("NotFound");
  });

  it("aluguel perdido não sinaliza nem fecha; a página que mudou no meio pede nova leitura", async () => {
    const c = ctx({ environment: "test" });
    await run(addBrainSource(store, c, { kind: "text", name: "Contrato", text: OLD }));
    await pause();
    await run(addBrainSource(store, c, { kind: "text", name: "Aditivo", text: NEW }));
    await work(store);
    await run(flagSignal(store, c, says("Loja Azul", "Mudou.", "Prazo de entrega: 10 dias úteis")));
    await run(curateSignals(store, c, null));
    const claim = await store.runs.claim("t", 30);
    if (claim === null) throw new Error("sem execução");
    expect(claim.purpose).toBe("brain_curation");
    const part = await store.runs.signalPart(claim.runId, claim.token);
    const old = part?.page?.facts.find((f) => f.text.startsWith("Prazo"));
    expect(old?.newest).toMatch(/^\d{4}-\d\d-\d\dT/);
    const source = (await run(getBrain(store, c))).sources.find((s) => s.name === "Aditivo");
    const change = {
      before: old?.text ?? "",
      after: "Prazo de entrega: 10 dias úteis",
      factId: old?.id ?? null,
      newFactId: null,
      page: null,
      quote: "Prazo de entrega: 10 dias úteis",
      sourceId: source?.id ?? null,
      source: "Aditivo",
      part: 1,
    };
    const close = (over: Partial<SignalOutcome["change"] & object>, token = claim.token) =>
      store.runs.signalClose(claim.runId, token, {
        status: "applied",
        reason: "r",
        hold: null,
        change: { ...change, ...over },
      });
    const facts = async () => {
      const page = (await run(getBrain(store, c))).pages.find((p) => p.name === "Loja Azul");
      return (await run(getBrainPage(store, c, page?.id ?? ""))).facts.map((f) => f.text);
    };
    await expect(close({}, claim.token - 1)).rejects.toBeInstanceOf(LeaseLost);
    await expect(
      store.runs.flagKnowledge(claim.runId, claim.token - 1, {
        problem: "wrong",
        subject: "x",
        detail: "y",
        evidence: null,
        suggestion: null,
      }),
    ).rejects.toBeInstanceOf(LeaseLost);
    // Texto trocado, sem fonte, ou igual a outro fato: nada muda, nem pela metade.
    expect(await close({ before: "outro" })).toEqual({ status: "stale" });
    expect(await close({ quote: null })).toEqual({ status: "stale" });
    expect(await close({ after: "paga por BOLETO" })).toEqual({ status: "stale" });
    expect(await facts()).toEqual(["Prazo de entrega: 5 dias úteis", "Paga por boleto"]);
    expect(await close({})).toEqual({ status: "ok" });
    expect(await close({})).toEqual({ status: "gone" });
    expect(await facts()).toEqual(["Paga por boleto", "Prazo de entrega: 10 dias úteis"]);
    await store.runs.finish(claim.runId, claim.token, { status: "completed", output: "ok", error: null });
  });

  it("a passada noturna dispara uma vez, com uma execução por sinal", async () => {
    const c = ctx({ environment: "test" });
    await run(setNightly(store, c, { enabled: true, timezone: "America/Sao_Paulo" }));
    // Ligar de novo não cria outra.
    await run(setNightly(store, c, { enabled: true, timezone: "America/Sao_Paulo" }));
    const { routines } = await run(agenda(store, c));
    expect(routines.map((r) => [r.purpose, r.atTime])).toEqual([["brain_curation", "03:00"]]);
    await run(flagSignal(store, c, says("Loja Azul", "Um.")));
    await run(flagSignal(store, c, says("Loja Azul", "Dois.")));
    const [routine] = routines;
    if (routine === undefined) throw new Error("sem rotina");
    const next = new Date(routine.nextRunAt.getTime() + 86_400_000);
    const fired = await Promise.all([1, 2].map(() => store.runs.fireRoutine(routine.id, routine.nextRunAt, next)));
    expect(fired.filter((x) => x !== null)).toHaveLength(1);
    await work(store);
    const { signals } = await run(getSignals(store, c));
    expect(signals.slice(0, 2).map((s) => [s.detail, s.status, s.attempts])).toEqual([
      ["Dois.", "kept", 1],
      ["Um.", "kept", 1],
    ]);
    // Noite sem sinal: a próxima vez avança e nada roda.
    expect(await store.runs.fireRoutine(routine.id, next, new Date(next.getTime() + 86_400_000))).toBeNull();
    expect((await run(agenda(store, c))).routines[0]?.nextRunAt.getTime()).toBe(next.getTime() + 86_400_000);
  });
});

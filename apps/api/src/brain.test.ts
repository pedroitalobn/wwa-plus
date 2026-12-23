import { ORPCError } from "@orpc/client";
import {
  createMemoryTenancyStore,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_SEED,
  type DocumentReader,
  type HealthPort,
  type IdentityResolver,
  runOnce,
  type ScrapeOutcome,
  UnreadableDocument,
  type WebScraper,
} from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const ORG = DEV_IDS.alfaVarejo;
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO] } : o)),
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === null ? null : { userId: hint, via: "dev" };
  },
};
/** Leitor de mentira: o nome diz o que acontece. */
const reader: DocumentReader = {
  async read({ name, bytes }) {
    if (name.startsWith("senha")) throw new UnreadableDocument("protected");
    return new TextDecoder().decode(bytes);
  },
};
const page = (over: Partial<ScrapeOutcome>): ScrapeOutcome => ({
  url: "https://loja.example/regras",
  finalUrl: "https://loja.example/regras",
  status: 200,
  title: "Regras da loja",
  markdown: "Política: Trocas\n- Prazo de troca: 30 dias",
  truncated: false,
  links: { internal: [], external: [] },
  durationMs: 1,
  ...over,
});
const scraper = {
  scrape: async ({ url }: { url: string }) => page(url.includes("sumiu") ? { status: 404 } : {}),
} as unknown as WebScraper;
const box = { seal: async (x: string) => x, open: async (x: string) => x } as never;

function setup(over: { reader?: DocumentReader } = { reader }) {
  const store = createMemoryTenancyStore(seed);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    web: { scraper, box },
    ...over,
  });
  const as = (devUserId: string, environment: "live" | "test" = "live") => {
    const selection: WwaSelection = { devUserId, workspaceId: DEV_IDS.atendimento, environment };
    return createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  };
  const work = async () => {
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 30,
    };
    for (let i = 0; i < 20 && (await runOnce(deps)); i += 1);
  };
  return { as, work };
}
const failureOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (!(error instanceof ORPCError)) return `inesperado: ${String(error)}`;
    const problem = (error.data as { problem?: string } | undefined)?.problem;
    return problem === undefined ? error.code : `${error.code}:${problem}`;
  }
};
const DOC = "## Cliente: Loja Azul\n- Prazo de entrega: 5 dias\n- é atendida por -> pessoa Bia";
const file = (name: string, text: string) => new File([text], name);

describe("Cérebro pela API (spec 097)", () => {
  it("do arquivo à página citada, com o recibo", async () => {
    const { as, work } = setup();
    const ana = as(DEV_IDS.ana);
    expect(await ana.brain.get()).toEqual({ sources: [], pages: [], health: [], curator: null });
    const added = await ana.brain.addFile({ file: file("clientes.md", DOC) });
    expect(added.parts).toBe(1);
    expect((await ana.brain.get()).sources[0]).toMatchObject({
      name: "clientes.md",
      kind: "file",
      readings: [{ part: 1, status: "queued" }],
    });
    await work();
    const answer = await ana.brain.ask({ question: "Qual o prazo de entrega da Loja Azul?" });
    expect(answer.pages[0]).toMatchObject({
      name: "Loja Azul",
      facts: [{ text: "Prazo de entrega: 5 dias", sources: [{ name: "clientes.md", part: 1 }] }],
    });
    const opened = await ana.brain.page({ id: answer.pages[0]?.id ?? "" });
    expect(opened.facts[0]?.receipts[0]).toMatchObject({ source: "clientes.md", quote: "Prazo de entrega: 5 dias" });
    expect(opened.links[0]).toMatchObject({ outgoing: true, other: { name: "Bia" } });
    // O mapa mostra o mesmo, com a origem.
    expect((await ana.map.get()).facts[0]?.sourceKind).toBe("document");
    expect(await as(DEV_IDS.ana, "test").brain.get()).toMatchObject({ sources: [], pages: [] });
  });

  it("página da web e texto colado entram; repetido, com senha, vazio e fora do ar dizem o motivo", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    await ana.brain.addPage({ url: "https://loja.example/regras" });
    await ana.brain.addText({ name: "Colado", text: DOC });
    expect((await ana.brain.get()).sources.map((s) => [s.kind, s.name, s.url])).toEqual([
      ["text", "Colado", null],
      ["web", "Regras da loja", "https://loja.example/regras"],
    ]);
    expect(await failureOf(ana.brain.addText({ name: "De novo", text: DOC }))).toBe("CONFLICT");
    expect(await failureOf(ana.brain.addFile({ file: file("senha.pdf", "x") }))).toBe("UNREADABLE_SOURCE:protected");
    expect(await failureOf(ana.brain.addFile({ file: file("a.txt", " \n ") }))).toBe("UNREADABLE_SOURCE:empty");
    expect(await failureOf(ana.brain.addPage({ url: "https://loja.example/sumiu" }))).toBe("FETCH_FAILED");
    expect(await failureOf(ana.brain.addPage({ url: "http://127.0.0.1/" }))).toBe("BLOCKED_URL");
  });

  it("entrada inválida não chega ao programa", async () => {
    const ana = setup().as(DEV_IDS.ana);
    expect(await failureOf(ana.brain.ask({ question: "a" }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.ask({ question: "o que é?" }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.addText({ name: "", text: "x" }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.addFile({ file: file("a.txt", "") }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.addFile({ file: "texto" as never }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.addFile({ file: file("a.txt", "x".repeat(10_000_001)) }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.addFile({ file: file("a.txt", "x".repeat(12_000_000)) }))).toBe(
      "PAYLOAD_TOO_LARGE",
    );
    expect(await failureOf(ana.brain.page({ id: "x" }))).toBe("NOT_FOUND");
    expect(
      await failureOf(
        setup({})
          .as(DEV_IDS.ana)
          .brain.addFile({ file: file("a.txt", "x") }),
      ),
    ).toBe("SERVICE_UNAVAILABLE");
  });

  it("quem só usa agentes lê, pergunta e envia; reler e retirar é de quem gerencia", async () => {
    const { as, work } = setup();
    const caio = as(CAIO);
    const { id } = await caio.brain.addText({ name: "Doc", text: DOC });
    await work();
    expect((await caio.brain.ask({ question: "loja azul" })).pages).toHaveLength(1);
    expect(await failureOf(caio.brain.reread({ id }))).toBe("FORBIDDEN");
    expect(await failureOf(caio.brain.remove({ id }))).toBe("FORBIDDEN");
    const ana = as(DEV_IDS.ana);
    expect(await ana.brain.reread({ id })).toEqual({ id, parts: 1 });
    expect(await ana.brain.remove({ id })).toEqual({ id, facts: 1, links: 1 });
    expect(await failureOf(ana.brain.remove({ id }))).toBe("NOT_FOUND");
    expect((await ana.brain.ask({ question: "prazo de entrega" })).pages).toEqual([]);
  });

  it("sinal pela API (spec 117): sinalizar, chamar o Curador, decidir e desfazer", async () => {
    const { as, work } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    await ana.brain.addText({ name: "Contrato", text: DOC });
    await work();
    await ana.brain.addText({ name: "Aditivo", text: "Prazo de entrega: 9 dias" });
    await work();
    const flag = { problem: "wrong", subject: "Loja Azul", detail: "O prazo mudou." } as const;
    expect(await failureOf(ana.brain.flag({ ...flag, detail: " " }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.decide({ id: "x", decision: "talvez" as never }))).toBe("BAD_REQUEST");
    expect(await failureOf(ana.brain.nightly({ enabled: "sim" as never, timezone: "UTC" }))).toBe("BAD_REQUEST");
    // Quem é da equipe sinaliza; chamar o Curador e decidir são de quem gerencia agentes.
    const { id } = await caio.brain.flag({ ...flag, suggestion: "Prazo de entrega: 9 dias" });
    expect(await caio.brain.flag(flag)).toMatchObject({ id, known: true, times: 2 });
    expect(await failureOf(caio.brain.curate({}))).toBe("FORBIDDEN");
    expect(await failureOf(caio.brain.undo({ id }))).toBe("FORBIDDEN");
    expect(await failureOf(ana.brain.undo({ id }))).toBe("CONFLICT");
    expect(await failureOf(ana.brain.decide({ id: ORG, decision: "accept" }))).toBe("NOT_FOUND");
    expect(await ana.brain.curate({ id })).toEqual({ runs: 1 });
    await work();
    const { signals, metrics, nightly } = await caio.brain.signals();
    expect(signals).toMatchObject([
      {
        id,
        status: "applied",
        originKind: "person",
        originId: CAIO,
        change: { before: "Prazo de entrega: 5 dias", after: "Prazo de entrega: 9 dias", source: "Aditivo", part: 1 },
      },
    ]);
    expect(metrics).toEqual({ open: 0, proposed: 0, fixed: 1, repeated: 0 });
    expect(nightly).toBeNull();
    const page = await caio.brain.page({ id: signals[0]?.entityId ?? "" });
    expect(page.signals.map((x) => x.id)).toEqual([id]);
    expect(await ana.brain.undo({ id })).toEqual({ id, status: "undone" });
    expect((await ana.brain.page({ id: page.id })).facts.map((f) => f.text)).toEqual(["Prazo de entrega: 5 dias"]);
    expect((await ana.brain.nightly({ enabled: true, timezone: "America/Sao_Paulo" })).nextRunAt).not.toBeNull();
    expect((await ana.agenda.get()).routines).toMatchObject([{ purpose: "brain_curation" }]);
    expect(await ana.brain.nightly({ enabled: false, timezone: "" })).toEqual({ nextRunAt: null });
  });
});

import { ORPCError } from "@orpc/client";
import { createOfficeExporter } from "@wwa/adapters";
import {
  createMemoryTenancyStore,
  createReceiptSigner,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  runOnce,
} from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const DUDA = "00000000-0000-4000-8000-00000000dddd";
const ORG = DEV_IDS.alfaVarejo;
const seed = {
  ...DEV_SEED,
  users: [
    ...DEV_SEED.users,
    { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" },
    { id: DUDA, name: "Duda Atendente", email: "duda@alfa.example" },
  ],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO, DUDA] } : o)),
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const known = new Set([DEV_IDS.ana, DEV_IDS.bruno, CAIO, DUDA]);
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint !== null && known.has(hint) ? { userId: hint, via: "dev" } : null;
  },
};

function setup() {
  const store = createMemoryTenancyStore(seed);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    exporter: createOfficeExporter(),
  });
  const as = (devUserId: string) => {
    const selection: WwaSelection = { devUserId, workspaceId: DEV_IDS.atendimento, environment: "live" };
    return createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  };
  return { as, store };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("artefatos de tipo pela API (spec 121)", () => {
  it("pedir um relatório, comentar um trecho e ver a nova versão, exportar em PDF e PPTX", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const agent = await ana.agents.create({
      name: "Analista",
      instructions: "",
      model: "simulated/scripted",
      area: "logistica",
    });
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts,
    };
    const run = await ana.runs.start({ agentId: agent.id, input: "Faça um relatório sobre entregas da semana" });
    await runOnce(deps);
    expect((await ana.runs.get({ id: run.id })).output).toBe("Artefato criado: Relatório: entregas da semana.");

    const [report] = await caio.artifacts.list();
    expect(report).toMatchObject({
      title: "Relatório: entregas da semana",
      kind: "relatorio",
      currentVersion: 1,
      agentId: agent.id,
      runId: run.id,
      exports: ["pdf", "pptx"],
    });
    const id = report?.id ?? "";
    expect(await codeOf(ana.artifacts.comment({ id, excerpt: "não existe no texto", body: "x" }))).toBe("BAD_REQUEST");

    // Comentar um trecho: volta ao agente e a próxima versão aplica o comentário.
    const { comment, run: revision } = await caio.artifacts.comment({
      id,
      excerpt: "3 atrasos",
      body: 'troque por "2 atrasos"',
    });
    expect(comment).toMatchObject({ status: "open", version: 1, createdBy: CAIO });
    expect(revision.agentId).toBe(agent.id);
    await runOnce(deps);
    const view = await ana.artifacts.get({ id });
    expect(view.artifact.currentVersion).toBe(2);
    expect(view.versions.map((v) => [v.version, v.authorKind, v.note])).toEqual([
      [1, "agent", null],
      [2, "agent", 'Ajuste pedido: troque por "2 atrasos"'],
    ]);
    expect(view.versions[0]?.content).toContain("42 pedidos, 3 atrasos");
    expect(view.versions[1]?.content).toContain("42 pedidos, 2 atrasos");
    expect(view.comments).toMatchObject([{ status: "applied", appliedVersion: 2, runId: revision.id }]);

    // Exportar: PDF e PPTX da versão atual; a versão 1 continua exportável.
    const pdf = await ana.artifacts.export({ id, format: "pdf" });
    expect(pdf).toMatchObject({ fileName: "relatorio-entregas-da-semana-v2.pdf", mime: "application/pdf" });
    expect(Buffer.from(pdf.base64, "base64").subarray(0, 4).toString()).toBe("%PDF");
    const pptx = await ana.artifacts.export({ id, version: 1, format: "pptx" });
    expect(pptx.fileName).toBe("relatorio-entregas-da-semana-v1.pptx");
    expect(Buffer.from(pptx.base64, "base64").subarray(0, 2).toString()).toBe("PK");

    // Documento exporta só em PDF.
    await ana.runs.start({ agentId: agent.id, input: "Faça um documento sobre política de trocas" });
    await runOnce(deps);
    const doc = (await ana.artifacts.list()).find((a) => a.kind === "documento");
    expect(doc?.exports).toEqual(["pdf"]);
    expect(await codeOf(ana.artifacts.export({ id: doc?.id ?? "", format: "pptx" }))).toBe("BAD_REQUEST");
  });
});

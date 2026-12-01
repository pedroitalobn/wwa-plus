import { ORPCError } from "@orpc/client";
import {
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
  type GalleryItemRecord,
  type HealthPort,
  type IdentityResolver,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana ? { userId: hint, via: "dev" } : null;
  },
};
const ITEM = "10000000-0000-4000-8000-000000000001";
const gallery: GalleryItemRecord[] = [
  {
    id: ITEM,
    slug: "conciliador",
    kind: "agent",
    area: "financas",
    publisher: "WWA",
    title: { "pt-BR": "Conciliador bancário", en: "Bank reconciler" },
    summary: { "pt-BR": "Confere o extrato", en: "Checks the statement" },
    versions: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        itemId: ITEM,
        version: "1.0.0",
        package: { instructions: "Confira o extrato.", model: "simulated/scripted", tools: ["check"] },
        packageHash: "b".repeat(64),
        reviewStatus: "approved",
        reviewReason: null,
        reviewedBy: "Revisão WWA",
        reviewedAt: new Date("2026-11-25T12:00:00Z"),
        changelog: { "pt-BR": "Primeira versão." },
        recordedRuns: {
          "pt-BR": [{ input: "Confira novembro", steps: ["Conferiu 214 lançamentos"], output: "Fechou." }],
        },
        createdAt: new Date("2026-11-25T12:00:00Z"),
      },
    ],
  },
];

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("Galeria pela API (spec 137)", () => {
  it("lista por área, mostra as execuções gravadas, replica com recibo", async () => {
    const app = createApp({
      ports: [up("database"), up("messaging")],
      config: { version: "1.0.0", environment: "development" },
      tenancy: { store: createMemoryTenancyStore({ ...DEV_SEED, gallery }), identities, devIdentities: null },
    });
    const ana = createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "test" }),
    });
    const [item] = await ana.gallery.list({ area: "financas" });
    expect(item).toMatchObject({ slug: "conciliador", latest: { version: "1.0.0", tools: ["check"] } });
    expect(await ana.gallery.list({ area: "rh" })).toEqual([]);
    const detail = await ana.gallery.item({ slug: "conciliador" });
    expect(detail.versions[0]?.recordedRuns["pt-BR"]?.[0]?.output).toBe("Fechou.");
    expect(await ana.agents.list()).toMatchObject({ agents: [] }); // experimentar não cria nada

    const r = await ana.gallery.install({ versionId: item?.latest?.id ?? "", name: "Conciliador" });
    expect(r.receipt).toMatchObject({
      version: "1.0.0",
      packageHash: "b".repeat(64),
      permissions: [{ tool: "check" }],
    });
    expect((await ana.agents.list()).agents.map((a) => a.name)).toEqual(["Conciliador"]);
    expect(await ana.gallery.installations()).toHaveLength(1);
    expect(await codeOf(ana.gallery.item({ slug: "nao-existe" }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.gallery.install({ versionId: item?.latest?.id ?? "", name: " " }))).toBe("BAD_REQUEST");
  });
});

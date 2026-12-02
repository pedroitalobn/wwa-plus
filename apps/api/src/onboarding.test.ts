import { ORPCError } from "@orpc/client";
import {
  type CompanyLookup,
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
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
    return hint === DEV_IDS.bruno || hint === DEV_IDS.ana ? { userId: hint, via: "dev" } : null;
  },
};

const url = "https://cafeaurora.example";
const companies: CompanyLookup = {
  cnpj: async (digits) =>
    digits === "11222333000181"
      ? {
          legalName: "CAFE AURORA LTDA",
          tradeName: "Café Aurora",
          cnae: { code: "4791-1/00", description: "Comércio pela internet" },
          secondaryCnaes: [],
          size: "EPP",
          city: null,
          state: "MG",
          status: "ATIVA",
        }
      : null,
  site: async () => ({ title: "Café Aurora", description: null, signals: ["shopify", "whatsapp"] }),
};

function setup() {
  const store = createMemoryTenancyStore(DEV_SEED);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    companies,
  });
  const as = (devUserId: string | undefined, workspaceId: string = DEV_IDS.atendimento) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "live" }),
    });
  return { as };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : String(error);
  }
};

describe("onboarding pela API (spec 105)", () => {
  it("lê a empresa, cria a organização e ativa as áreas sugeridas", async () => {
    const { as } = setup();
    const bruno = as(DEV_IDS.bruno);
    const preview = await bruno.onboarding.preview({ website: `${url}/`, cnpj: "11.222.333/0001-81" });
    expect(preview.profile.name).toBe("Café Aurora");
    expect(preview.suggestions.areas.map((a) => a.area)).toContain("vendas");
    expect(preview.suggestions.connections.map((c) => c.key)).toContain("shopify");
    const created = await bruno.onboarding.create({
      name: null,
      website: `${url}/`,
      cnpj: "11222333000181",
      country: "BR",
    });
    expect(created.name).toBe("Café Aurora");
    const inside = as(DEV_IDS.bruno, created.workspaceId);
    const stored = await inside.onboarding.get();
    expect(stored.taxId).toBe("11222333000181");
    const agents = await inside.onboarding.activate({ areas: ["chefe", "vendas", "logistica"] });
    expect(agents.map((a) => a.area)).toEqual(["chefe", "vendas", "logistica"]);
    // Quem não é da organização nova não a enxerga (mesma resposta de workspace inexistente).
    expect(await codeOf(as(DEV_IDS.ana, created.workspaceId).onboarding.get())).toBe("NOT_FOUND");
  });

  it("recusa CNPJ inválido e quem não está identificado", async () => {
    const { as } = setup();
    expect(await codeOf(as(DEV_IDS.bruno).onboarding.preview({ website: null, cnpj: "11222333000182" }))).toBe(
      "BAD_REQUEST",
    );
    expect(
      await codeOf(as(undefined).onboarding.create({ name: "X", website: "x.com", cnpj: null, country: "BR" })),
    ).toBe("UNAUTHORIZED");
  });
});

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { activateAreas, createOrganizationFromCompany, getOnboarding, readCompany } from "./programs.ts";
import { suggest, validCnpj } from "./suggest.ts";
import type { CompanyLookup } from "./types.ts";

const USER = "00000000-0000-4000-8000-0000000000a1";
const seed = {
  users: [{ id: USER, name: "Ana", email: "ana@example.com" }],
  enterprises: [],
  organizations: [],
  workspaces: [],
};

const lookup: CompanyLookup = {
  async cnpj(digits) {
    if (digits !== "11222333000181") return null;
    return {
      legalName: "CAFE AURORA LTDA",
      tradeName: "Café Aurora",
      cnae: { code: "4791-1/00", description: "Comércio pela internet" },
      secondaryCnaes: [{ code: "1081-3/02", description: "Torrefação de café" }],
      size: "EPP",
      city: "BELO HORIZONTE",
      state: "MG",
      status: "ATIVA",
    };
  },
  async site() {
    return { title: "Café Aurora | Cafés especiais", description: null, signals: ["shopify", "whatsapp", "instagram"] };
  },
};

describe("onboarding com site e CNPJ (spec 105)", () => {
  it("confere os dígitos do CNPJ", () => {
    expect(validCnpj("11.222.333/0001-81")).toBe(true);
    expect(validCnpj("11.222.333/0001-82")).toBe(false);
    expect(validCnpj("11111111111111")).toBe(false);
  });

  it("sugere áreas e conexões com o motivo", async () => {
    const { profile, suggestions } = await Effect.runPromise(
      readCompany(lookup, { website: "cafeaurora.com.br", cnpj: "11.222.333/0001-81" }),
    );
    expect(profile.name).toBe("Café Aurora");
    expect(profile.website).toBe("https://cafeaurora.com.br/");
    const areas = suggestions.areas.map((a) => a.area);
    expect(areas[0]).toBe("chefe");
    expect(areas).toEqual(
      expect.arrayContaining(["atendimento", "vendas", "marketing", "logistica", "producao", "administrativo"]),
    );
    expect(areas).not.toContain("rh");
    const vendas = suggestions.areas.find((a) => a.area === "vendas");
    expect(vendas?.reasons.map((r) => r.code)).toEqual(["cnae", "site"]);
    const keys = suggestions.connections.map((c) => c.key);
    expect(keys).toEqual(
      expect.arrayContaining(["shopify", "whatsapp", "instagram", "email", "agenda", "banco", "crm"]),
    );
  });

  it("sem CNAE nem sinais sugere o começo comum", () => {
    const s = suggest({ cnpj: null, website: null, name: "X", company: null, site: null });
    expect(s.areas.map((a) => a.area)).toEqual(["chefe", "atendimento", "comercial", "financas"]);
  });

  it("recusa CNPJ inválido e pedido sem site nem CNPJ; fonte fora do ar não impede", async () => {
    const fail = (input: { website: string | null; cnpj: string | null }) =>
      Effect.runPromise(Effect.flip(readCompany(lookup, input)));
    expect((await fail({ website: null, cnpj: "11222333000182" }))._tag).toBe("InvalidInput");
    expect((await fail({ website: null, cnpj: null }))._tag).toBe("InvalidInput");
    const down: CompanyLookup = {
      cnpj: () => Promise.reject(new Error("fora do ar")),
      site: () => Promise.reject(new Error("fora do ar")),
    };
    const { profile } = await Effect.runPromise(readCompany(down, { website: "https://www.loja.com.br", cnpj: null }));
    expect(profile.name).toBe("loja.com.br");
  });

  it("cria a organização com a pessoa como dona e ativa as áreas escolhidas", async () => {
    const store = createMemoryTenancyStore(seed);
    const created = await Effect.runPromise(
      createOrganizationFromCompany(store, lookup, USER, {
        name: null,
        website: "cafeaurora.com.br",
        cnpj: "11222333000181",
        country: "BR",
      }),
    );
    const reach = await store.reach(USER);
    expect(reach?.organizations).toEqual([
      expect.objectContaining({ id: created.organizationId, name: "Café Aurora", role: "owner" }),
    ]);
    const placement = await store.placement(USER, created.workspaceId);
    if (placement === null) throw new Error("sem workspace");
    const ctx = { ...placement, userId: USER, environment: "live" as const };
    const onboarding = await Effect.runPromise(getOnboarding(store, ctx));
    expect(onboarding.taxId).toBe("11222333000181");
    expect(onboarding.suggestions?.areas[0]?.area).toBe("chefe");
    const agents = await Effect.runPromise(activateAreas(store, ctx, ["chefe", "vendas", "vendas"]));
    expect(agents.map((a) => a.area)).toEqual(["chefe", "vendas"]);
    // Ativar de novo não duplica.
    expect(await Effect.runPromise(activateAreas(store, ctx, ["vendas", "logistica"]))).toHaveLength(1);
    expect((await Effect.runPromise(Effect.flip(activateAreas(store, ctx, ["robo"]))))._tag).toBe("InvalidInput");
  });
});

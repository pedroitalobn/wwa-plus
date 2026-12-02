import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompanyLookup, readSiteHtml } from "./index.ts";
import { SAMPLE_CNPJ, startCompanyServer } from "./test-server.ts";

let server: Server;
let url = "";
beforeAll(async () => {
  ({ server, url } = await startCompanyServer());
});
afterAll(() => server.close());

describe("leitura da empresa (spec 105)", () => {
  it("lê o CNPJ no formato da BrasilAPI e normaliza CNAE e porte", async () => {
    const lookup = createCompanyLookup({ allowInternal: true, cnpjUrl: `${url}/cnpj/{cnpj}` });
    const company = await lookup.cnpj(SAMPLE_CNPJ);
    expect(company?.tradeName).toBe("Café Aurora");
    expect(company?.cnae).toEqual({ code: "4791-1/00", description: expect.stringContaining("internet") });
    expect(company?.secondaryCnaes[0]?.code).toBe("1081-3/02");
    expect(company?.size).toBe("EPP");
    expect(company?.state).toBe("MG");
    expect(await lookup.cnpj("11444777000161")).toBeNull();
  });

  it("lê título, descrição e sinais do site", async () => {
    const lookup = createCompanyLookup({ allowInternal: true });
    const site = await lookup.site(`${url}/`);
    expect(site?.title).toBe("Café Aurora | Cafés especiais torrados na hora");
    expect(site?.description).toContain("Minas");
    expect(site?.signals).toEqual(["shopify", "whatsapp", "instagram", "googleanalytics", "vagas"]);
  });

  it("recusa destino interno sem a liberação de teste", async () => {
    const lookup = createCompanyLookup({ allowInternal: false });
    await expect(lookup.site(`${url}/`)).rejects.toThrow();
  });

  it("não acha sinal em página sem marcas", () => {
    expect(readSiteHtml("<html><title>Oi</title></html>")).toEqual({ title: "Oi", description: null, signals: [] });
  });
});

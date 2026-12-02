import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSkillCatalog } from "./index.ts";
import { startSkillRegistry } from "./test-server.ts";

let server: Server;
let url: string;
beforeAll(async () => {
  ({ server, url } = await startSkillRegistry());
});
afterAll(() => server.close());

describe("catálogo de skills de fora", () => {
  it("busca no registro e baixa o SKILL.md", async () => {
    const catalog = createSkillCatalog({ allowInternal: true, registries: [`${url}/index.json`] });
    const found = await catalog.searchMarket("NF-e de serviço");
    expect(found.map((f) => f.name)).toEqual(["Emitir NF-e de serviço", "NF-e rápida", "NF-e turbo"]);
    expect(found[0]).toMatchObject({ license: "MIT", source: "registro-de-teste" });
    expect(await catalog.fetchSkill(found[0]?.url ?? "")).toContain("# Emitir NF-e de serviço");
    await expect(catalog.fetchSkill(`${url}/skills/nao-existe/SKILL.md`)).rejects.toThrow("HTTP 404");
  });
  it("em produção recusa destino interno", async () => {
    const catalog = createSkillCatalog({ allowInternal: false, registries: [`${url}/index.json`] });
    await expect(catalog.fetchSkill(`${url}/skills/boleto-asaas/SKILL.md`)).rejects.toThrow();
    expect(await catalog.searchMarket("boleto")).toEqual([]);
  });
});

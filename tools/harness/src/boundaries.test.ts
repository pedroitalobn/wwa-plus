import { describe, expect, it } from "vitest";
import { checkFile, extractImports, formatFinding, isVendor, RULES, resolveTarget } from "./boundaries.ts";

const workspace = new Map([
  ["@wwa/core", "packages/core"],
  ["@wwa/contracts", "packages/contracts"],
  ["@wwa/ui", "packages/ui"],
  ["@wwa/adapters", "packages/adapters"],
  ["@wwa/app-api", "apps/api"],
  ["@wwa/app-desktop", "apps/desktop"],
]);

const ids = (file: string, source: string) => checkFile(file, source, workspace).map((f) => f.rule.id);

describe("extractImports", () => {
  it("lê imports estáticos, de tipo, reexportações, dinâmicos e require, com a linha", () => {
    const src = [
      'import { a } from "a";',
      'import type { B } from "b";',
      'export * from "c";',
      'import "d";',
      'const e = await import("e");',
      'const f = require("f");',
      '// import { g } from "g";',
      "/* import h from 'h' */",
    ].join("\n");
    expect(extractImports(src)).toEqual([
      { specifier: "a", line: 1 },
      { specifier: "b", line: 2 },
      { specifier: "c", line: 3 },
      { specifier: "d", line: 4 },
      { specifier: "e", line: 5 },
      { specifier: "f", line: 6 },
    ]);
  });
  it("lê imports em várias linhas", () => {
    expect(extractImports('import {\n  a,\n  b,\n} from "x";')).toEqual([{ specifier: "x", line: 1 }]);
  });
});

describe("resolveTarget e isVendor", () => {
  it("resolve relativos e pacotes do workspace", () => {
    expect(resolveTarget("packages/ui/src/a.ts", "../../core/src/x.ts", workspace)).toBe("packages/core/src/x.ts");
    expect(resolveTarget("apps/web/src/a.ts", "@wwa/core", workspace)).toBe("packages/core/");
    expect(resolveTarget("apps/web/src/a.ts", "react", workspace)).toBeNull();
  });
  it("reconhece pacotes e escopos de fornecedor", () => {
    expect(isVendor("pg")).toBe(true);
    expect(isVendor("@nats-io/transport-node")).toBe(true);
    expect(isVendor("@aws-sdk/client-s3")).toBe(true);
    expect(isVendor("zod")).toBe(false);
    expect(isVendor("pgx")).toBe(false);
  });
});

describe(RULES.fornecedor.id, () => {
  it("recusa fornecedor fora de adapters", () => {
    expect(ids("packages/core/src/x.ts", 'import pg from "pg";')).toEqual([RULES.fornecedor.id]);
    expect(ids("apps/api/src/x.ts", 'import OpenAI from "openai";')).toEqual([RULES.fornecedor.id]);
    expect(ids("packages/adapters/src/shared/x.ts", 'import pg from "pg";')).toEqual([RULES.fornecedor.id]);
  });
  it("aceita fornecedor dentro do provedor", () => {
    expect(ids("packages/adapters/src/providers/database/postgres/index.ts", 'import pg from "pg";')).toEqual([]);
  });
});

describe(RULES.provedor.id, () => {
  const file = "packages/adapters/src/providers/database/postgres/index.ts";
  it("recusa um provedor importando outro", () => {
    expect(ids(file, 'import { x } from "../../messaging/nats/index.ts";')).toEqual([RULES.provedor.id]);
    expect(ids(file, 'import { x } from "../mysql/index.ts";')).toEqual([RULES.provedor.id]);
  });
  it("aceita arquivos do próprio provedor e shared", () => {
    expect(ids(file, 'import { x } from "./query.ts";')).toEqual([]);
    expect(ids(file, 'import { x } from "../../../shared/index.ts";')).toEqual([]);
  });
});

describe(RULES.interface.id, () => {
  it("recusa electron, Node e o host do desktop na interface", () => {
    expect(ids("apps/web/src/a.tsx", 'import { ipcRenderer } from "electron";')).toEqual([RULES.interface.id]);
    expect(ids("packages/ui/src/a.tsx", 'import fs from "node:fs";')).toEqual([RULES.interface.id]);
    expect(ids("apps/web/src/a.tsx", 'import path from "path";')).toEqual([RULES.interface.id]);
    expect(ids("apps/desktop/src/renderer/a.tsx", 'import { x } from "../main/index.ts";')).toEqual([
      RULES.interface.id,
    ]);
  });
  it("aceita React, pacotes do workspace e arquivos de ferramenta fora de src", () => {
    expect(ids("apps/web/src/a.tsx", 'import { useState } from "react";\nimport { x } from "@wwa/ui";')).toEqual([]);
    expect(ids("apps/web/vite.config.ts", 'import { defineConfig } from "vite";')).toEqual([]);
    expect(ids("apps/desktop/src/main/index.ts", 'import { app } from "electron";')).toEqual([]);
  });
});

describe(RULES.contratos.id, () => {
  it("recusa plataforma e outros pacotes nos contratos", () => {
    expect(ids("packages/contracts/src/a.ts", 'import fs from "node:fs";')).toEqual([RULES.contratos.id]);
    expect(ids("packages/contracts/src/a.ts", 'import { x } from "@wwa/core";')).toEqual([RULES.contratos.id]);
  });
  it("aceita zod, @orpc/contract e arquivos próprios", () => {
    const src = 'import { z } from "zod";\nimport { oc } from "@orpc/contract";\nimport { s } from "./system.ts";';
    expect(ids("packages/contracts/src/a.ts", src)).toEqual([]);
  });
});

describe(RULES.pacoteApp.id, () => {
  it("recusa pacote importando app", () => {
    expect(ids("packages/ui/src/a.ts", 'import { x } from "@wwa/app-api";')).toEqual([RULES.pacoteApp.id]);
    expect(ids("packages/core/src/a.ts", 'import { x } from "../../../apps/api/src/app.ts";')).toEqual([
      RULES.pacoteApp.id,
    ]);
  });
  it("aceita app importando pacote", () => {
    expect(ids("apps/api/src/a.ts", 'import { x } from "@wwa/core";')).toEqual([]);
  });
});

describe("formatFinding", () => {
  it("sai como arquivo:linha · regra · o que está errado · como corrigir", () => {
    const [finding] = checkFile("packages/core/src/x.ts", '\nimport pg from "pg";', workspace);
    if (finding === undefined) throw new Error("esperava um achado");
    expect(formatFinding(finding)).toBe(
      `packages/core/src/x.ts:2 · fornecedor-fora-de-adapters · ${RULES.fornecedor.message} ("pg") · como corrigir: ${RULES.fornecedor.fix}`,
    );
  });
});

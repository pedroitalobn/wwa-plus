import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { listAgents } from "../harness/programs.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import {
  getGalleryItem,
  installGalleryVersion,
  latestApproved,
  listGallery,
  listGalleryInstallations,
} from "./programs.ts";
import type { GalleryItemRecord, GalleryVersionRecord } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

const version = (
  id: string,
  itemId: string,
  v: string,
  status: GalleryVersionRecord["reviewStatus"],
): GalleryVersionRecord => ({
  id,
  itemId,
  version: v,
  package: { instructions: `instruções ${v}`, model: "simulated/scripted", tools: ["check", "send_email"] },
  packageHash: "a".repeat(64),
  reviewStatus: status,
  reviewReason: status === "rejected" ? "faltou teste" : null,
  reviewedBy: status === "pending" ? null : "Revisão",
  reviewedAt: status === "pending" ? null : new Date("2026-11-20T12:00:00Z"),
  changelog: { "pt-BR": `Versão ${v}` },
  recordedRuns: { "pt-BR": [{ input: "Onde está o pedido?", steps: ["Conferiu"], output: "Chega amanhã." }] },
  createdAt: new Date("2026-11-20T12:00:00Z"),
});
const A = "10000000-0000-4000-8000-000000000001";
const B = "10000000-0000-4000-8000-000000000002";
const gallery: GalleryItemRecord[] = [
  {
    id: A,
    slug: "atendente",
    kind: "agent",
    area: "atendimento",
    publisher: "WWA",
    title: { "pt-BR": "Atendente de primeiro nível", en: "First-line support agent" },
    summary: { "pt-BR": "Responde dúvidas de prazo", en: "Answers delivery questions" },
    versions: [
      version("20000000-0000-4000-8000-000000000001", A, "1.0.0", "approved"),
      version("20000000-0000-4000-8000-000000000002", A, "1.10.0", "approved"),
      version("20000000-0000-4000-8000-000000000003", A, "2.0.0", "pending"),
    ],
  },
  {
    id: B,
    slug: "conciliador",
    kind: "agent",
    area: "financas",
    publisher: "WWA",
    title: { "pt-BR": "Conciliador bancário" },
    summary: { "pt-BR": "Confere o extrato" },
    versions: [version("20000000-0000-4000-8000-000000000004", B, "1.0.0", "rejected")],
  },
];

describe("Galeria (spec 137)", () => {
  it("procura por área e texto; só oferece versão aprovada, a mais recente pela numeração", async () => {
    const store = createMemoryTenancyStore({ ...DEV_SEED, gallery });
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
    );
    expect((await ok(listGallery(store, ctx, {}))).map((i) => i.slug)).toEqual(["atendente"]); // conciliador só tem recusada
    expect(await ok(listGallery(store, ctx, { area: "financas" }))).toEqual([]);
    expect((await ok(listGallery(store, ctx, { query: "DELIVERY" }))).map((i) => i.slug)).toEqual(["atendente"]);
    const item = await ok(getGalleryItem(store, ctx, "atendente"));
    expect(latestApproved(item)?.version).toBe("1.10.0");
    expect(item.versions.map((v) => v.reviewStatus)).toEqual(["approved", "approved", "pending"]);
  });

  it("replicar cria o agente e o recibo com a impressão e as ferramentas; versão não aprovada não instala", async () => {
    const store = createMemoryTenancyStore({ ...DEV_SEED, gallery });
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.manage"),
    );
    const r = await ok(
      installGalleryVersion(store, ctx, { versionId: "20000000-0000-4000-8000-000000000002", name: "Atendente" }),
    );
    expect(r.agent).toMatchObject({
      name: "Atendente",
      instructions: "instruções 1.10.0",
      // Pacote feito com o modelo de demonstração segue o time do workspace (spec 131).
      model: "team/default",
    });
    expect(r.receipt).toMatchObject({
      version: "1.10.0",
      packageHash: "a".repeat(64),
      agentId: r.agent.id,
      installedBy: DEV_IDS.ana,
      permissions: [
        { tool: "check", undo: "one_click" },
        { tool: "send_email", undo: "none" },
      ],
    });
    expect((await ok(listAgents(store, ctx))).map((a) => a.id)).toContain(r.agent.id);
    expect((await ok(listGalleryInstallations(store, ctx))).map((x) => x.id)).toEqual([r.receipt.id]);

    expect(
      await tagOf(installGalleryVersion(store, ctx, { versionId: "20000000-0000-4000-8000-000000000003", name: "X" })),
    ).toBe("Conflict");
    expect(
      await tagOf(installGalleryVersion(store, ctx, { versionId: "20000000-0000-4000-8000-000000000004", name: "X" })),
    ).toBe("Conflict");
    expect(await tagOf(installGalleryVersion(store, ctx, { versionId: A, name: "X" }))).toBe("NotFound");
  });
});

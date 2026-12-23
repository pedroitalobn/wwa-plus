import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { authorize, offboardMember } from "../authz/programs.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import type { SecretBox } from "../web/types.ts";
import { checkAllMcp, connectMcp, connectPersonalMcp, listMcp, type McpDeps, refreshMcp } from "./programs.ts";
import type { McpGateway } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};
const box: SecretBox = {
  seal: async (v) => `v1.${Buffer.from(v).toString("base64url")}.x`,
  open: async (v) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
};

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) =>
    o.id === DEV_IDS.alfaVarejo ? { ...o, members: [...o.members, CAIO] } : o,
  ),
};

describe("saúde das conexões e saída de pessoas (spec 129)", () => {
  it("saúde conta falhas seguidas e zera na verificação boa; desligar revoga só as conexões pessoais de quem saiu", async () => {
    const store = createMemoryTenancyStore(seed);
    let online = true;
    const gateway: McpGateway = {
      listTools: async () => (online ? { kind: "ok", tools: [] } : { kind: "error", message: "conexão recusada" }),
      startAuthorization: async () => {
        throw new Error("sem OAuth");
      },
      finishAuthorization: async () => {
        throw new Error("sem OAuth");
      },
      callTool: async () => ({ kind: "error", message: "sem tools" }),
      refreshTokens: async () => null,
    };
    const ctxOf = (userId: string) =>
      ok(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
    const ana = await ctxOf(DEV_IDS.ana);
    const caio = await ctxOf(CAIO);
    const deps: McpDeps = { store, gateway, box, redirectUri: "http://app.test/connections/oauth" };

    const shared = await ok(connectMcp(deps, ana, { name: "ERP", url: "https://erp.example/mcp" }));
    const mine = await ok(connectPersonalMcp(deps, caio, { name: "Meu CRM", url: "https://crm.example/mcp" }));
    expect(mine.connection).toMatchObject({
      scope: "personal",
      createdBy: CAIO,
      status: "active",
      consecutiveFailures: 0,
    });

    online = false;
    await ok(checkAllMcp(deps, ana));
    await ok(checkAllMcp(deps, ana));
    let all = (await ok(listMcp(store, ana))).connections;
    expect(all.find((c) => c.id === shared.connection.id)).toMatchObject({ status: "error", consecutiveFailures: 2 });
    online = true;
    await ok(refreshMcp(deps, ana, shared.connection.id));
    all = (await ok(listMcp(store, ana))).connections;
    expect(all.find((c) => c.id === shared.connection.id)).toMatchObject({ status: "active", consecutiveFailures: 0 });

    // Só quem tem access.manage desliga; a dona e a própria pessoa, não.
    const anaId = { userId: DEV_IDS.ana, via: "dev" as const };
    expect(await tagOf(offboardMember(store, { userId: CAIO, via: "dev" }, DEV_IDS.alfaVarejo, DEV_IDS.ana))).toBe(
      "Forbidden",
    );
    expect(await tagOf(offboardMember(store, anaId, DEV_IDS.alfaVarejo, DEV_IDS.ana))).toBe("Conflict");
    expect(await ok(offboardMember(store, anaId, DEV_IDS.alfaVarejo, CAIO))).toMatchObject({ revokedConnections: 1 });

    all = (await ok(listMcp(store, ana))).connections;
    expect(all.find((c) => c.id === mine.connection.id)).toMatchObject({
      status: "revoked",
      authSealed: null,
      lastError: "a pessoa saiu da organização",
    });
    expect(all.find((c) => c.id === shared.connection.id)?.status).toBe("active");
    expect(await tagOf(refreshMcp(deps, ana, mine.connection.id))).toBe("Conflict");
    // Quem saiu perde o acesso na hora.
    expect(
      await tagOf(authorize(store, { userId: CAIO, via: "dev" }, "agents.run", { organizationId: DEV_IDS.alfaVarejo })),
    ).not.toBe("Success");
    expect(await tagOf(offboardMember(store, anaId, DEV_IDS.alfaVarejo, CAIO))).toBe("NotFound");
  });
});

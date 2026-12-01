import { ORPCError } from "@orpc/client";
import { adminContract } from "@wwa/contracts";
import { createMemoryTenancyStore, DEV_IDS, DEV_SEED, type HealthPort, type IdentityResolver } from "@wwa/core";
import { createWwaAdminClient, createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { ADMIN_ACCESS } from "./admin.ts";
import { createApp } from "./app.ts";

const SOFIA = "00000000-0000-4000-8000-0000000005f1";
const SERGIO = "00000000-0000-4000-8000-0000000005f2";
const seed = {
  ...DEV_SEED,
  users: [
    ...DEV_SEED.users,
    { id: SOFIA, name: "Sofia Suporte", email: "sofia@wwa.example" },
    { id: SERGIO, name: "Sérgio Super Admin", email: "sergio@wwa.example" },
  ],
  staff: [
    { userId: SOFIA, role: "support" as const },
    { userId: SERGIO, role: "super_admin" as const },
  ],
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const known = new Set([DEV_IDS.ana, DEV_IDS.bruno, SOFIA, SERGIO]);
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint !== null && known.has(hint) ? { userId: hint, via: "dev" } : null;
  },
};

function setup() {
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store: createMemoryTenancyStore(seed), identities, devIdentities: null },
  });
  const fetch = (r: Request) => Promise.resolve(app.fetch(r));
  const admin = (devUserId: string) =>
    createWwaAdminClient({ baseUrl: "http://api.test", fetch, selection: () => ({ devUserId }) });
  const user = (devUserId: string) =>
    createWwaClient({ baseUrl: "http://api.test", fetch, selection: () => ({ devUserId }) });
  return { admin, user };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("backoffice (spec 008)", () => {
  it("toda rota do backoffice declara quem a alcança", () => {
    const paths = Object.entries(adminContract).flatMap(([k, v]) =>
      "~orpc" in v ? [k] : Object.keys(v).map((p) => `${k}.${p}`),
    );
    expect(paths.sort()).toEqual(Object.keys(ADMIN_ACCESS).sort());
  });

  it("staff vê as organizações; quem não é staff (mesmo dona) recebe FORBIDDEN em tudo", async () => {
    const { admin } = setup();
    expect(await admin(SOFIA).me()).toEqual({ userId: SOFIA, role: "support" });
    expect((await admin(SOFIA).organizations.list({})).map((o) => o.name)).toEqual([
      "Alfa Logística",
      "Alfa Varejo",
      "Beta Serviços",
    ]);
    expect(await codeOf(admin(DEV_IDS.ana).me())).toBe("FORBIDDEN");
    expect(await codeOf(admin(DEV_IDS.ana).organizations.list({}))).toBe("FORBIDDEN");
    expect(await codeOf(admin("").me())).toBe("UNAUTHORIZED");
  });

  it("impersonação com motivo: visão de leitura, aviso ao cliente e auditoria só para super admin", async () => {
    const { admin, user } = setup();
    expect(
      await codeOf(admin(SOFIA).impersonation.start({ organizationId: DEV_IDS.alfaVarejo, reason: "curto" })),
    ).toBe("BAD_REQUEST");
    expect(await codeOf(admin(SOFIA).impersonation.view({ organizationId: DEV_IDS.alfaVarejo }))).toBe("FORBIDDEN");
    const started = await admin(SOFIA).impersonation.start({
      organizationId: DEV_IDS.alfaVarejo,
      reason: "Chamado 456: não consigo ver as notas",
      minutes: 10,
    });
    expect(new Date(started.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const view = await admin(SOFIA).impersonation.view({ organizationId: DEV_IDS.alfaVarejo });
    expect(view).toMatchObject({
      organization: { name: "Alfa Varejo" },
      reason: "Chamado 456: não consigo ver as notas",
    });
    expect(view.workspaces.map((w) => w.name)).toEqual(["Atendimento", "E-commerce"]);

    const reach = await user(DEV_IDS.ana).tenancy.context();
    expect(reach.organizations.find((o) => o.id === DEV_IDS.alfaVarejo)?.supportAccess?.reason).toBe(
      "Chamado 456: não consigo ver as notas",
    );
    expect(await codeOf(admin(SOFIA).audit.list())).toBe("FORBIDDEN");
    expect((await admin(SERGIO).audit.list())[0]).toMatchObject({
      actorName: "Sofia Suporte",
      action: "support.impersonation_started",
    });
  });
});

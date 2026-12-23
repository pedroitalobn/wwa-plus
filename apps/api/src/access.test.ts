import { ORPCError } from "@orpc/client";
import { contract } from "@wwa/contracts";
import {
  assignFunction,
  createFunction,
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  PERMISSIONS,
  type Permission,
} from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { type PermissionRoute, ROUTE_ACCESS, type RoutePath } from "./access.ts";
import { createApp } from "./app.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const DORA = "00000000-0000-4000-8000-00000000dddd";
const ORG = DEV_IDS.alfaVarejo;
const SOME_ID = "00000000-0000-4000-8000-0000000f0000";

const seed = {
  ...DEV_SEED,
  users: [
    ...DEV_SEED.users,
    { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" },
    { id: DORA, name: "Dora Leitora", email: "dora@alfa.example" },
  ],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO, DORA] } : o)),
};

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const known = new Set([DEV_IDS.ana, DEV_IDS.bruno, CAIO, DORA]);
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint !== null && known.has(hint) ? { userId: hint, via: "dev" } : null;
  },
};

/** Caio só tem Faturamento (members.read); Dora só Viewer (notes.read). Entre os dois, falta qualquer permissão do catálogo. */
async function setup() {
  const store = createMemoryTenancyStore(seed);
  const ana = { userId: DEV_IDS.ana, via: "dev" as const };
  const give = async (userId: string, name: string, role: string) => {
    const fn = await Effect.runPromise(createFunction(store, ana, ORG, { name, roles: [role] }));
    await Effect.runPromise(
      assignFunction(store, ana, ORG, { userId, functionId: fn.id, scope: { type: "organization" } }),
    );
  };
  await give(CAIO, "Faturamento", "system:billing");
  await give(DORA, "Leitura", "system:viewer");
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    web: {
      scraper: {
        scrape: () => Promise.reject(new Error("não deveria raspar")),
        testProxy: () => Promise.reject(new Error("não deveria testar")),
      },
      box: { seal: async (v) => v, open: async (v) => v },
    },
    mcpServer: { protocol: async () => new Response(null), publicUrl: "http://app.test" },
  });
  const as = (selection: WwaSelection) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  return { as };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

type Dynamic = Record<string, Record<string, (input?: unknown) => Promise<unknown>>>;
const call = (client: unknown, route: RoutePath, input: unknown) => {
  const [area, procedure] = route.split(".") as [string, string];
  const fn = (client as Dynamic)[area]?.[procedure];
  if (fn === undefined) throw new Error(`rota sem cliente: ${route}`);
  return fn(input);
};

/** Entrada válida para cada rota com permissão: o pedido passa pelo contrato e para na autorização. */
const SAMPLE: Record<PermissionRoute, unknown> = {
  "organizations.setRequireTwoFactor": { organizationId: ORG, required: true },
  "notes.list": undefined,
  "notes.create": { title: "x" },
  "notes.update": { id: SOME_ID, title: "x" },
  "notes.remove": { id: SOME_ID },
  "audit.list": {},
  "web.scrape": { url: "https://example.com" },
  "proxies.list": undefined,
  "proxies.create": { name: "p", kind: "http", host: "proxy.example", port: 8080 },
  "proxies.remove": { id: SOME_ID },
  "proxies.test": { id: SOME_ID },
  "roles.list": { organizationId: ORG },
  "roles.create": { organizationId: ORG, name: "r", permissions: ["notes.read"] },
  "roles.remove": { organizationId: ORG, id: SOME_ID },
  "functions.list": { organizationId: ORG },
  "functions.create": { organizationId: ORG, name: "f", roles: ["system:viewer"] },
  "functions.remove": { organizationId: ORG, id: SOME_ID },
  "assignments.list": { organizationId: ORG },
  "assignments.create": { organizationId: ORG, userId: CAIO, functionId: SOME_ID, scope: { type: "organization" } },
  "assignments.remove": { organizationId: ORG, id: SOME_ID },
  "members.list": { organizationId: ORG },
  "members.offboard": { organizationId: ORG, userId: SOME_ID },
  "organizations.setVisibilityRule": { organizationId: ORG, rule: "open" },
  "directory.get": { organizationId: ORG },
  "departments.create": { organizationId: ORG, name: "d" },
  "departments.update": { organizationId: ORG, id: SOME_ID, leadMemberId: null },
  "departments.remove": { organizationId: ORG, id: SOME_ID },
  "teams.create": { organizationId: ORG, name: "t", departmentId: SOME_ID },
  "teams.remove": { organizationId: ORG, id: SOME_ID },
  "memberships.add": { organizationId: ORG, teamId: SOME_ID, memberId: SOME_ID },
  "memberships.remove": { organizationId: ORG, id: SOME_ID },
  "billing.get": { organizationId: ORG },
  "billing.checkout": { organizationId: ORG, planKey: "pro" },
  "billing.confirm": { organizationId: ORG, sessionId: "cs_test_x" },
  "apiKeys.list": undefined,
  "apiKeys.create": { name: "k", scopes: ["notes.read"] },
  "apiKeys.revoke": { id: SOME_ID },
  "webhooks.list": undefined,
  "webhooks.create": { url: "https://hooks.example.com/x", events: ["note.created"] },
  "webhooks.remove": { id: SOME_ID },
  "webhooks.redeliver": { id: SOME_ID },
  "agents.list": undefined,
  "agents.create": { name: "A", instructions: "", model: "simulated/scripted" },
  "agents.setReview": { agentId: SOME_ID, reviewDeliveries: true },
  "agents.setProfile": { agentId: SOME_ID, title: "Analista" },
  "agents.setModel": { agentId: SOME_ID, model: "team/quality" },
  "agents.setConnections": { agentId: SOME_ID, connectionIds: [] },
  "agents.draft": { objective: "Responder clientes", answers: {}, locale: "pt-BR" },
  "agents.try": { instructions: "", model: "team/default", area: "vendas", work: "sales", message: "oi" },
  "models.overview": undefined,
  "models.recommend": { area: "vendas", team: "balanced" },
  "models.connect": { vendor: "x", key: "12345678" },
  "models.disconnect": { vendor: "x" },
  "models.setDefaultTeam": { team: "quality" },
  "runs.list": undefined,
  "runs.start": { agentId: SOME_ID, input: "Faça 1 passo" },
  "runs.get": { id: SOME_ID },
  "runs.cancel": { id: SOME_ID },
  "runs.parts": { id: SOME_ID },
  "approvals.list": undefined,
  "approvals.decide": { id: SOME_ID, decision: "approved" },
  "conversations.list": {},
  "conversations.create": { agentId: SOME_ID, title: "T", delivery: "queue" },
  "conversations.get": { id: SOME_ID },
  "conversations.send": { conversationId: SOME_ID, body: "oi" },
  "conversations.editMessage": { id: SOME_ID, body: "oi" },
  "conversations.moveMessage": { id: SOME_ID, direction: "up" },
  "conversations.removeMessage": { id: SOME_ID },
  "conversations.sendNow": { id: SOME_ID },
  "inbox.list": undefined,
  "inbox.take": { id: SOME_ID },
  "inbox.reply": { conversationId: SOME_ID, body: "oi" },
  "inbox.release": { id: SOME_ID },
  "mcp.list": undefined,
  "mcp.catalog": undefined,
  "gallery.list": {},
  "live.team": undefined,
  "artifacts.list": undefined,
  "artifacts.get": { id: SOME_ID },
  "artifacts.comment": { id: SOME_ID, excerpt: "x", body: "y" },
  "artifacts.export": { id: SOME_ID, format: "pdf" },
  "onboarding.get": undefined,
  "miniApps.list": undefined,
  "miniApps.get": { id: SOME_ID },
  "miniApps.call": { id: SOME_ID, capability: "banco", method: "list" },
  "miniApps.publish": { id: SOME_ID, days: 7 },
  "miniApps.approve": { id: SOME_ID },
  "miniApps.decide": { id: SOME_ID, decision: "approve" },
  "onboarding.activate": { areas: ["vendas"] },
  "skills.list": undefined,
  "skills.search": { query: "x" },
  "skills.importLink": { url: "https://example.com/SKILL.md" },
  "skills.importFile": { fileName: "a.md", content: "x" },
  "skills.setAgent": { agentId: SOME_ID, skillId: SOME_ID, enabled: true },
  "skills.remove": { id: SOME_ID },
  "skills.scout": { query: "boleto" },
  "insights.panel": {},
  "insights.setBaseline": { area: "vendas", minutesPerDelivery: 10, hourlyCostUsd: 20 },
  "agenda.get": undefined,
  "agenda.create": { agentId: SOME_ID, task: "x", kind: "daily", atTime: "08:00", timezone: "UTC" },
  "agenda.change": { id: SOME_ID, action: "pause" },
  "agenda.runNow": { id: SOME_ID },
  "conduct.get": { locale: "pt-BR" },
  "conduct.rules": undefined,
  "conduct.compile": { text: "Desconto até 5%", timezone: "UTC" },
  "conduct.save": { version: 0, revision: 0, locale: "pt-BR", rules: [] },
  "conduct.try": { version: 1, revision: 1, locale: "pt-BR", scenarioId: "r1:within", agentId: SOME_ID },
  "conduct.publish": { version: 1, revision: 1, locale: "pt-BR" },
  "workflows.list": undefined,
  "workflows.get": { id: SOME_ID },
  "workflows.create": { objective: "Conferir os pedidos", locale: "pt-BR", timezone: "UTC" },
  "workflows.save": {
    id: SOME_ID,
    version: 1,
    name: "x",
    definition: { trigger: { kind: "manual", text: "x", subject: "x" }, steps: [] },
  },
  "workflows.revert": { id: SOME_ID, version: 2, to: 1 },
  "workflows.simulate": { id: SOME_ID, version: 1, data: "", results: [] },
  "workflows.change": { id: SOME_ID, action: "activate" },
  "workflows.createAddress": { id: SOME_ID },
  "workflows.start": { id: SOME_ID, data: "" },
  "workflows.cancelRun": { runId: SOME_ID },
  "files.list": {},
  "files.get": { id: SOME_ID },
  "files.remove": { id: SOME_ID },
  "brain.get": undefined,
  "brain.page": { id: SOME_ID },
  "brain.ask": { question: "prazo da loja" },
  "brain.addText": { name: "Doc", text: "texto" },
  "brain.addFile": { file: new File(["texto"], "doc.txt") },
  "brain.addPage": { url: "https://example.com" },
  "brain.reread": { id: SOME_ID },
  "brain.remove": { id: SOME_ID },
  "brain.signals": undefined,
  "brain.flag": { problem: "wrong", subject: "Loja Azul", detail: "O prazo mudou." },
  "brain.curate": {},
  "brain.decide": { id: SOME_ID, decision: "accept" },
  "brain.undo": { id: SOME_ID },
  "brain.nightly": { enabled: false, timezone: "America/Sao_Paulo" },
  "map.get": undefined,
  "map.addEntity": { kind: "cliente", name: "X" },
  "map.addLink": { fromId: SOME_ID, relation: "r", toId: SOME_ID },
  "map.decide": { kind: "fact", id: SOME_ID, decision: "accepted" },
  "settings.agentDefaults": undefined,
  "settings.setAgentDefaults": { area: "financas", runBudgetUsd: 1 },
  "settings.setAgentBudget": { agentId: SOME_ID, runBudgetUsd: null },
  "memory.list": {},
  "memory.add": { agentId: SOME_ID, content: "x" },
  "memory.correct": { id: SOME_ID, content: "x" },
  "memory.pin": { id: SOME_ID, pinned: true },
  "memory.remove": { id: SOME_ID },
  "memory.forget": { term: "abc" },
  "tables.list": undefined,
  "tables.create": { name: "t", columns: [{ key: "a", label: "A", type: "text" }] },
  "tables.get": { id: SOME_ID },
  "tables.addColumn": { id: SOME_ID, column: { key: "b", label: "B", type: "text" } },
  "tables.setAccess": { id: SOME_ID, teamId: SOME_ID, access: "read" },
  "tables.insertRow": { id: SOME_ID, values: { a: "x" } },
  "tables.updateRow": { id: SOME_ID, rowId: SOME_ID, values: { a: "x" } },
  "tables.deleteRow": { id: SOME_ID, rowId: SOME_ID },
  "live.tv": undefined,
  "views.doneForMe": undefined,
  "views.myAgents": undefined,
  "views.activity": undefined,
  "attention.list": undefined,
  "attention.seen": { runId: SOME_ID },
  "gallery.item": { slug: "atendente" },
  "gallery.install": { versionId: SOME_ID, name: "A" },
  "gallery.installations": undefined,
  "mcp.connectPersonal": { name: "Meu", url: "https://mcp.example/mcp" },
  "mcp.checkAll": undefined,
  "mcp.connect": { name: "ERP", url: "https://mcp.example/mcp" },
  "mcp.finishAuthorization": { state: `${SOME_ID}.x`, code: "c" },
  "mcp.refresh": { id: SOME_ID },
  "mcp.acceptTool": { id: SOME_ID },
  "clients.approve": { requestId: SOME_ID, access: "read", toolsets: ["guide"], allowCleanup: false, locale: "pt-BR" },
  "clients.list": undefined,
  "clients.revoke": { id: SOME_ID },
  "clients.requests": undefined,
  "clients.decide": { id: SOME_ID, decision: "refused" },
  "emergency.status": undefined,
  "emergency.stop": {},
  "emergency.resume": {},
};

const permissionRoutes = (Object.entries(ROUTE_ACCESS) as [RoutePath, string][]).filter(
  (e): e is [PermissionRoute, Permission] => (PERMISSIONS as readonly string[]).includes(e[1]),
);

describe("roteador: toda rota declara o que exige (spec 004, SC-001)", () => {
  it("cada procedimento do contrato está em ROUTE_ACCESS, e nada além deles", () => {
    const paths = Object.entries(contract).flatMap(([area, procs]) => Object.keys(procs).map((p) => `${area}.${p}`));
    expect(paths.sort()).toEqual(Object.keys(ROUTE_ACCESS).sort());
  });

  it.each(permissionRoutes)(
    "%s recusa membro sem %s (FORBIDDEN) e quem não é membro (NOT_FOUND)",
    async (route, permission) => {
      const { as } = await setup();
      const caller = permission === "members.read" || permission === "billing.manage" ? DORA : CAIO;
      const selection = (devUserId: string): WwaSelection => ({
        devUserId,
        workspaceId: DEV_IDS.atendimento,
        environment: "live",
      });
      expect(await codeOf(call(as(selection(caller)), route, SAMPLE[route]))).toBe("FORBIDDEN");
      expect(await codeOf(call(as(selection(DEV_IDS.bruno)), route, SAMPLE[route]))).toBe("NOT_FOUND");
    },
  );

  it("rotas de identidade exigem identidade", async () => {
    const { as } = await setup();
    expect(await codeOf(as({}).authz.catalog())).toBe("UNAUTHORIZED");
    expect(await codeOf(as({}).authz.me({ organizationId: ORG }))).toBe("UNAUTHORIZED");
  });
});

describe("authz.me e authz.catalog", () => {
  it("devolvem as permissões efetivas e o catálogo", async () => {
    const { as } = await setup();
    const caio = as({ devUserId: CAIO });
    expect(await caio.authz.me({ organizationId: ORG, workspaceId: DEV_IDS.atendimento })).toEqual({
      permissions: ["billing.manage", "members.read"],
    });
    expect((await as({ devUserId: DEV_IDS.ana }).authz.me({ organizationId: ORG })).permissions).toEqual(
      [...PERMISSIONS].sort(),
    );
    expect(await codeOf(as({ devUserId: DEV_IDS.bruno }).authz.me({ organizationId: ORG }))).toBe("NOT_FOUND");
    const catalog = await caio.authz.catalog();
    expect(catalog.permissions).toEqual([...PERMISSIONS]);
    expect(catalog.defaultMemberRole).toBe("operator");
    expect(catalog.systemRoles.find((r) => r.key === "viewer")).toEqual({
      key: "viewer",
      ref: "system:viewer",
      permissions: ["notes.read"],
    });
  });
});

describe("gestão de acesso pela API", () => {
  it("Ana cria role, função e atribuição; Caio passa a ler a auditoria só no Atendimento", async () => {
    const { as } = await setup();
    const ana = as({ devUserId: DEV_IDS.ana });
    const role = await ana.roles.create({ organizationId: ORG, name: "Auditoria", permissions: ["audit.read"] });
    const fn = await ana.functions.create({
      organizationId: ORG,
      name: "Supervisor",
      roles: ["system:operator", role.id],
    });
    const a = await ana.assignments.create({
      organizationId: ORG,
      userId: CAIO,
      functionId: fn.id,
      scope: { type: "workspace", workspaceId: DEV_IDS.atendimento },
    });
    expect(a).toMatchObject({ userId: CAIO, scope: { type: "workspace", workspaceId: DEV_IDS.atendimento } });
    const caioIn = (workspaceId: string) => as({ devUserId: CAIO, workspaceId, environment: "live" });
    expect(await codeOf(caioIn(DEV_IDS.atendimento).audit.list({}))).toBe("OK");
    expect(await codeOf(caioIn(DEV_IDS.ecommerce).audit.list({}))).toBe("FORBIDDEN");
    expect((await ana.members.list({ organizationId: ORG })).map((m) => m.name)).toEqual([
      "Ana Alfa",
      "Caio Colaborador",
      "Dora Leitora",
    ]);
    expect(await codeOf(ana.roles.remove({ organizationId: ORG, id: role.id }))).toBe("CONFLICT");
    await ana.assignments.remove({ organizationId: ORG, id: a.id });
    expect(await codeOf(caioIn(DEV_IDS.atendimento).audit.list({}))).toBe("FORBIDDEN");
  });

  it.each([
    ["permissão fora do formato", "roles.create", { organizationId: ORG, name: "r", permissions: ["TUDO"] }],
    ["permissão fora do catálogo", "roles.create", { organizationId: ORG, name: "r", permissions: ["tudo.liberado"] }],
    ["role de dona numa função", "functions.create", { organizationId: ORG, name: "f", roles: ["system:owner"] }],
    ["função sem roles", "functions.create", { organizationId: ORG, name: "f", roles: [] }],
    [
      "escopo desconhecido",
      "assignments.create",
      { organizationId: ORG, userId: CAIO, functionId: SOME_ID, scope: { type: "x" } },
    ],
  ] as const)("recusa %s com BAD_REQUEST", async (_caso, route, input) => {
    const { as } = await setup();
    expect(await codeOf(call(as({ devUserId: DEV_IDS.ana }), route, input))).toBe("BAD_REQUEST");
  });
});

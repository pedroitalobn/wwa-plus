import {
  activateAreas,
  addEntity,
  addMemory,
  addToTeam,
  advanceWorkflows,
  agenda,
  approveClient,
  approveMiniApp,
  assignFunction,
  attention,
  authorize,
  type CheckoutResult,
  type ClaimedRun,
  type CompanyLookup,
  type ConductRule,
  type ConductView,
  callMiniApp,
  callPublicMiniApp,
  cancelRun,
  cancelWorkflowRun,
  changeRoutine,
  changeRow,
  changeWorkflow,
  commentArtifact,
  conductInForce,
  confirmCheckout,
  createAgent,
  createApiKey,
  createConversation,
  createDepartment,
  createFunction,
  createNote,
  createOrganizationFromCompany,
  createReceiptSigner,
  createRole,
  createRoutine,
  createSimulatedModel,
  createTable,
  createTask,
  createTeam,
  createWebhookEndpoint,
  createWorkflow,
  createWorkflowAddress,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  decideActionRequest,
  decideApproval,
  decideProposal,
  decidePublication,
  deleteDepartment,
  deleteFunction,
  deleteRole,
  deleteTeam,
  deniedOutput,
  denyClient,
  dispatchWebhooks,
  doneForMe,
  executeRun,
  finishActionRequest,
  fireDueRoutines,
  fireDueWorkflows,
  forgetEverywhere,
  getActionRequest,
  getArtifact,
  getBilling,
  getConduct,
  getConversation,
  getDirectory,
  getFile,
  getGalleryItem,
  getMap,
  getMiniApp,
  getOnboarding,
  getRun,
  getTable,
  getWorkflow,
  type HarnessTool,
  handleProviderEvent,
  hmacHex,
  importSkillFile,
  insights,
  installGalleryVersion,
  LeaseLost,
  latestApproved,
  listAccess,
  listAgents,
  listApprovals,
  listArtifacts,
  listClients,
  listFiles,
  listGallery,
  listInbox,
  listMemories,
  listMiniApps,
  listNotes,
  listParts,
  listRuns,
  listSkills,
  listWebhooks,
  listWorkflows,
  liveTeam,
  type ModelProvider,
  markSeen,
  memberActivity,
  myAgents,
  myPermissions,
  offboardMember,
  openPublicMiniApp,
  type PaymentProvider,
  ProxyNameTaken,
  pkceChallenge,
  publishConduct,
  type RunnerDeps,
  type RunQueue,
  readTask,
  receiveWorkflowEvent,
  redeemCode,
  redeemDevice,
  refreshTokens,
  registerClient,
  releaseConversation,
  removeFromTeam,
  removeNote,
  replyAsPerson,
  requestAction,
  requestPublication,
  resolveAuthorizedTenant,
  resumeAgents,
  revokeApiKey,
  revokeClient,
  runOnce,
  type SignedReceipt,
  saveConduct,
  saveWorkflow,
  scrapePage,
  sendMessage,
  sendQueuedNow,
  setAgentBudget,
  setAgentConnections,
  setAgentDefaults,
  setAgentModel,
  setAgentProfile,
  setAgentReview,
  setAgentSkill,
  setRequireTwoFactor,
  setTableAccess,
  sha256Hex,
  simulateWorkflow,
  staffAudit,
  staffImpersonate,
  staffOrganizations,
  staffOrganizationView,
  startAuthorization,
  startCheckout,
  startPairing,
  startRun,
  startWorkflow,
  stopAgents,
  type TenancyStore,
  type TenantContext,
  type TenantTx,
  takeConversation,
  tryConduct,
  unassignFunction,
  updateDepartment,
  verifyReceipt,
  type WorkflowStep,
} from "@wwa/core";
import { loadDevSeed, loadMigrations } from "@wwa/db";
import { Effect } from "effect";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { billingOps } from "./billing.ts";
import { MigrationChangedError, migrate, runSql } from "./migrate.ts";
import { addDevMember, createPostgresTenancy, listDevIdentities, type PostgresTenancy } from "./tenancy.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

/**
 * Testes contra um Postgres real (spec 002, SC-001, SC-002, SC-004). Rodam quando WWA_TEST_DATABASE_URL aponta para um servidor
 * onde o usuário pode criar bancos; cada execução cria e apaga um banco próprio. O CI define a variável (job "banco").
 */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;

describe.skipIf(ADMIN_URL === undefined)("tenancy no Postgres", () => {
  let db: TestDatabase;
  let ownerUrl = "";
  let appUrl = "";
  let tenancy: PostgresTenancy;
  let store: TenancyStore;

  const asApp = async <A>(sql: string, settings: Record<string, string> = {}, args: unknown[] = []) => {
    const client = new pg.Client({ connectionString: appUrl });
    await client.connect();
    try {
      await client.query("begin");
      for (const [k, v] of Object.entries(settings))
        await client.query("select set_config($1, $2, true)", [`wwa.${k}`, v]);
      const r = await client.query(sql, args);
      await client.query("commit");
      return r.rows as A[];
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      await client.end();
    }
  };

  const ctxOf = (userId: string, organizationId: string, workspaceId: string, environment: "live" | "test" = "live") =>
    ({
      userId,
      organizationId,
      workspaceId,
      environment,
      partnerId: DEV_IDS.partner,
      enterpriseId: organizationId === DEV_IDS.betaServicos ? DEV_IDS.beta : DEV_IDS.grupoAlfa,
    }) satisfies TenantContext;

  const CAIO = "00000000-0000-4000-8000-00000000cccc";
  const DUDA = "00000000-0000-4000-8000-00000000dddd";
  const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
    const r = await Effect.runPromise(Effect.result(e));
    return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
  };
  const okOf = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
    const r = await Effect.runPromise(Effect.result(e));
    if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
    return r.success;
  };

  const anaAtendimento = ctxOf(DEV_IDS.ana, DEV_IDS.alfaVarejo, DEV_IDS.atendimento);
  const brunoSuporte = ctxOf(DEV_IDS.bruno, DEV_IDS.betaServicos, DEV_IDS.suporte);

  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
    ({ ownerUrl, appUrl } = db);
    tenancy = createPostgresTenancy(appUrl, { max: 3 });
    store = tenancy.store;
  }, 120_000);

  afterAll(async () => {
    await tenancy?.close();
    await db?.drop();
  });

  describe("migrações e semente", () => {
    it("reaplicar não muda nada e a semente é idempotente", async () => {
      const again = await migrate(ownerUrl, loadMigrations());
      expect(again.applied).toEqual([]);
      await runSql(ownerUrl, loadDevSeed());
      const rows = await asApp<{ n: string }>("select count(*) as n from notes", {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "live",
      });
      expect(rows[0]?.n).toBe("1");
    });
    it("recusa migração aplicada que foi alterada", async () => {
      const [first, ...rest] = loadMigrations();
      if (first === undefined) throw new Error("sem migrações");
      await expect(migrate(ownerUrl, [{ ...first, checksum: "outro" }, ...rest])).rejects.toBeInstanceOf(
        MigrationChangedError,
      );
    });
  });

  describe("cobertura de RLS (SC-002)", () => {
    it("toda tabela com organization_id tem RLS com FORCE, política e papel da aplicação sem bypass nem posse", async () => {
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      const tables = (
        await admin.query<{ table: string; rls: boolean; force: boolean; policies: string; owner_is_app: boolean }>(
          `select c.relname as table, c.relrowsecurity as rls, c.relforcerowsecurity as force,
                  (select count(*) from pg_policies p where p.tablename = c.relname)::text as policies,
                  pg_has_role('wwa_app', c.relowner, 'MEMBER') as owner_is_app
             from pg_class c
             join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
            where c.relkind = 'r'
              and exists (select 1 from information_schema.columns col
                           where col.table_schema = 'public' and col.table_name = c.relname
                             and col.column_name = 'organization_id')
            order by 1`,
        )
      ).rows;
      const role = (
        await admin.query<{ bypass: boolean; super: boolean }>(
          "select rolbypassrls as bypass, rolsuper as super from pg_roles where rolname = 'wwa_test_app'",
        )
      ).rows[0];
      await admin.end();
      expect(tables.map((t) => t.table)).toEqual([
        "agent_connections",
        "agent_conversations",
        "agent_defaults",
        "agent_files",
        "agent_memories",
        "agent_routines",
        "agent_run_events",
        "agent_runs",
        "agent_skills",
        "agents",
        "api_keys",
        "artifact_comments",
        "artifact_versions",
        "artifacts",
        "attention_seen",
        "audit_log",
        "billing_accounts",
        "brain_passages",
        "brain_readings",
        "brain_receipts",
        "brain_settings",
        "brain_sources",
        "client_connections",
        "client_requests",
        "conduct_versions",
        "conversation_messages",
        "credit_ledger",
        "departments",
        "function_assignments",
        "gallery_installations",
        "idempotency_records",
        "impersonation_sessions",
        "job_function_roles",
        "job_functions",
        "knowledge_signals",
        "map_entities",
        "map_facts",
        "map_links",
        "mcp_connections",
        "mcp_tools",
        "members",
        "mini_app_publications",
        "mini_app_records",
        "mini_app_versions",
        "mini_apps",
        "model_connections",
        "notes",
        "org_table_grants",
        "org_table_row_versions",
        "org_table_rows",
        "org_tables",
        "organization_audit_log",
        "organization_members",
        "proxy_profiles",
        "roi_baselines",
        "roles",
        "run_approvals",
        "skills",
        "task_requests",
        "team_memberships",
        "teams",
        "webhook_deliveries",
        "webhook_endpoints",
        "workflow_runs",
        "workflow_versions",
        "workflows",
        "workspaces",
      ]);
      const broken = tables.filter((t) => !t.rls || !t.force || t.policies === "0" || t.owner_is_app);
      expect(broken, "como corrigir: enable + force row level security e uma política (packages/db/AGENTS.md)").toEqual(
        [],
      );
      expect(role).toEqual({ bypass: false, super: false });
    });
  });

  describe("isolamento entre organizações (US1)", () => {
    it("sem contexto o papel da aplicação não vê nem grava nada", async () => {
      expect(await asApp("select * from notes")).toEqual([]);
      expect(await asApp("select * from organizations")).toEqual([]);
      await expect(
        asApp(
          `insert into notes (partner_id, enterprise_id, organization_id, workspace_id, environment, title, created_by)
           values ($1, $2, $3, $4, 'live', 'x', $5)`,
          {},
          [DEV_IDS.partner, DEV_IDS.grupoAlfa, DEV_IDS.alfaVarejo, DEV_IDS.atendimento, DEV_IDS.ana],
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("B não lista, não altera e não apaga o que é de A", async () => {
      const note = await store.inTenant(anaAtendimento, (tx) => tx.insertNote({ title: "Só da Alfa", body: "" }));
      const bList = await store.inTenant(brunoSuporte, (tx) => tx.listNotes(100));
      expect(bList.map((n) => n.id)).not.toContain(note.id);
      expect(await store.inTenant(brunoSuporte, (tx) => tx.updateNote(note.id, { title: "x" }))).toBeNull();
      expect(await store.inTenant(brunoSuporte, (tx) => tx.deleteNote(note.id))).toBe(false);
      const aList = await store.inTenant(anaAtendimento, (tx) => tx.listNotes(100));
      expect(aList.find((n) => n.id === note.id)?.title).toBe("Só da Alfa");
    });

    it("o banco recusa mesmo com o filtro da aplicação esquecido (consulta direta)", async () => {
      const rows = await asApp<{ organization_id: string }>("select organization_id from notes", {
        user_id: DEV_IDS.bruno,
        organization_id: DEV_IDS.betaServicos,
        workspace_id: DEV_IDS.suporte,
        environment: "live",
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((r) => r.organization_id))).toEqual(new Set([DEV_IDS.betaServicos]));
    });

    it("contexto com a organização de A mas pessoa de B não vê nada (exige membresia)", async () => {
      const rows = await asApp("select id from notes", {
        user_id: DEV_IDS.bruno,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "live",
      });
      expect(rows).toEqual([]);
    });

    it("a FK composta recusa hierarquia incoerente", async () => {
      const wrong = { ...anaAtendimento, workspaceId: DEV_IDS.operacoes }; // Operações é da Alfa Logística, não da Alfa Varejo
      await expect(store.inTenant(wrong, (tx) => tx.insertNote({ title: "x", body: "" }))).rejects.toThrow();
    });

    it("o contexto não vaza entre transações na mesma conexão do pool", async () => {
      const single = createPostgresTenancy(appUrl, { max: 1 });
      try {
        await single.store.inTenant(anaAtendimento, (tx) => tx.listNotes(1));
        // mesma conexão, agora como Bruno: nada do contexto da Ana pode sobrar
        expect(await single.store.placement(DEV_IDS.bruno, DEV_IDS.atendimento)).toBeNull();
        expect(await single.store.inTenant(brunoSuporte, (tx) => tx.listNotes(100))).not.toContainEqual(
          expect.objectContaining({ title: "Só da Alfa" }),
        );
      } finally {
        await single.close();
      }
    });
  });

  describe("ambientes (US2)", () => {
    it("o que nasce em test não aparece em live", async () => {
      const test = { ...anaAtendimento, environment: "test" as const };
      const note = await store.inTenant(test, (tx) => tx.insertNote({ title: "Rascunho", body: "" }));
      expect(note.environment).toBe("test");
      const live = await store.inTenant(anaAtendimento, (tx) => tx.listNotes(100));
      expect(live.map((n) => n.id)).not.toContain(note.id);
      expect(live.every((n) => n.environment === "live")).toBe(true);
    });
  });

  describe("alcance (US3)", () => {
    it("Ana vê as duas organizações da Alfa e Bruno só a Beta", async () => {
      const ana = await store.reach(DEV_IDS.ana);
      expect(ana?.organizations.map((o) => o.name)).toEqual(["Alfa Logística", "Alfa Varejo"]);
      expect(ana?.organizations[1]?.workspaces.map((w) => w.name)).toEqual(["Atendimento", "E-commerce"]);
      const bruno = await store.reach(DEV_IDS.bruno);
      expect(bruno?.organizations.map((o) => o.name)).toEqual(["Beta Serviços"]);
    });
    it("workspace de outra organização não tem posição para a pessoa", async () => {
      expect(await store.placement(DEV_IDS.bruno, DEV_IDS.atendimento)).toBeNull();
      expect(await store.placement(DEV_IDS.ana, DEV_IDS.atendimento)).toMatchObject({
        organizationId: DEV_IDS.alfaVarejo,
      });
    });
    it("identidade de desenvolvimento só para pessoas cadastradas", async () => {
      const dev = (id: string) => new Headers({ "x-wwa-dev-user": id });
      expect(await tenancy.devIdentities.resolve(dev(DEV_IDS.ana))).toEqual({ userId: DEV_IDS.ana, via: "dev" });
      expect(await tenancy.devIdentities.resolve(dev("00000000-0000-4000-8000-00000000ffff"))).toBeNull();
      expect(await tenancy.devIdentities.resolve(dev("nao-uuid"))).toBeNull();
      expect(await tenancy.devIdentities.resolve(new Headers())).toBeNull();
      const people = await listDevIdentities(ownerUrl);
      expect(people.map((p) => [p.name, p.organizations])).toEqual([
        ["Ana Alfa", ["Alfa Logística", "Alfa Varejo"]],
        ["Bruno Beta", ["Beta Serviços"]],
        ["Caio Colaborador", ["Alfa Varejo"]],
        ["Duda Atendente", ["Alfa Varejo"]],
        ["Olga Onboarding", []],
        ["Sofia Suporte", []],
        ["Sérgio Super Admin", []],
      ]);
    });
  });

  describe("auditoria (US4)", () => {
    it("grava na mesma transação: se a operação falha, nada fica", async () => {
      const before = await store.inTenant(anaAtendimento, (tx) => tx.listAudit(100));
      await expect(
        store.inTenant(anaAtendimento, async (tx) => {
          await tx.appendAudit({ action: "note.created", targetType: "note", targetId: DEV_IDS.ana });
          throw new Error("falha depois da auditoria");
        }),
      ).rejects.toThrow("falha depois");
      expect(await store.inTenant(anaAtendimento, (tx) => tx.listAudit(100))).toEqual(before);
    });
    it("é só de inserção para a aplicação e isolada por tenant", async () => {
      const settings = {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "live",
      };
      await store.inTenant(anaAtendimento, (tx) =>
        tx.appendAudit({ action: "note.created", targetType: "note", targetId: DEV_IDS.ana }),
      );
      await expect(asApp("update audit_log set action = 'x.y'", settings)).rejects.toThrow(/permission denied/);
      await expect(asApp("delete from audit_log", settings)).rejects.toThrow(/permission denied/);
      expect(await store.inTenant(brunoSuporte, (tx) => tx.listAudit(100))).toEqual([]);
    });
  });

  describe("perfis de proxy (spec 156)", () => {
    // Cofre falso (a cifra real tem teste próprio em providers/secrets/local): aqui importa só que o banco não guarda em claro.
    const box = {
      seal: async (plain: string) => `v1.${Buffer.from(plain).toString("base64url")}`,
      open: async (sealed: string) => Buffer.from(sealed.slice(3), "base64url").toString(),
    };
    const profile = (name: string, isDefault: boolean, credentialsSealed: string | null = null) => ({
      name,
      kind: "http" as const,
      host: "proxy.exemplo.com",
      port: 3128,
      credentialsSealed,
      isDefault,
    });

    it("credenciais ficam cifradas no banco e o perfil é isolado por tenant", async () => {
      const sealed = await box.seal(JSON.stringify({ username: "cliente", password: "senha-do-proxy" }));
      const created = await store.inTenant(anaAtendimento, (tx) =>
        tx.insertProxyProfile(profile("SP fixo", true, sealed)),
      );
      expect(created.hasCredentials).toBe(true);
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      const raw = (
        await admin.query("select credentials_sealed::text as c from proxy_profiles where id = $1", [created.id])
      ).rows[0];
      await admin.end();
      expect(raw?.c).toMatch(/^v1\./);
      expect(raw?.c).not.toContain("senha-do-proxy");
      expect(await store.inTenant(brunoSuporte, (tx) => tx.getProxyProfile(created.id))).toBeNull();
      expect(await store.inTenant(brunoSuporte, (tx) => tx.listProxyProfiles())).toEqual([]);
      const found = await store.inTenant(anaAtendimento, (tx) => tx.getDefaultProxyProfile());
      expect(await box.open(found?.credentialsSealed ?? "")).toContain("senha-do-proxy");
      expect(await store.inTenant(brunoSuporte, (tx) => tx.deleteProxyProfile(created.id))).toBe(false);
    });

    it("um só padrão por workspace e ambiente, e nome repetido é recusado", async () => {
      const ctx = { ...anaAtendimento, environment: "test" as const };
      await store.inTenant(ctx, (tx) => tx.insertProxyProfile(profile("A", true)));
      await store.inTenant(ctx, (tx) => tx.insertProxyProfile(profile("B", true)));
      const listed = await store.inTenant(ctx, (tx) => tx.listProxyProfiles());
      expect(listed.map((p) => [p.name, p.isDefault])).toEqual([
        ["A", false],
        ["B", true],
      ]);
      await expect(store.inTenant(ctx, (tx) => tx.insertProxyProfile(profile("A", false)))).rejects.toBeInstanceOf(
        ProxyNameTaken,
      );
    });

    it("o banco recusa SOCKS5 com credenciais e credencial fora do formato cifrado", async () => {
      const ctx = { ...anaAtendimento, environment: "test" as const };
      await expect(
        store.inTenant(ctx, (tx) => tx.insertProxyProfile({ ...profile("S", false, "v1.a.b"), kind: "socks5" })),
      ).rejects.toThrow();
      await expect(
        store.inTenant(ctx, (tx) => tx.insertProxyProfile(profile("Claro", false, "usuario:senha"))),
      ).rejects.toThrow();
    });
  });

  describe("2FA obrigatório (spec 003)", () => {
    it("só a dona muda a política, fica auditado, e quem não tem 2FA perde o acesso ao workspace", async () => {
      expect(await store.setRequireTwoFactor(DEV_IDS.bruno, DEV_IDS.alfaVarejo, true)).toBeNull();
      expect(await store.setRequireTwoFactor(DEV_IDS.ana, DEV_IDS.alfaLogistica, true)).toBe("ok");
      const blocked = await store.placement(DEV_IDS.ana, DEV_IDS.operacoes);
      expect(blocked).toMatchObject({ requireTwoFactor: true, twoFactorEnabled: false });
      const reach = await store.reach(DEV_IDS.ana);
      expect(reach?.organizations.find((o) => o.id === DEV_IDS.alfaLogistica)).toMatchObject({
        role: "owner",
        requireTwoFactor: true,
      });
      const audit = await asApp<{ action: string }>("select action from organization_audit_log", {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaLogistica,
      });
      expect(audit.map((a) => a.action)).toEqual(["organization.two_factor_required"]);
      expect(await store.setRequireTwoFactor(DEV_IDS.ana, DEV_IDS.alfaLogistica, false)).toBe("ok");
    });

    it("quem muda a política é decidido pela permissão organization.security; no banco, só membro altera", async () => {
      // Spec 004 trocou "só a dona" por authz.can(): membro comum (role padrão operator) recebe Forbidden na aplicação.
      const caio = { userId: CAIO, via: "dev" as const };
      expect(await tagOf(setRequireTwoFactor(store, caio, DEV_IDS.alfaVarejo, true))).toBe("Forbidden");
      expect(
        await tagOf(setRequireTwoFactor(store, { userId: DEV_IDS.bruno, via: "dev" }, DEV_IDS.alfaVarejo, true)),
      ).toBe("NotFound");
      // Não membro não altera a organização nem escrevendo direto no banco com o papel da aplicação.
      const updated = await asApp(
        "update organizations set require_two_factor = true where id = $1 returning id",
        { user_id: DEV_IDS.bruno, organization_id: DEV_IDS.alfaVarejo },
        [DEV_IDS.alfaVarejo],
      );
      expect(updated).toEqual([]);
      const r = await asApp<{ require_two_factor: boolean }>(
        "select require_two_factor from organizations where id = $1",
        { user_id: DEV_IDS.ana },
        [DEV_IDS.alfaVarejo],
      );
      expect(r[0]?.require_two_factor).toBe(false);
    });

    it("a aplicação não lê as tabelas de auth", async () => {
      await expect(asApp("select * from sessions")).rejects.toThrow(/permission denied/);
      await expect(asApp("select * from accounts")).rejects.toThrow(/permission denied/);
      await expect(asApp("select * from two_factors")).rejects.toThrow(/permission denied/);
    });
  });

  describe("visibilidade entre membros (spec 004)", () => {
    it("colegas da mesma organização se veem; de outra organização, não", async () => {
      const anaSees = await asApp<{ name: string }>("select name from users order by name", { user_id: DEV_IDS.ana });
      expect(anaSees.map((u) => u.name)).toEqual(["Ana Alfa", "Caio Colaborador", "Duda Atendente"]);
      const caioSees = await asApp<{ name: string }>("select name from users order by name", { user_id: CAIO });
      expect(caioSees.map((u) => u.name)).toEqual(["Ana Alfa", "Caio Colaborador", "Duda Atendente"]);
      const brunoSees = await asApp<{ name: string }>("select name from users order by name", {
        user_id: DEV_IDS.bruno,
      });
      expect(brunoSees.map((u) => u.name)).toEqual(["Bruno Beta"]);
      const members = await asApp<{ user_id: string }>(
        "select user_id from organization_members where organization_id = $1 order by user_id",
        { user_id: CAIO },
        [DEV_IDS.alfaVarejo],
      );
      expect(members.map((m) => m.user_id)).toEqual([DEV_IDS.ana, CAIO, DUDA]);
      expect(
        await asApp("select user_id from organization_members where organization_id = $1", { user_id: CAIO }, [
          DEV_IDS.alfaLogistica,
        ]),
      ).toEqual([]);
    });
  });
  describe("funções, roles e atribuições (spec 004)", () => {
    const ana = { userId: DEV_IDS.ana, via: "dev" as const };
    const caio = { userId: CAIO, via: "dev" as const };
    const bruno = { userId: DEV_IDS.bruno, via: "dev" as const };
    const org = DEV_IDS.alfaVarejo;
    const atendimento = { organizationId: org, workspaceId: DEV_IDS.atendimento };
    const ecommerce = { organizationId: org, workspaceId: DEV_IDS.ecommerce };

    it("Supervisor no Atendimento lê a auditoria lá e não no E-commerce; remover a atribuição tira na hora", async () => {
      expect(await okOf(myPermissions(store, caio, atendimento))).toEqual([
        "agents.run",
        "notes.read",
        "notes.write",
        "web.scrape",
      ]);
      const role = await okOf(createRole(store, ana, org, { name: "Ler auditoria", permissions: ["audit.read"] }));
      const fn = await okOf(
        createFunction(store, ana, org, { name: "Supervisor", roles: ["system:operator", role.id] }),
      );
      const assignment = await okOf(
        assignFunction(store, ana, org, {
          userId: CAIO,
          functionId: fn.id,
          scope: { type: "workspace", workspaceId: DEV_IDS.atendimento },
        }),
      );
      expect(await tagOf(authorize(store, caio, "audit.read", atendimento))).toBe("Success");
      expect(await tagOf(authorize(store, caio, "audit.read", ecommerce))).toBe("Forbidden");
      // Com uma atribuição só no Atendimento, o role padrão deixa de valer no E-commerce (R2 da spec).
      expect(await okOf(myPermissions(store, caio, ecommerce))).toEqual([]);

      const access = await okOf(listAccess(store, ana, org));
      expect(access.functions).toEqual([{ id: fn.id, name: "Supervisor", roles: ["system:operator", role.id] }]);
      expect(access.assignments.map((a) => [a.userId, a.scope])).toEqual([
        [CAIO, { type: "workspace", workspaceId: DEV_IDS.atendimento }],
      ]);
      expect(access.members.map((m) => [m.name, m.isOwner])).toEqual([
        ["Ana Alfa", true],
        ["Caio Colaborador", false],
        ["Duda Atendente", false],
      ]);

      expect(await tagOf(deleteRole(store, ana, org, role.id))).toBe("Conflict");
      await okOf(unassignFunction(store, ana, org, assignment.id));
      expect(await tagOf(authorize(store, caio, "audit.read", atendimento))).toBe("Forbidden");
      await okOf(deleteFunction(store, ana, org, fn.id));
      await okOf(deleteRole(store, ana, org, role.id));

      const audit = await asApp<{ action: string }>(
        "select action from organization_audit_log where action like 'access.%' order by at, id",
        { user_id: DEV_IDS.ana, organization_id: org },
      );
      expect(audit.map((a) => a.action)).toEqual([
        "access.role_created",
        "access.function_created",
        "access.function_assigned",
        "access.function_unassigned",
        "access.function_deleted",
        "access.role_deleted",
      ]);
    });

    it("membro sem access.manage não administra; não membro nem enxerga; nome repetido dá Conflict", async () => {
      expect(await tagOf(createRole(store, caio, org, { name: "X", permissions: ["notes.read"] }))).toBe("Forbidden");
      expect(await tagOf(listAccess(store, bruno, org))).toBe("NotFound");
      const role = await okOf(createRole(store, ana, org, { name: "Único", permissions: ["notes.read"] }));
      expect(await tagOf(createRole(store, ana, org, { name: "Único", permissions: ["notes.read"] }))).toBe("Conflict");
      const fn = await okOf(createFunction(store, ana, org, { name: "Leitor", roles: [role.id] }));
      expect(await tagOf(createFunction(store, ana, org, { name: "Leitor", roles: ["system:viewer"] }))).toBe(
        "Conflict",
      );
      // Role de outra organização não entra numa função daqui; pessoa de fora não recebe atribuição.
      const beta = await okOf(
        createRole(store, bruno, DEV_IDS.betaServicos, { name: "Beta", permissions: ["notes.read"] }),
      );
      expect(await tagOf(createFunction(store, ana, org, { name: "Mista", roles: [beta.id] }))).toBe("NotFound");
      expect(
        await tagOf(
          assignFunction(store, ana, org, {
            userId: DEV_IDS.bruno,
            functionId: fn.id,
            scope: { type: "organization" },
          }),
        ),
      ).toBe("NotFound");
      expect(
        await tagOf(
          assignFunction(store, ana, org, {
            userId: CAIO,
            functionId: fn.id,
            scope: { type: "workspace", workspaceId: DEV_IDS.suporte },
          }),
        ),
      ).toBe("NotFound");
      await okOf(deleteFunction(store, ana, org, fn.id));
      await okOf(deleteRole(store, ana, org, role.id));
      await okOf(deleteRole(store, bruno, DEV_IDS.betaServicos, beta.id));
    });

    it("o RLS isola roles e funções entre organizações, mesmo escrevendo direto com o papel da aplicação", async () => {
      const role = await okOf(createRole(store, ana, org, { name: "Isolado", permissions: ["notes.read"] }));
      try {
        expect(
          await asApp("select id from roles", { user_id: DEV_IDS.bruno, organization_id: DEV_IDS.betaServicos }),
        ).toEqual([]);
        await expect(
          asApp(
            `insert into roles (partner_id, enterprise_id, organization_id, name, permissions)
             values ($1, $2, $3, 'Invasor', '{notes.read}')`,
            { user_id: DEV_IDS.bruno, organization_id: org },
            [DEV_IDS.partner, DEV_IDS.grupoAlfa, org],
          ),
        ).rejects.toThrow(/row-level security/);
        expect(
          await asApp(
            "delete from roles where id = $1 returning id",
            { user_id: DEV_IDS.bruno, organization_id: org },
            [role.id],
          ),
        ).toEqual([]);
      } finally {
        await okOf(deleteRole(store, ana, org, role.id));
      }
    });
  });
  describe("diretório, times e régua de visibilidade (spec 133)", () => {
    const ana = { userId: DEV_IDS.ana, via: "dev" as const };
    const org = DEV_IDS.alfaVarejo;
    const ctx = (userId: string) =>
      okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "notes.read"));
    const titles = async (userId: string) => (await okOf(listNotes(store, await ctx(userId)))).map((n) => n.title);
    const memberId = async (userId: string) =>
      (await okOf(getDirectory(store, ana, org))).members.find((m) => m.userId === userId)?.id ?? "";

    it("toda pessoa da organização está no diretório; entrar e sair da organização mantém o diretório em dia", async () => {
      const dir = await okOf(getDirectory(store, ana, org));
      expect(dir.members.map((m) => [m.name, m.kind])).toEqual([
        ["Ana Alfa", "person"],
        ["Caio Colaborador", "person"],
        ["Duda Atendente", "person"],
      ]);
      expect(dir.visibilityRule).toBe("team");
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await admin.query("insert into organization_members (organization_id, user_id) values ($1, $2)", [
          DEV_IDS.alfaLogistica,
          CAIO,
        ]);
        const count = async () =>
          (
            await admin.query("select 1 from members where organization_id = $1 and user_id = $2", [
              DEV_IDS.alfaLogistica,
              CAIO,
            ])
          ).rowCount;
        expect(await count()).toBe(1);
        await admin.query("delete from organization_members where organization_id = $1 and user_id = $2", [
          DEV_IDS.alfaLogistica,
          CAIO,
        ]);
        expect(await count()).toBe(0);
      } finally {
        await admin.end();
      }
    });

    it("o banco aplica a régua: colega sem time não vê nem lendo direto; no mesmo time vê; líder do departamento acima vê", async () => {
      const stamp = `Régua ${Date.now()}`;
      const note = await okOf(createNote(store, await ctx(CAIO), { title: stamp, body: "" }));
      expect(await titles(DUDA)).not.toContain(stamp);
      expect(await tagOf(removeNote(store, await ctx(DUDA), note.id))).toBe("NotFound");
      const direct = await asApp<{ title: string }>(
        "select title from notes where id = $1",
        { user_id: DUDA, organization_id: org, workspace_id: DEV_IDS.atendimento, environment: "test" },
        [note.id],
      );
      expect(direct).toEqual([]);
      // A dona vê por visibility.all; sem o sinal da aplicação, nem ela (a régua é do banco).
      expect(await titles(DEV_IDS.ana)).toContain(stamp);
      const anaRaw = await store.inTenant({ ...(await ctx(DEV_IDS.ana)), seesAll: false }, (tx) => tx.listNotes(100));
      expect(anaRaw.map((n) => n.title)).not.toContain(stamp);

      const comercial = await okOf(createDepartment(store, ana, org, { name: `Comercial ${stamp}`, parentId: null }));
      const inside = await okOf(createDepartment(store, ana, org, { name: "Inside Sales", parentId: comercial.id }));
      const team = await okOf(createTeam(store, ana, org, { name: "Vendas SP", departmentId: inside.id }));
      await okOf(addToTeam(store, ana, org, { teamId: team.id, memberId: await memberId(CAIO), role: "member" }));
      const duda = await okOf(
        addToTeam(store, ana, org, { teamId: team.id, memberId: await memberId(DUDA), role: "lead" }),
      );
      expect(await titles(DUDA)).toContain(stamp);
      await okOf(removeFromTeam(store, ana, org, duda.id));
      expect(await titles(DUDA)).not.toContain(stamp);
      await okOf(updateDepartment(store, ana, org, { id: comercial.id, leadMemberId: await memberId(DUDA) }));
      expect(await titles(DUDA)).toContain(stamp);

      // Ciclo e departamento em uso são recusados; limpeza.
      expect(await tagOf(updateDepartment(store, ana, org, { id: comercial.id, parentId: inside.id }))).toBe(
        "InvalidInput",
      );
      expect(await tagOf(deleteDepartment(store, ana, org, comercial.id))).toBe("Conflict");
      await okOf(updateDepartment(store, ana, org, { id: comercial.id, leadMemberId: null }));
      await okOf(deleteTeam(store, ana, org, team.id));
      await okOf(deleteDepartment(store, ana, org, inside.id));
      await okOf(deleteDepartment(store, ana, org, comercial.id));
      await okOf(removeNote(store, await ctx(CAIO), note.id));
    });

    it("mudanças de pai simultâneas não fecham ciclo (a segunda espera a primeira e é recusada)", async () => {
      // Com B abaixo de C: uma transação põe A abaixo de B enquanto outra põe C abaixo de A (A → B → C → A). Os locks de linha das FKs
      // não bastam aqui (a checagem de ciclo da segunda roda antes de ela esperar); o lock da organização no gatilho serializa.
      const stamp = Date.now();
      const c = await okOf(createDepartment(store, ana, org, { name: `C ${stamp}`, parentId: null }));
      const b = await okOf(createDepartment(store, ana, org, { name: `B ${stamp}`, parentId: c.id }));
      const a = await okOf(createDepartment(store, ana, org, { name: `A ${stamp}`, parentId: null }));
      const open = async () => {
        const client = new pg.Client({ connectionString: appUrl });
        await client.connect();
        await client.query("begin");
        await client.query("select set_config('wwa.user_id', $1, true), set_config('wwa.organization_id', $2, true)", [
          DEV_IDS.ana,
          org,
        ]);
        return client;
      };
      const first = await open();
      const second = await open();
      try {
        await first.query("update departments set parent_id = $2 where id = $1", [a.id, b.id]);
        // O resultado é capturado na hora: a recusa pode chegar logo depois do commit, antes de o teste olhar.
        const racing = second.query("update departments set parent_id = $2 where id = $1", [c.id, a.id]).then(
          () => null,
          (error: unknown) => error,
        );
        await new Promise((resolve) => setTimeout(resolve, 200));
        await first.query("commit");
        expect(String(await racing)).toMatch(/departamento em ciclo/);
        await second.query("rollback");
      } finally {
        await first.end();
        await second.end();
      }
      const dir = await okOf(getDirectory(store, ana, org));
      expect(dir.departments.find((d) => d.id === c.id)?.parentId).toBeNull();
      await okOf(updateDepartment(store, ana, org, { id: a.id, parentId: null }));
      await okOf(deleteDepartment(store, ana, org, a.id));
      await okOf(deleteDepartment(store, ana, org, b.id));
      await okOf(deleteDepartment(store, ana, org, c.id));
    });

    it("agente precisa de responsável e não lidera; outra organização não lê nem escreve", async () => {
      const settings = { user_id: DEV_IDS.ana, organization_id: org };
      const insertAgent = (responsible: string | null) =>
        asApp<{ id: string }>(
          `insert into members (partner_id, enterprise_id, organization_id, kind, name, responsible_user_id)
           values ($1, $2, $3, 'agent', 'Agente de Cobrança', $4) returning id`,
          settings,
          [DEV_IDS.partner, DEV_IDS.grupoAlfa, org, responsible],
        );
      await expect(insertAgent(null)).rejects.toThrow(/check constraint/);
      const [agent] = await insertAgent(DEV_IDS.ana);
      const dept = await okOf(createDepartment(store, ana, org, { name: `Serviços ${Date.now()}`, parentId: null }));
      const team = await okOf(createTeam(store, ana, org, { name: "Cobrança", departmentId: dept.id }));
      try {
        expect(
          await tagOf(addToTeam(store, ana, org, { teamId: team.id, memberId: agent?.id ?? "", role: "lead" })),
        ).toBe("InvalidInput");
        // Nem mentindo o tipo no banco: a FK (membro, tipo) recusa.
        await expect(
          asApp(
            "insert into team_memberships (organization_id, team_id, member_id, member_kind, role) values ($1, $2, $3, 'person', 'lead')",
            settings,
            [org, team.id, agent?.id],
          ),
        ).rejects.toThrow(/foreign key/);
        await okOf(addToTeam(store, ana, org, { teamId: team.id, memberId: agent?.id ?? "", role: "member" }));
        expect(await tagOf(getDirectory(store, { userId: DEV_IDS.bruno, via: "dev" }, org))).toBe("NotFound");
        expect(
          await asApp("select id from departments", { user_id: DEV_IDS.bruno, organization_id: DEV_IDS.betaServicos }),
        ).toEqual([]);
        await expect(
          asApp(
            "insert into departments (partner_id, enterprise_id, organization_id, name) values ($1, $2, $3, 'Invasor')",
            { user_id: DEV_IDS.bruno, organization_id: org },
            [DEV_IDS.partner, DEV_IDS.grupoAlfa, org],
          ),
        ).rejects.toThrow(/row-level security/);
      } finally {
        await okOf(deleteTeam(store, ana, org, team.id));
        await okOf(deleteDepartment(store, ana, org, dept.id));
        await asApp("delete from members where id = $1", settings, [agent?.id]);
      }
    });
  });
  describe("cobrança e créditos (spec 005)", () => {
    const ana = { userId: DEV_IDS.ana, via: "dev" as const };
    const org = DEV_IDS.alfaVarejo;
    const scraper = {
      scrape: async ({ url }: { url: string }) => ({
        url,
        finalUrl: url,
        status: 200,
        title: "t",
        markdown: "m",
        truncated: false,
        links: { internal: [], external: [] },
        durationMs: 1,
      }),
      testProxy: async () => ({ status: 200, durationMs: 1, sample: "" }),
    };
    const box = { seal: async (v: string) => v, open: async (v: string) => v };
    const scrape = async (userId: string) =>
      tagOf(
        scrapePage(
          { store, scraper, box },
          await okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "web.scrape")),
          { url: "https://example.com", proxyProfileId: null, timeoutMs: 5000 },
        ),
      );

    it("a organização ganha a conta Free na primeira leitura; raspar debita; sem saldo, recusa (débitos simultâneos em fila)", async () => {
      const first = await okOf(getBilling(store, ana, org));
      expect(first.account).toMatchObject({ planKey: "free", holderUserId: DEV_IDS.ana });
      const before = first.balance;
      expect(await scrape(CAIO)).toBe("Success");
      const after = await okOf(getBilling(store, ana, org));
      expect(after.balance).toBe(before - 1);
      expect(after.ledger[0]).toMatchObject({ kind: "consume", amount: -1, reason: "web.scrape", actorId: CAIO });

      // Deixa 1 crédito (ajuste pelo dono) e dispara três raspagens ao mesmo tempo: só uma passa.
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        const acc = (
          await admin.query<{ id: string; cycle_start: Date }>(
            "select id, cycle_start from billing_accounts where organization_id = $1",
            [org],
          )
        ).rows[0];
        await admin.query(
          `insert into credit_ledger (organization_id, account_id, cycle_start, kind, amount, reason, reference)
           values ($1, $2, $3, 'adjust', $4, 'teste', $5)`,
          [org, acc?.id, acc?.cycle_start, 1 - after.balance, `teste:${Date.now()}`],
        );
      } finally {
        await admin.end();
      }
      // Dois débitos disputando o último crédito: o segundo espera o primeiro (a conta é travada) e é recusado.
      const open = async () => {
        const client = new pg.Client({ connectionString: appUrl });
        await client.connect();
        await client.query("begin");
        await client.query("select set_config('wwa.user_id', $1, true), set_config('wwa.organization_id', $2, true)", [
          CAIO,
          org,
        ]);
        return client;
      };
      const one = await open();
      const two = await open();
      const charge = (client: pg.Client, ref: string) =>
        billingOps(client as unknown as pg.PoolClient, org).charge({
          resource: "web.scrape",
          units: 1,
          reference: ref,
          actorId: CAIO,
          workspaceId: DEV_IDS.atendimento,
        });
      try {
        expect(await charge(one, `corrida:${Date.now()}:1`)).toBe("ok");
        const racing = charge(two, `corrida:${Date.now()}:2`);
        await new Promise((resolve) => setTimeout(resolve, 200));
        await one.query("commit");
        expect(await racing).toBe("exhausted");
        await two.query("commit");
      } finally {
        await one.end();
        await two.end();
      }
      expect((await okOf(getBilling(store, ana, org))).balance).toBe(0);
      expect(await scrape(DUDA)).toBe("CreditsExhausted");
    });

    it("ledger imutável para a aplicação; outra organização não lê a cobrança", async () => {
      const settings = { user_id: DEV_IDS.ana, organization_id: org };
      await expect(asApp("update credit_ledger set amount = 1000", settings)).rejects.toThrow(/permission denied/);
      await expect(asApp("delete from credit_ledger", settings)).rejects.toThrow(/permission denied/);
      expect(
        await asApp("select id from billing_accounts where organization_id = $1", { user_id: DEV_IDS.bruno }, [org]),
      ).toEqual([]);
      expect(await asApp("select id from credit_ledger", { user_id: DEV_IDS.bruno })).toEqual([]);
    });

    it("assinar o Pro aplica plano, titular e créditos uma vez só, mesmo com retorno e aviso da mesma fatura", async () => {
      const start = new Date("2026-12-01T00:00:00Z");
      const end = new Date("2027-01-01T00:00:00Z");
      const meta = { organizationId: DEV_IDS.alfaLogistica, planKey: "pro", holderUserId: DEV_IDS.ana };
      const paid: CheckoutResult = {
        status: "paid",
        metadata: meta,
        customerId: "cus_t",
        subscriptionId: "sub_t",
        cycleStart: start,
        cycleEnd: end,
      };
      const provider: PaymentProvider = {
        id: "simulated",
        createCheckout: async () => ({ sessionId: "cs_t", url: "https://pay.test/cs_t" }),
        getCheckout: async (id) => (id === "cs_t" ? paid : null),
        parseEvent: async (_raw, sig) =>
          sig === "ok"
            ? {
                id: "evt_t",
                type: "renewed",
                metadata: meta,
                customerId: "cus_t",
                subscriptionId: "sub_t",
                cycleStart: start,
                cycleEnd: end,
              }
            : null,
      };
      const logistica = DEV_IDS.alfaLogistica;
      await okOf(
        startCheckout(store, provider, ana, logistica, {
          planKey: "pro",
          holderEmail: "ana@alfa.example",
          successUrl: "https://app/ok",
          cancelUrl: "https://app/no",
        }),
      );
      expect(await okOf(confirmCheckout(store, provider, ana, logistica, "cs_t"))).toEqual({
        status: "paid",
        applied: true,
      });
      expect(await okOf(handleProviderEvent(store, provider, "{}", "ok"))).toBe("applied");
      expect(await okOf(confirmCheckout(store, provider, ana, logistica, "cs_t"))).toEqual({
        status: "paid",
        applied: false,
      });
      expect(await okOf(handleProviderEvent(store, provider, "{}", "forjada"))).toBe("invalid");
      const view = await okOf(getBilling(store, ana, logistica));
      expect(view.account).toMatchObject({ planKey: "pro", provider: "simulated", status: "active" });
      expect(view.account.cycleStart.toISOString()).toBe(start.toISOString());
      expect(view.balance).toBe(2000);
      expect(view.ledger.filter((e) => e.kind === "grant" && e.amount === 2000)).toHaveLength(1);
      expect(await tagOf(confirmCheckout(store, provider, ana, org, "cs_t"))).toBe("NotFound"); // checkout de outra organização
    });
  });
  describe("chaves de API e idempotência (spec 007)", () => {
    it("a chave guarda só o hash, fica presa ao workspace e ambiente, e revogar ou sair da organização a desliga", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(store, { userId: CAIO, via: "dev" }, DEV_IDS.atendimento, "test", "notes.read"),
      );
      const { key, secret } = await okOf(createApiKey(store, ctx, { name: "Integração", scopes: ["notes.read"] }));
      expect(secret).toMatch(/^wwa_test_[0-9A-Za-z]{43}$/);
      expect(key.prefix).toBe(secret.slice(0, 16));
      const raw = await asApp<{ secret_hash: string }>(
        "select secret_hash from api_keys where id = $1",
        { user_id: CAIO, organization_id: DEV_IDS.alfaVarejo, workspace_id: DEV_IDS.atendimento, environment: "test" },
        [key.id],
      );
      expect(raw[0]?.secret_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(raw[0]?.secret_hash).not.toContain(secret);
      expect(await store.resolveApiKey(secret)).toEqual({
        id: key.id,
        userId: CAIO,
        organizationId: DEV_IDS.alfaVarejo,
        workspaceId: DEV_IDS.atendimento,
        environment: "test",
        scopes: ["notes.read"],
      });
      // Um caractere diferente no fim (trocar sempre por "x" falhava quando o segredo já terminava em "x").
      expect(await store.resolveApiKey(`${secret.slice(0, -1)}${secret.endsWith("x") ? "y" : "x"}`)).toBeNull();
      // O ambiente live do mesmo workspace não vê a chave.
      expect(
        await asApp("select id from api_keys", {
          user_id: CAIO,
          organization_id: DEV_IDS.alfaVarejo,
          workspace_id: DEV_IDS.atendimento,
          environment: "live",
        }),
      ).toEqual([]);

      const second = await okOf(createApiKey(store, ctx, { name: "Outra", scopes: ["notes.read"] }));
      await okOf(revokeApiKey(store, ctx, second.key.id));
      expect(await store.resolveApiKey(second.secret)).toBeNull();

      // Quem criou sai da organização: a chave para de funcionar.
      const EVA = "00000000-0000-4000-8000-00000000eeee";
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await admin.query("insert into users (id, email, name) values ($1, 'eva@alfa.example', 'Eva Temporária')", [
          EVA,
        ]);
        await admin.query("insert into organization_members (organization_id, user_id) values ($1, $2)", [
          DEV_IDS.alfaVarejo,
          EVA,
        ]);
        const evaCtx = await okOf(
          resolveAuthorizedTenant(store, { userId: EVA, via: "dev" }, DEV_IDS.atendimento, "test", "notes.read"),
        );
        const eva = await okOf(createApiKey(store, evaCtx, { name: "Da Eva", scopes: ["notes.read"] }));
        expect((await store.resolveApiKey(eva.secret))?.userId).toBe(EVA);
        await admin.query("delete from organization_members where user_id = $1", [EVA]);
        expect(await store.resolveApiKey(eva.secret)).toBeNull();
      } finally {
        await admin.query("delete from organization_members where user_id = $1", [EVA]);
        await admin.query("delete from users where id = $1", [EVA]);
        await admin.end();
      }
    });

    it("idempotência: nova, repetida devolve a resposta, corpo diferente é conflito, em andamento também", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.write"),
      );
      const { key } = await okOf(createApiKey(store, ctx, { name: "Idem", scopes: ["notes.write"] }));
      const hashA = "a".repeat(64);
      const hashB = "b".repeat(64);
      const begin = (k: string, h: string) =>
        store.inTenant(ctx, (tx) => tx.idempotencyBegin({ apiKeyId: key.id, key: k, requestHash: h }));
      expect(await begin("k1", hashA)).toEqual({ state: "new" });
      expect(await begin("k1", hashA)).toEqual({ state: "pending" });
      expect(await begin("k1", hashB)).toEqual({ state: "conflict" });
      await store.inTenant(ctx, (tx) =>
        tx.idempotencyFinish({ apiKeyId: key.id, key: "k1", status: 201, body: { id: "n1" } }),
      );
      expect(await begin("k1", hashA)).toEqual({ state: "replay", status: 201, body: { id: "n1" } });
      expect(await begin("k2", hashA)).toEqual({ state: "new" });
      await store.inTenant(ctx, (tx) => tx.idempotencyAbandon({ apiKeyId: key.id, key: "k2" }));
      expect(await begin("k2", hashA)).toEqual({ state: "new" });
    });
  });
  describe("webhooks assinados (spec 007)", () => {
    const box = {
      seal: async (v: string) => `v1.${Buffer.from(v).toString("base64url")}.selo`,
      open: async (v: string) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
    };

    it("o evento entra na fila na mesma transação da anotação; o despachante assina, entrega e registra; falha espera", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.write"),
      );
      const { secret } = await okOf(
        createWebhookEndpoint({ store, box, allowInternal: false }, ctx, {
          url: "https://hooks.example.com/wwa",
          events: ["note.created"],
        }),
      );
      // Transação que falha depois de criar a anotação: nem a anotação nem a entrega ficam.
      await expect(
        store.inTenant(ctx, async (tx) => {
          const n = await tx.insertNote({ title: "Desfeita", body: "" });
          await tx.enqueueWebhookEvent({ type: "note.created", data: n });
          throw new Error("falhou depois");
        }),
      ).rejects.toThrow();
      const note = await okOf(createNote(store, ctx, { title: "Com webhook", body: "" }));
      const sent: { body: string; signature: string }[] = [];
      let reply = 500;
      const sender = {
        send: async (i: { body: string; headers: Readonly<Record<string, string>> }) => {
          sent.push({ body: i.body, signature: i.headers["wwa-signature"] ?? "" });
          return { status: reply };
        },
      };
      expect(await dispatchWebhooks({ queue: store.webhooks, box, sender })).toBe(1);
      expect(await dispatchWebhooks({ queue: store.webhooks, box, sender })).toBe(0); // espera 1 min
      const body = JSON.parse(sent[0]?.body ?? "{}") as { type: string; data: { id: string } };
      expect(body).toMatchObject({ type: "note.created", data: { id: note.id } });
      const [t, v1] = (sent[0]?.signature ?? "").split(",").map((p) => p.split("=")[1]);
      expect(v1).toBe(await hmacHex(secret, `${t}.${sent[0]?.body}`));
      let view = await okOf(listWebhooks(store, ctx));
      expect(view.deliveries[0]).toMatchObject({ status: "pending", attempts: 1, lastStatusCode: 500 });

      // Reenvio manual e entrega.
      reply = 200;
      await store.inTenant(ctx, (tx) => tx.redeliverWebhook(view.deliveries[0]?.id ?? ""));
      expect(await dispatchWebhooks({ queue: store.webhooks, box, sender })).toBe(1);
      view = await okOf(listWebhooks(store, ctx));
      expect(view.deliveries[0]).toMatchObject({ status: "delivered", attempts: 2, lastStatusCode: 200 });
      expect(view.deliveries.filter((d) => d.eventType === "note.created")).toHaveLength(1);

      // Outra organização não vê endpoints nem entregas.
      expect(
        await asApp("select id from webhook_deliveries", {
          user_id: DEV_IDS.bruno,
          organization_id: DEV_IDS.betaServicos,
          workspace_id: DEV_IDS.suporte,
          environment: "test",
        }),
      ).toEqual([]);
    });
  });
  describe("backoffice (spec 008)", () => {
    const SOFIA = { userId: "00000000-0000-4000-8000-0000000005f1", via: "dev" as const };
    const SERGIO = { userId: "00000000-0000-4000-8000-0000000005f2", via: "dev" as const };
    const ana = { userId: DEV_IDS.ana, via: "dev" as const };

    it("só staff lista organizações de todos os clientes, nem chamando a função do banco direto", async () => {
      const all = await okOf(staffOrganizations(store, SOFIA, ""));
      expect(all.map((o) => o.name)).toEqual(["Alfa Logística", "Alfa Varejo", "Beta Serviços"]);
      expect(all.find((o) => o.name === "Alfa Varejo")).toMatchObject({
        enterpriseName: "Grupo Alfa",
        people: 3,
        workspaces: 2,
      });
      expect((await okOf(staffOrganizations(store, SOFIA, "beta"))).map((o) => o.name)).toEqual(["Beta Serviços"]);
      expect(await tagOf(staffOrganizations(store, ana, ""))).toBe("Forbidden");
      await expect(asApp("select * from wwa_staff_organizations('')", { user_id: DEV_IDS.ana })).rejects.toThrow(
        /staff sem permissão/,
      );
      await expect(asApp("select * from staff_audit_log", { user_id: SOFIA.userId })).rejects.toThrow(
        /permission denied/,
      );
    });

    it("impersonação: motivo e prazo, visão de leitura, registro no staff e na organização, aviso ao cliente", async () => {
      expect(await tagOf(staffOrganizationView(store, SOFIA, DEV_IDS.alfaLogistica))).toBe("Forbidden"); // sem sessão
      expect(
        await tagOf(
          staffImpersonate(store, SOFIA, { organizationId: DEV_IDS.alfaLogistica, reason: "curto", minutes: 15 }),
        ),
      ).toBe("InvalidInput");
      expect(
        await tagOf(
          staffImpersonate(store, SOFIA, {
            organizationId: DEV_IDS.alfaLogistica,
            reason: "Chamado 123: erro ao criar nota",
            minutes: 90,
          }),
        ),
      ).toBe("InvalidInput");
      expect(
        await tagOf(
          staffImpersonate(store, ana, {
            organizationId: DEV_IDS.alfaLogistica,
            reason: "Quero ver os dados",
            minutes: 15,
          }),
        ),
      ).toBe("Forbidden");
      await okOf(
        staffImpersonate(store, SOFIA, {
          organizationId: DEV_IDS.alfaLogistica,
          reason: "Chamado 123: erro ao criar nota",
          minutes: 15,
        }),
      );
      const view = await okOf(staffOrganizationView(store, SOFIA, DEV_IDS.alfaLogistica));
      expect(view.organization).toMatchObject({ name: "Alfa Logística", enterprise: "Grupo Alfa" });
      expect(view.workspaces.map((w) => w.name)).toEqual(["Operações"]);
      expect(view.people).toEqual([{ name: "Ana Alfa", email: "ana@alfa.example", role: "owner" }]);
      expect(view.audit[0]?.action).toBe("support.impersonation_started");

      // O cliente vê o registro na auditoria da organização e o aviso no contexto.
      const orgAudit = await asApp<{ action: string; data: { reason: string } }>(
        "select action, data from organization_audit_log where action = 'support.impersonation_started'",
        { user_id: DEV_IDS.ana, organization_id: DEV_IDS.alfaLogistica },
      );
      expect(orgAudit[0]?.data.reason).toBe("Chamado 123: erro ao criar nota");
      const reach = await store.reach(DEV_IDS.ana);
      expect(reach?.organizations.find((o) => o.id === DEV_IDS.alfaLogistica)?.supportAccess?.reason).toBe(
        "Chamado 123: erro ao criar nota",
      );
      expect(reach?.organizations.find((o) => o.id === DEV_IDS.alfaVarejo)?.supportAccess).toBeNull();

      // Auditoria do staff: só super admin.
      expect(await tagOf(staffAudit(store, SOFIA))).toBe("Forbidden");
      const log = await okOf(staffAudit(store, SERGIO));
      expect(log[0]).toMatchObject({ actorName: "Sofia Suporte", action: "support.impersonation_started" });

      // Sessão vencida não abre a visão.
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await admin.query(
          `insert into impersonation_sessions (organization_id, staff_user_id, reason, started_at, expires_at)
           values ($1, $2, 'Chamado antigo já encerrado', now() - interval '2 hours', now() - interval '90 minutes')`,
          [DEV_IDS.betaServicos, SOFIA.userId],
        );
      } finally {
        await admin.end();
      }
      expect(await tagOf(staffOrganizationView(store, SOFIA, DEV_IDS.betaServicos))).toBe("Forbidden");
    });
  });
  describe("execuções duráveis (spec 010)", () => {
    const tool = (calls: number[]) => ({
      spec: { name: "wait", description: "", parameters: {}, undo: "one_click" as const },
      run: async (args: Readonly<Record<string, unknown>>) => {
        calls.push(Number(args.step));
        return `passo ${String(args.step)} feito`;
      },
    });

    it("trabalhador morre no meio; outro retoma pelo diário depois do aluguel e termina sem repetir passos", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const agent = await okOf(
        createAgent(store, ctx, { name: `Longo ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const run = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 4 passos de 0 segundos" }));
      const calls: number[] = [];
      let appends = 0;
      const dying: RunQueue = {
        ...store.runs,
        append: async (id, token, kind, data) => {
          if (kind === "tool_result" && appends >= 2) throw new Error("processo morreu");
          if (kind === "tool_result") appends += 1;
          return store.runs.append(id, token, kind, data);
        },
        finish: async () => undefined,
      };
      const claimA = await store.runs.claim("A", 5);
      expect(claimA?.runId).toBe(run.id);
      if (claimA === null) return;
      await executeRun(
        { queue: dying, models: [createSimulatedModel()], tools: [tool(calls)], worker: "A", leaseSeconds: 5 },
        claimA,
      );
      expect(await store.runs.claim("B", 5)).toBeNull(); // aluguel de A ainda vale
      await new Promise((resolve) => setTimeout(resolve, 5500));
      expect(
        await runOnce({
          queue: store.runs,
          models: [createSimulatedModel()],
          tools: [tool(calls)],
          worker: "B",
          leaseSeconds: 5,
        }),
      ).toBe(true);
      const detail = await okOf(getRun(store, ctx, run.id));
      expect(detail).toMatchObject({ status: "completed", output: "Concluí os 4 passos.", claims: 2 });
      expect(
        detail.events.filter((e) => e.kind === "tool_result").map((e) => (e.data as { callId: string }).callId),
      ).toEqual(["passo-1", "passo-2", "passo-3", "passo-4"]);
      // Fencing: o token antigo de A é recusado pelo banco.
      await expect(store.runs.append(run.id, claimA.token, "tool_result", {})).rejects.toThrow(/aluguel/);
      // Outro tenant não vê a execução nem o diário.
      expect(
        await asApp("select id from agent_run_events", {
          user_id: DEV_IDS.bruno,
          organization_id: DEV_IDS.betaServicos,
          workspace_id: DEV_IDS.suporte,
          environment: "test",
        }),
      ).toEqual([]);
    }, 20_000);

    it("cancelar com o agente trabalhando encerra a execução, mesmo se o trabalhador cair", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const agent = await okOf(
        createAgent(store, ctx, { name: `Interrompido ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      /** Pega a execução do teste; as de outros testes que estiverem na fila terminam no caminho. */
      const claimMine = async (runId: string) => {
        for (let i = 0; i < 50; i++) {
          const claim = await store.runs.claim("X", 5);
          if (claim === null || claim.runId === runId) return claim;
          await store.runs.finish(claim.runId, claim.token, { status: "canceled", output: null, error: null });
        }
        return null;
      };
      // O cancelamento chega no meio de um passo, antes de o trabalhador renovar o aluguel.
      const first = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 9 passos de 0 segundos" }));
      const claim = await claimMine(first.id);
      if (claim === null) throw new Error("sem execução");
      const model = createSimulatedModel();
      const outcome = await executeRun(
        {
          queue: store.runs,
          models: [
            {
              ...model,
              complete: async (input) => {
                await okOf(cancelRun(store, ctx, first.id));
                return model.complete(input);
              },
            },
          ],
          tools: DEFAULT_TOOLS,
          worker: "X",
          leaseSeconds: 5,
        },
        claim,
      );
      expect(outcome).toBe("canceled");
      expect((await okOf(getRun(store, ctx, first.id))).status).toBe("canceled");

      // O trabalhador cai depois do cancelamento: quando o aluguel vence, a próxima busca encerra a execução.
      const second = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 9 passos de 0 segundos" }));
      expect((await claimMine(second.id))?.runId).toBe(second.id);
      await okOf(cancelRun(store, ctx, second.id));
      await store.runs.claim("Y", 5);
      expect((await okOf(getRun(store, ctx, second.id))).status).toBe("running");
      await expect
        .poll(
          async () => {
            await store.runs.claim("Y", 5);
            return (await okOf(getRun(store, ctx, second.id))).status;
          },
          { timeout: 9_000, interval: 500 },
        )
        .toBe("canceled");
    }, 20_000);

    it("cancelar na fila encerra na hora e o trabalhador nunca pega", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const agent = await okOf(
        createAgent(store, ctx, { name: `Cancelável ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const run = await okOf(startRun(store, ctx, { agentId: agent.id, input: "2 passos" }));
      await okOf(cancelRun(store, ctx, run.id));
      expect((await okOf(getRun(store, ctx, run.id))).status).toBe("canceled");
      expect(await store.runs.claim("C", 5)).toBeNull();
    });
  });

  describe("Governor e Supervisor (spec 043)", () => {
    const ctxRun = () =>
      okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
    const deps = () => ({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "G",
      leaseSeconds: 5,
    });

    it("o banco soma o gasto de cada turno; no teto a execução escala; a aplicação não mexe no gasto", async () => {
      const ctx = await ctxRun();
      const agent = await okOf(
        createAgent(store, ctx, { name: `Teto ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const run = await okOf(
        startRun(store, ctx, { agentId: agent.id, input: "Faça 20 passos de 0 segundos", budgetUsd: 0.002 }),
      );
      expect(run).toMatchObject({ budgetMicros: 2000, spentMicros: 0, escalation: null });
      expect(await runOnce(deps())).toBe(true);
      const detail = await okOf(getRun(store, ctx, run.id));
      const costs = detail.events
        .filter((e) => e.kind === "model_turn")
        .map((e) => (e.data as { usage: { costMicros: number } }).usage.costMicros);
      expect(detail.spentMicros).toBe(costs.reduce((a, b) => a + b, 0));
      expect(detail.status).toBe("escalated");
      expect(detail.escalation).toEqual({ reason: "budget", spentMicros: detail.spentMicros, budgetMicros: 2000 });
      expect(detail.spentMicros).toBeGreaterThanOrEqual(2000);
      expect(costs.reduce((a, b) => a + b, 0) - (costs.at(-1) ?? 0)).toBeLessThan(2000);

      const settings = {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "test",
      };
      await expect(asApp("update agent_runs set spent_micros = 0 where id = $1", settings, [run.id])).rejects.toThrow(
        /permission denied/,
      );
      await expect(
        asApp("update agent_runs set status = 'escalated' where id = $1", settings, [run.id]),
      ).rejects.toThrow(/permission denied/);
    });

    it("o mesmo resultado duas vezes escala; quem retoma depois da queda decide igual", async () => {
      const ctx = await ctxRun();
      const agent = await okOf(
        createAgent(store, ctx, { name: `Conferente ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const run = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Confira o saldo em 5 tentativas" }));
      const dying: RunQueue = { ...store.runs, finish: async () => undefined };
      const claim = await store.runs.claim("A", 5);
      expect(claim?.runId).toBe(run.id);
      if (claim === null) return;
      expect(await executeRun({ ...deps(), queue: dying, worker: "A" }, claim)).toBe("escalated");
      expect((await okOf(getRun(store, ctx, run.id))).status).toBe("running");
      await new Promise((resolve) => setTimeout(resolve, 5500));
      expect(await runOnce(deps())).toBe(true);
      const detail = await okOf(getRun(store, ctx, run.id));
      expect(detail).toMatchObject({
        status: "escalated",
        claims: 2,
        escalation: { reason: "repeated_result", tool: "check", arguments: { item: "o saldo" }, attempts: 2 },
      });
      expect(detail.events.filter((e) => e.kind === "model_turn")).toHaveLength(2);
      // A escalada fica na auditoria do workspace, com o agente como autor.
      const audit = await asApp<{ actor_id: string; actor_kind: string; data: { reason: string } }>(
        "select actor_id, actor_kind, data from audit_log where action = 'run.escalated' and target_id = $1",
        {
          user_id: DEV_IDS.ana,
          organization_id: DEV_IDS.alfaVarejo,
          workspace_id: DEV_IDS.atendimento,
          environment: "test",
        },
        [run.id],
      );
      expect(audit).toEqual([
        { actor_id: agent.id, actor_kind: "agent", data: expect.objectContaining({ reason: "repeated_result" }) },
      ]);
    }, 20_000);
  });

  describe("portões pelo preço de desfazer e recibos (spec 111)", () => {
    const settings = {
      user_id: DEV_IDS.ana,
      organization_id: DEV_IDS.alfaVarejo,
      workspace_id: DEV_IDS.atendimento,
      environment: "test",
    };
    const setup = async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const agent = await okOf(
        createAgent(store, ctx, { name: `Cobrança ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const sent: string[] = [];
      const email: HarnessTool = {
        spec: { name: "send_email", description: "", parameters: {}, undo: "none" },
        run: async (args) => {
          sent.push(String(args.to));
          return `enviado para ${String(args.to)}`;
        },
      };
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: [...DEFAULT_TOOLS.filter((t) => t.spec.name !== "send_email"), email],
        worker: "P",
        leaseSeconds: 5,
        receipts,
      };
      return { ctx, agent, sent, deps, receipts };
    };
    const pendingOf = async (ctx: TenantContext, runId: string) => {
      const pending = (await okOf(listApprovals(store, ctx))).find((a) => a.runId === runId);
      if (pending === undefined) throw new Error("sem pedido de aprovação");
      return pending;
    };

    it("pede aprovação sem rodar; a decisão só pelo banco; aprovar roda uma vez com recibo na auditoria", async () => {
      const { ctx, agent, sent, deps, receipts } = await setup();
      const run = await okOf(
        startRun(store, ctx, { agentId: agent.id, input: "Envie o e-mail de cobrança para cliente@exemplo.com" }),
      );
      expect(await runOnce(deps)).toBe(true);
      expect((await okOf(getRun(store, ctx, run.id))).status).toBe("awaiting_approval");
      expect(sent).toEqual([]);
      expect(await store.runs.claim("Q", 5)).toBeNull();
      const pending = await pendingOf(ctx, run.id);
      expect(pending).toMatchObject({
        tool: "send_email",
        arguments: { to: "cliente@exemplo.com" },
        status: "pending",
      });

      // A aplicação não cria pedido, não escolhe quem decidiu e não alcança pedido de outro tenant.
      await expect(
        asApp("update run_approvals set decided_by = $2 where id = $1", settings, [pending.id, DEV_IDS.bruno]),
      ).rejects.toThrow(/permission denied/);
      await expect(asApp("insert into run_approvals (run_id) values ($1)", settings, [run.id])).rejects.toThrow(
        /permission denied/,
      );
      expect(
        await asApp(
          "update run_approvals set status = 'approved' where id = $1 returning id",
          {
            user_id: DEV_IDS.bruno,
            organization_id: DEV_IDS.betaServicos,
            workspace_id: DEV_IDS.suporte,
            environment: "test",
          },
          [pending.id],
        ),
      ).toEqual([]);

      await okOf(decideApproval(store, ctx, { id: pending.id, decision: "approved" }));
      expect(await tagOf(decideApproval(store, ctx, { id: pending.id, decision: "refused" }))).toBe("Conflict");
      expect(await runOnce(deps)).toBe(true);
      const detail = await okOf(getRun(store, ctx, run.id));
      expect(detail).toMatchObject({ status: "completed", output: "E-mail enviado para cliente@exemplo.com." });
      expect(sent).toEqual(["cliente@exemplo.com"]);
      const signed = detail.events.find((e) => e.kind === "receipt")?.data as SignedReceipt;
      expect(signed.receipt).toMatchObject({
        runId: run.id,
        tool: "send_email",
        approvalId: pending.id,
        approvedBy: DEV_IDS.ana,
      });
      expect(await verifyReceipt(signed, receipts.publicKey)).toBe(true);

      const audit = await asApp<{ action: string; actor_kind: string; actor_id: string; data: SignedReceipt }>(
        "select action, actor_kind, actor_id, data from audit_log where target_id = $1 order by at, action",
        settings,
        [run.id],
      );
      expect(audit.map((a) => [a.action, a.actor_kind])).toEqual([
        ["run.started", "person"],
        ["approval.requested", "agent"],
        ["approval.granted", "person"],
        ["action.executed", "agent"],
      ]);
      const executed = audit.find((a) => a.action === "action.executed");
      expect(executed && (await verifyReceipt(executed.data, receipts.publicKey))).toBe(true);
    });

    it("recusar não roda nada nem gera recibo; queda depois de rodar emite o recibo sem rodar de novo", async () => {
      const { ctx, agent, sent, deps } = await setup();
      const refused = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para a@b.co" }));
      await runOnce(deps);
      await okOf(decideApproval(store, ctx, { id: (await pendingOf(ctx, refused.id)).id, decision: "refused" }));
      await runOnce(deps);
      const r1 = await okOf(getRun(store, ctx, refused.id));
      expect(r1).toMatchObject({ status: "completed", output: "Não enviei: a pessoa recusou o envio." });
      expect(r1.events.some((e) => e.kind === "receipt")).toBe(false);
      expect(sent).toEqual([]);

      const crash = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para c@d.co" }));
      await runOnce(deps);
      await okOf(decideApproval(store, ctx, { id: (await pendingOf(ctx, crash.id)).id, decision: "approved" }));
      const dying: RunQueue = {
        ...store.runs,
        append: async (id, token, kind, data) => {
          if (kind === "receipt") throw new Error("processo morreu");
          return store.runs.append(id, token, kind, data);
        },
        finish: async () => undefined,
      };
      const claim = await store.runs.claim("A", 5);
      if (claim === null) throw new Error("sem execução");
      await executeRun({ ...deps, queue: dying, worker: "A" }, claim);
      expect(sent).toEqual(["c@d.co"]);
      await new Promise((resolve) => setTimeout(resolve, 5500));
      await runOnce(deps);
      const r2 = await okOf(getRun(store, ctx, crash.id));
      expect(r2.status).toBe("completed");
      expect(sent).toEqual(["c@d.co"]);
      expect(r2.events.filter((e) => e.kind === "receipt")).toHaveLength(1);
    }, 20_000);
  });

  describe("contrato de tarefa e fechamento (spec 110)", () => {
    const doneWhen = { tool: "check", contains: "OK" };
    const setup = async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const agent = await okOf(
        createAgent(store, ctx, { name: `Conciliador ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "C",
        leaseSeconds: 5,
      };
      return { ctx, agent, deps };
    };

    it("ENTREGUE grava a evidência; sem critério, PRECISA CONFERIR; o banco recusa fechamento incoerente", async () => {
      const { ctx, agent, deps } = await setup();
      const run = await okOf(
        startRun(store, ctx, { agentId: agent.id, input: "Confira o caixa conciliado em 1 tentativa", doneWhen }),
      );
      expect(run).toMatchObject({ doneWhen, closing: null, evidence: null });
      await runOnce(deps);
      const detail = await okOf(getRun(store, ctx, run.id));
      expect(detail).toMatchObject({ status: "completed", closing: "delivered", evidence: { tool: "check" } });
      expect(detail.evidence?.output).toMatch(/^OK /);

      const loose = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
      await runOnce(deps);
      expect(await okOf(getRun(store, ctx, loose.id))).toMatchObject({ closing: "needs_review", evidence: null });

      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await expect(
          admin.query("update agent_runs set closing = 'delivered' where id = $1 and closing = 'needs_review'", [
            loose.id,
          ]),
        ).resolves.toBeDefined();
        await expect(
          admin.query("update agent_runs set closing = 'blocked' where id = $1", [loose.id]),
        ).rejects.toThrow(/agent_runs_closing_status/);
        await expect(
          admin.query(`update agent_runs set closing = 'needs_review', evidence = '{"tool":"x"}' where id = $1`, [
            loose.id,
          ]),
        ).rejects.toThrow(/agent_runs_evidence_delivered/);
      } finally {
        await admin.end();
      }
    });

    it("a mesma falha da verificação duas vezes fecha BLOQUEADO, escala e audita", async () => {
      const { ctx, agent, deps } = await setup();
      const run = await okOf(
        startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos", doneWhen }),
      );
      await runOnce(deps);
      const detail = await okOf(getRun(store, ctx, run.id));
      expect(detail).toMatchObject({
        status: "escalated",
        closing: "blocked",
        escalation: { reason: "verification_failed", seen: "nenhum resultado de check", attempts: 2 },
      });
      expect(detail.events.filter((e) => e.kind === "verification")).toHaveLength(1);
      const audit = await asApp<{ action: string }>(
        "select action from audit_log where target_id = $1 and action = 'run.escalated'",
        {
          user_id: DEV_IDS.ana,
          organization_id: DEV_IDS.alfaVarejo,
          workspace_id: DEV_IDS.atendimento,
          environment: "test",
        },
        [run.id],
      );
      expect(audit).toHaveLength(1);
    });
  });

  describe("fila de mensagens, conversas e cadeia de quem pediu (spec 152)", () => {
    const settings = {
      user_id: DEV_IDS.ana,
      organization_id: DEV_IDS.alfaVarejo,
      workspace_id: DEV_IDS.atendimento,
      environment: "test",
    };
    const permits = async (claim: ClaimedRun, permission: string) => {
      const first = claim.requesterChain[0];
      if (first?.kind !== "person") return false;
      const r = await Effect.runPromise(
        Effect.result(
          authorize(store, { userId: first.id, via: "dev" }, permission as never, {
            organizationId: claim.organizationId,
            workspaceId: claim.workspaceId,
          }),
        ),
      );
      return r._tag === "Success";
    };
    const deps = (): RunnerDeps => ({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "F",
      leaseSeconds: 5,
      permits,
    });
    const ctxOf = (userId: string, workspaceId: string = DEV_IDS.atendimento) =>
      okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, workspaceId, "test", "agents.run"));

    it("fila pelo banco: o fim do turno começa o próximo com o histórico; a aplicação não forja cadeia nem mexe fora da fila", async () => {
      const ana = await ctxOf(DEV_IDS.ana);
      const agent = await okOf(
        createAgent(store, ana, { name: `Fila ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const c = await okOf(
        createConversation(store, ana, { agentId: agent.id, title: "Relatório", delivery: "queue" }),
      );
      const first = await okOf(sendMessage(store, ana, { conversationId: c.id, body: "Faça 1 passo de 0 segundos" }));
      const second = await okOf(sendMessage(store, ana, { conversationId: c.id, body: "Faça 2 passos de 0 segundos" }));
      expect([first.outcome, second.outcome]).toEqual(["started", "queued"]);

      await runOnce(deps());
      let view = await okOf(getConversation(store, ana, c.id));
      expect(view.runs.map((r) => [r.input, r.status])).toEqual([
        ["Faça 1 passo de 0 segundos", "completed"],
        ["Faça 2 passos de 0 segundos", "queued"],
      ]);
      expect(view.queue).toEqual([]);
      const claim = await store.runs.claim("F", 5);
      expect(claim?.history).toEqual([{ input: "Faça 1 passo de 0 segundos", output: "Concluí os 1 passos." }]);
      if (claim === null) return;
      await executeRun(deps(), claim);
      view = await okOf(getConversation(store, ana, c.id));
      expect(view.runs.map((r) => r.status)).toEqual(["completed", "completed"]);

      // A aplicação não escolhe a cadeia nem a execução mãe.
      const forged = await asApp<{ requester_chain: unknown; parent_run_id: string | null; created_by: string }>(
        `insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                                 requester_chain, parent_run_id)
         values ($1, $2, $3, $4, 'test', $5, 'x', $6, '[{"kind":"person","id":"00000000-0000-4000-8000-00000000bbbb"}]', $7)
         returning requester_chain, parent_run_id, created_by`,
        settings,
        [
          DEV_IDS.partner,
          DEV_IDS.grupoAlfa,
          DEV_IDS.alfaVarejo,
          DEV_IDS.atendimento,
          agent.id,
          DEV_IDS.bruno,
          claim.runId,
        ],
      );
      expect(forged).toEqual([
        { requester_chain: [{ kind: "person", id: DEV_IDS.ana }], parent_run_id: null, created_by: DEV_IDS.ana },
      ]);
      await okOf(cancelRun(store, ana, (await okOf(listRuns(store, ana)))[0]?.id ?? ""));
      // Mensagem que já virou turno não volta para a fila nem muda de texto.
      const started = await asApp<{ id: string }>(
        "select id from conversation_messages where conversation_id = $1 and status = 'started' limit 1",
        settings,
        [c.id],
      );
      await expect(
        asApp("update conversation_messages set status = 'queued' where id = $1", settings, [started[0]?.id]),
      ).rejects.toThrow(/mensagem fora da fila/);
    });

    it("enviar agora direciona ao turno em andamento: o trabalhador grava o direcionamento e o agente para", async () => {
      const ana = await ctxOf(DEV_IDS.ana);
      const agent = await okOf(
        createAgent(store, ana, { name: `Longo ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const c = await okOf(createConversation(store, ana, { agentId: agent.id, title: "Longa", delivery: "steer" }));
      const started = await okOf(
        sendMessage(store, ana, { conversationId: c.id, body: "Faça 5 passos de 0 segundos" }),
      );
      const queued = await okOf(sendMessage(store, ana, { conversationId: c.id, body: "pare agora", mode: "queue" }));
      const claim = await store.runs.claim("F", 5);
      expect(claim?.runId).toBe(started.runId);
      if (claim === null) return;
      expect(await okOf(sendQueuedNow(store, ana, queued.messageId ?? ""))).toMatchObject({ outcome: "steered" });
      await executeRun(deps(), claim);
      const run = await okOf(getRun(store, ana, started.runId ?? ""));
      expect(run.output).toBe('Parei depois de 0 passos, a pedido: "pare agora".');
      expect(run.events.filter((e) => e.kind === "steer").map((e) => (e.data as { body: string }).body)).toEqual([
        "pare agora",
      ]);
      expect((await okOf(getConversation(store, ana, c.id))).queue).toEqual([]);
    });

    it("delegação leva a cadeia; a ferramenta final roda para a Ana e é negada pelo direito do Caio", async () => {
      const ana = await ctxOf(DEV_IDS.ana);
      const caio = await ctxOf(CAIO);
      const stamp = Date.now();
      const a = await okOf(
        createAgent(store, ana, { name: `Coordenador ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const b = await okOf(
        createAgent(store, ana, { name: `Diretório ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      for (const [ctx, allowed] of [
        [ana, true],
        [caio, false],
      ] as const) {
        const parent = await okOf(
          startRun(store, ctx, { agentId: a.id, input: `Delegue a Diretório ${stamp}: Liste os membros` }),
        );
        await runOnce(deps());
        const child = (await okOf(listRuns(store, ctx))).find((r) => r.parentRunId === parent.id);
        expect(child).toMatchObject({
          agentId: b.id,
          requesterChain: [
            { kind: "person", id: ctx.userId },
            { kind: "agent", id: a.id },
          ],
        });
        await runOnce(deps());
        const done = await okOf(getRun(store, ctx, child?.id ?? ""));
        expect(done.status).toBe("completed");
        if (allowed) expect(done.output).toContain("Membros da organização");
        else expect(done.output).toBe(deniedOutput("members.read"));
      }
      const audit = await asApp<{ action: string }>(
        "select action from audit_log where action = 'run.delegated' and actor_id = $1",
        settings,
        [a.id],
      );
      expect(audit).toHaveLength(2);
    });

    it("limite de concorrência por agente e justiça entre organizações no claim", async () => {
      const ana = await ctxOf(DEV_IDS.ana);
      const bruno = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.bruno, via: "dev" }, DEV_IDS.suporte, "test", "agents.run"),
      );
      const stamp = Date.now();
      const busy = await okOf(
        createAgent(store, ana, { name: `Ocupado ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const other = await okOf(
        createAgent(store, ana, { name: `Outro ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const beta = await okOf(
        createAgent(store, bruno, { name: `Beta ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const created: { ctx: typeof ana; id: string }[] = [];
      for (let i = 0; i < 3; i += 1) {
        created.push({ ctx: ana, id: (await okOf(startRun(store, ana, { agentId: busy.id, input: "x" }))).id });
      }
      created.push({ ctx: ana, id: (await okOf(startRun(store, ana, { agentId: other.id, input: "x" }))).id });
      created.push({ ctx: bruno, id: (await okOf(startRun(store, bruno, { agentId: beta.id, input: "x" }))).id });
      const order: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        const claim = await store.runs.claim(`G${i}`, 30);
        if (claim !== null) order.push(claim.runId);
      }
      // Com a Alfa já rodando uma, a Beta (nenhuma rodando) passa na frente das mais antigas da Alfa; o terceiro do agente ocupado
      // fica de fora (limite 2) e o outro agente da Alfa vem depois.
      expect(order).toEqual([created[0]?.id, created[4]?.id, created[1]?.id, created[3]?.id]);
      for (const r of created) await okOf(cancelRun(store, r.ctx, r.id));
    });
  });

  describe("inbox e handoff (spec 015)", () => {
    const settings = (userId: string) => ({
      user_id: userId,
      organization_id: DEV_IDS.alfaVarejo,
      workspace_id: DEV_IDS.atendimento,
      environment: "test",
    });
    const deps = (): RunnerDeps => ({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "H",
      leaseSeconds: 5,
    });

    it("assumir cancela o turno e segura as mensagens; só quem assumiu responde e devolve; o agente retoma com a troca", async () => {
      const ctxOf = (userId: string) =>
        okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
      const ana = await ctxOf(DEV_IDS.ana);
      const caio = await ctxOf(CAIO);
      const agent = await okOf(
        createAgent(store, ana, { name: `Atendente ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const c = await okOf(createConversation(store, ana, { agentId: agent.id, title: "Cliente", delivery: "queue" }));
      const first = await okOf(sendMessage(store, ana, { conversationId: c.id, body: "Faça 5 passos de 0 segundos" }));
      await okOf(sendMessage(store, ana, { conversationId: c.id, body: "Faça 1 passo de 0 segundos" }));

      await okOf(takeConversation(store, ana, c.id));
      expect((await okOf(getRun(store, ana, first.runId ?? ""))).status).toBe("canceled");
      // Com a conversa assumida, o fim do turno não começou o próximo da fila.
      expect((await okOf(getConversation(store, ana, c.id))).runs).toHaveLength(1);
      expect(await tagOf(takeConversation(store, caio, c.id))).toBe("Conflict");

      // A guarda do banco: ninguém responde nem devolve no lugar de quem assumiu, nem assume no lugar de outra pessoa.
      await expect(
        asApp(
          `insert into conversation_messages (partner_id, enterprise_id, organization_id, workspace_id, environment, conversation_id,
                                              body, position, kind, status, created_by)
           values ($1, $2, $3, $4, 'test', $5, 'x', 99, 'reply', 'sent', $6)`,
          settings(CAIO),
          [DEV_IDS.partner, DEV_IDS.grupoAlfa, DEV_IDS.alfaVarejo, DEV_IDS.atendimento, c.id, CAIO],
        ),
      ).rejects.toThrow(/só quem assumiu responde/);
      await expect(
        asApp("update agent_conversations set handled_by = null where id = $1", settings(CAIO), [c.id]),
      ).rejects.toThrow(/só quem assumiu devolve/);
      await expect(
        asApp("update agent_conversations set handled_by = $2 where id = $1", settings(DEV_IDS.ana), [c.id, CAIO]),
      ).rejects.toThrow(/conversa já assumida/);

      expect(
        await okOf(sendMessage(store, caio, { conversationId: c.id, body: "Quero falar com alguém" })),
      ).toMatchObject({
        outcome: "held",
      });
      await okOf(replyAsPerson(store, ana, { conversationId: c.id, body: "Aqui é a Ana, já resolvi." }));
      const view = await okOf(getConversation(store, ana, c.id));
      expect(view.exchanges.map((m) => [m.kind, m.status, m.body])).toEqual([
        ["inbound", "held", "Quero falar com alguém"],
        ["reply", "sent", "Aqui é a Ana, já resolvi."],
      ]);
      const item = (await okOf(listInbox(store, ana))).find((x) => x.conversation.id === c.id);
      expect(item).toMatchObject({
        conversation: { handledBy: DEV_IDS.ana },
        lastRun: { status: "canceled" },
        waiting: 2,
      });

      // Devolver: o primeiro da fila vira turno e o histórico leva a troca com a pessoa.
      const released = await okOf(releaseConversation(store, ana, c.id));
      expect(released.runId).not.toBeNull();
      const claim = await store.runs.claim("H", 5);
      expect(claim?.history).toEqual([
        { input: "Quero falar com alguém", output: null },
        { input: null, output: "[pessoa] Aqui é a Ana, já resolvi." },
      ]);
      if (claim !== null) await executeRun(deps(), claim);
      const audit = await asApp<{ action: string }>(
        "select action from audit_log where target_id = $1 and action like 'conversation.%' order by at",
        settings(DEV_IDS.ana),
        [c.id],
      );
      expect(audit.map((a) => a.action)).toEqual([
        "conversation.created",
        "conversation.taken",
        "conversation.released",
      ]);
    });
  });

  describe("saída de pessoas (spec 129)", () => {
    it("desligar revoga as conexões pessoais, devolve as conversas e tira o acesso, numa transação, com auditoria", async () => {
      const eva = await addDevMember(ownerUrl, {
        organizationId: DEV_IDS.alfaVarejo,
        name: "Eva Temporária",
        email: `eva-${Date.now()}@alfa.example`,
      });
      const ctxOf = (userId: string) =>
        okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
      const ana = await ctxOf(DEV_IDS.ana);
      const evaCtx = await ctxOf(eva.id);
      const personal = await store.inTenant(evaCtx, async (tx) => {
        const c = await tx.insertMcpConnection({
          name: "CRM da Eva",
          url: "https://crm.example/mcp",
          scope: "personal",
        });
        await tx.updateMcpConnection(c.id, { status: "active", authSealed: "v1.abc.def" });
        return c;
      });
      const shared = await store.inTenant(ana, (tx) =>
        tx.insertMcpConnection({ name: "ERP", url: "https://erp.example/mcp", scope: "workspace" }),
      );
      const agent = await okOf(
        createAgent(store, ana, { name: `Atendente ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const c = await okOf(createConversation(store, ana, { agentId: agent.id, title: "Cliente", delivery: "queue" }));
      await okOf(takeConversation(store, evaCtx, c.id));

      const anaId = { userId: DEV_IDS.ana, via: "dev" as const };
      expect(await tagOf(offboardMember(store, { userId: CAIO, via: "dev" }, DEV_IDS.alfaVarejo, eva.id))).toBe(
        "Forbidden",
      );
      expect(await tagOf(offboardMember(store, anaId, DEV_IDS.alfaVarejo, DEV_IDS.ana))).toBe("Conflict");
      const result = await okOf(offboardMember(store, anaId, DEV_IDS.alfaVarejo, eva.id));
      expect(result).toMatchObject({ revokedConnections: 1, releasedConversations: 1 });

      const after = await store.inTenant(ana, async (tx) => ({
        personal: await tx.getMcpConnection(personal.id),
        shared: await tx.getMcpConnection(shared.id),
        conversation: await tx.getConversation(c.id),
      }));
      expect(after.personal).toMatchObject({
        status: "revoked",
        authSealed: null,
        lastError: "a pessoa saiu da organização",
      });
      expect(after.shared?.status).toBe("connecting");
      expect(after.conversation?.handledBy).toBeNull();
      // Quem saiu perde o acesso na hora.
      expect(
        await tagOf(
          resolveAuthorizedTenant(store, { userId: eva.id, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
        ),
      ).toBe("NotFound");
      expect(await tagOf(offboardMember(store, anaId, DEV_IDS.alfaVarejo, eva.id))).toBe("NotFound");
      const audit = await asApp<{ action: string; data: { revokedConnections: number } }>(
        "select action, data from organization_audit_log where action = 'member.offboarded' and target_id = $1",
        { user_id: DEV_IDS.ana, organization_id: DEV_IDS.alfaVarejo },
        [eva.id],
      );
      expect(audit).toMatchObject([{ action: "member.offboarded", data: { revokedConnections: 1 } }]);
      // Conexão revogada não guarda credencial (o banco recusa).
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await expect(
          admin.query("update mcp_connections set auth_sealed = 'v1.x.y' where id = $1", [personal.id]),
        ).rejects.toThrow(/mcp_connections_revoked_without_tokens/);
      } finally {
        await admin.end();
      }
    });
  });

  describe("chaves de modelo e apps por agente (specs 131 e 138)", () => {
    it("a execução recebe o time resolvido, a chave lacrada e só os apps liberados; remover apaga a chave; RLS separa", async () => {
      const ctxOf = (environment: "test" | "live") =>
        okOf(
          resolveAuthorizedTenant(
            store,
            { userId: DEV_IDS.ana, via: "dev" },
            DEV_IDS.atendimento,
            environment,
            "agents.manage",
          ),
        );
      const ctx = await ctxOf("test");
      const models = [{ id: "alfa/leve", slug: "leve" }];
      const connect = (keySealed: string) => (tx: TenantTx) =>
        tx.saveModelConnection({ vendor: "alfa", keySealed, keyHint: "2345", models });
      const first = await store.inTenant(ctx, connect("v1.abc.def"));
      const again = await store.inTenant(ctx, connect("v1.ghi.jkl"));
      expect(again.id).toBe(first.id);
      expect(await store.inTenant(ctx, (tx) => tx.listModelConnections())).toMatchObject([
        { vendor: "alfa", keySealed: "v1.ghi.jkl", keyHint: "2345", models },
      ]);
      expect(await store.inTenant(await ctxOf("live"), (tx) => tx.listModelConnections())).toEqual([]);

      const app = await store.inTenant(ctx, async (tx) => {
        const c = await tx.insertMcpConnection({ name: "ERP", url: "https://erp.example/mcp", scope: "workspace" });
        await tx.updateMcpConnection(c.id, { status: "active", authSealed: "v1.tok.en" });
        await tx.setAgentDefaults({
          area: "atendimento",
          runBudgetMicros: null,
          modelTeam: "quality",
          reviewDeliveries: false,
        });
        return c;
      });
      const agent = await okOf(
        createAgent(store, ctx, {
          name: `Curado ${Date.now()}`,
          instructions: "",
          area: "vendas",
          work: "content",
          autonomy: "ask",
          connectionIds: [app.id],
        }),
      );
      expect(await store.inTenant(ctx, (tx) => tx.updateAgent(agent.id, { autonomy: "read_only" }))).toMatchObject({
        model: "team/default",
        work: "content",
        autonomy: "read_only",
      });
      const run = await okOf(startRun(store, ctx, { agentId: agent.id, input: "oi" }));
      let claim = await store.runs.claim("R", 30);
      while (claim !== null && claim.runId !== run.id) claim = await store.runs.claim("R", 30);
      if (claim === null) throw new Error("sem execução");
      expect(claim).toMatchObject({
        model: "team/quality",
        agentId: agent.id,
        area: "vendas",
        work: "content",
        autonomy: "read_only",
      });
      expect(await store.runs.resources(run.id, claim.token)).toEqual({
        models: [{ vendor: "alfa", keySealed: "v1.ghi.jkl", models }],
        apps: [
          { connectionId: app.id, name: "ERP", url: "https://erp.example/mcp", authSealed: "v1.tok.en", tools: [] },
        ],
      });
      expect(await store.runs.saveConnectionAuth(run.id, claim.token, app.id, "v1.no.vo")).toBe(true);
      await expect(store.runs.resources(run.id, claim.token + 1)).rejects.toThrow(LeaseLost);

      // Tirar o app e a chave vale na hora; a chave some do banco e a linha fica.
      await okOf(setAgentConnections(store, ctx, { agentId: agent.id, connectionIds: [] }));
      expect(await store.runs.saveConnectionAuth(run.id, claim.token, app.id, "v1.ou.tro")).toBe(false);
      expect(await store.inTenant(ctx, (tx) => tx.removeModelConnection("alfa"))).toBe(true);
      expect(await store.runs.resources(run.id, claim.token)).toEqual({ models: [], apps: [] });
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        const rows = await admin.query(
          "select key_sealed, deleted_at is not null as gone from model_connections where id = $1",
          [first.id],
        );
        expect(rows.rows).toEqual([{ key_sealed: null, gone: true }]);
      } finally {
        await admin.end();
      }
      await store.runs.finish(run.id, claim.token, { status: "canceled", output: null, error: null });
      await store.inTenant(ctx, (tx) =>
        tx.setAgentDefaults({
          area: "atendimento",
          runBudgetMicros: null,
          modelTeam: "balanced",
          reviewDeliveries: false,
        }),
      );
    });
  });

  describe("Galeria (spec 137)", () => {
    it("catálogo oficial com versões aprovadas e impressão do banco; versão imutável; replicar grava o recibo com RLS", async () => {
      const ctx = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const items = await okOf(listGallery(store, ctx, {}));
      expect(items.map((i) => i.slug).sort()).toEqual([
        "atendente-primeiro-nivel",
        "conciliador-bancario",
        "qualificador-de-leads",
        "triagem-de-curriculos",
      ]);
      expect((await okOf(listGallery(store, ctx, { area: "financas" }))).map((i) => i.slug)).toEqual([
        "conciliador-bancario",
      ]);
      const item = await okOf(getGalleryItem(store, ctx, "atendente-primeiro-nivel"));
      const latest = latestApproved(item);
      expect(latest?.version).toBe("1.1.0");
      expect(latest?.packageHash).toMatch(/^[0-9a-f]{64}$/);
      expect(item.versions.find((v) => v.version === "1.2.0")?.reviewStatus).toBe("pending");

      // A versão publicada não muda (nem pelo dono do banco); a aplicação só lê o catálogo.
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        await expect(
          admin.query(`update gallery_versions set package = '{"instructions": "trocado"}' where id = $1`, [
            latest?.id,
          ]),
        ).rejects.toThrow(/versão publicada não muda/);
      } finally {
        await admin.end();
      }
      const settings = {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "test",
      };
      await expect(asApp("update gallery_items set area = 'x'", settings)).rejects.toThrow(/permission denied/);

      const pending = item.versions.find((v) => v.version === "1.2.0");
      expect(await tagOf(installGalleryVersion(store, ctx, { versionId: pending?.id ?? "", name: "X" }))).toBe(
        "Conflict",
      );
      const r = await okOf(
        installGalleryVersion(store, ctx, { versionId: latest?.id ?? "", name: "Atendente da Galeria" }),
      );
      // O agente replicado herda a área do item (spec 119).
      expect(r.agent.area).toBe("atendimento");
      expect(r.receipt).toMatchObject({
        version: "1.1.0",
        packageHash: latest?.packageHash,
        agentId: r.agent.id,
        installedBy: DEV_IDS.ana,
        permissions: [
          { tool: "check", undo: "one_click" },
          { tool: "wait", undo: "one_click" },
        ],
      });
      expect(
        await asApp("select id from gallery_installations", {
          user_id: DEV_IDS.bruno,
          organization_id: DEV_IDS.betaServicos,
          workspace_id: DEV_IDS.suporte,
          environment: "test",
        }),
      ).toEqual([]);
    });
  });

  describe("mini apps (specs 122 e 123)", () => {
    it("o agente grava pelo banco, a pessoa aprova, a ponte usa o banco do app e a publicação só abre depois de aprovada", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.manage",
        ),
      );
      const stamp = Date.now();
      const agent = await okOf(
        createAgent(store, ana, { name: `Construtor ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "A",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const run = await okOf(
        startRun(store, ana, { agentId: agent.id, input: `Faça um mini app de pedidos ${stamp}` }),
      );
      for (let i = 0; i < 6 && (await okOf(getRun(store, ana, run.id))).status !== "completed"; i++)
        await runOnce(deps);
      const app = (await okOf(listMiniApps(store, ana))).find((a) => a.title === `Pedidos ${stamp}`);
      expect(app).toMatchObject({ currentVersion: 1, approvedCapabilities: null, agentId: agent.id });
      const id = app?.id ?? "";
      expect((await okOf(getMiniApp(store, ana, id))).approved).toBe(false);
      await okOf(approveMiniApp(store, ana, id));
      expect((await okOf(getMiniApp(store, ana, id))).approved).toBe(true);
      await okOf(
        callMiniApp(store, ana, {
          id,
          capability: "banco",
          method: "insert",
          args: { item: "Café", cpf: "529.982.247-25" },
        }),
      );
      expect(await okOf(callMiniApp(store, ana, { id, capability: "quem_ve", method: "get", args: null }))).toEqual({
        name: "Ana Alfa",
        visitor: false,
      });
      const pending = await okOf(requestPublication(store, ana, { id, days: 3 }));
      expect(pending.findings.map((f) => f.kind)).toEqual(["cpf"]);
      expect(await Effect.runPromise(Effect.flip(openPublicMiniApp(store, pending.token)))).toMatchObject({
        _tag: "NotFound",
      });
      await okOf(decidePublication(store, ana, { id: pending.id, decision: "approve", confirmFindings: true }));
      expect(await okOf(openPublicMiniApp(store, pending.token))).toMatchObject({ title: `Pedidos ${stamp}` });
      await okOf(
        callPublicMiniApp(store, {
          token: pending.token,
          capability: "banco",
          method: "insert",
          args: { item: "Leite" },
        }),
      );
      const rows = await store.inTenant(ana, (tx) => tx.listMiniAppData(id));
      expect(rows.map((r) => [r.data.item, r.createdBy === null, r.publicationId === pending.id])).toEqual([
        ["Café", false, false],
        ["Leite", true, true],
      ]);
      // Outro workspace não enxerga o app (RLS).
      const other = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.ecommerce, "test", "agents.run"),
      );
      expect((await okOf(listMiniApps(store, other))).some((a) => a.id === id)).toBe(false);
      await okOf(decidePublication(store, ana, { id: pending.id, decision: "revoke", confirmFindings: false }));
      expect(await store.publicMiniApp(pending.token)).toBeNull();
    });
  });

  describe("artefatos de tipo (spec 121)", () => {
    it("o agente cria pelo banco, o comentário volta como execução e a nova versão aplica o trecho", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const stamp = Date.now();
      const agent = await okOf(
        createAgent(store, ana, { name: `Relator ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "A",
        leaseSeconds: 5,
        receipts,
      };
      const settle = async (id: string) => {
        for (let i = 0; i < 6 && (await okOf(getRun(store, ana, id))).status !== "completed"; i++) await runOnce(deps);
      };
      const run = await okOf(
        startRun(store, ana, { agentId: agent.id, input: `Faça uma apresentação sobre vendas ${stamp}` }),
      );
      await settle(run.id);
      const artifact = (await okOf(listArtifacts(store, ana))).find((a) => a.title === `Apresentação: vendas ${stamp}`);
      expect(artifact).toMatchObject({ kind: "apresentacao", currentVersion: 1, agentId: agent.id });
      const { run: revision } = await okOf(
        commentArtifact(store, ana, {
          id: artifact?.id ?? "",
          excerpt: "3 atrasos",
          body: 'troque por "nenhum atraso"',
        }),
      );
      await settle(revision.id);
      const view = await okOf(getArtifact(store, ana, artifact?.id ?? ""));
      expect(view.artifact.currentVersion).toBe(2);
      expect(view.versions[1]).toMatchObject({ version: 2, authorKind: "agent", runId: revision.id });
      expect(view.versions[1]?.content).toContain("nenhum atraso");
      expect(view.comments).toMatchObject([{ status: "applied", appliedVersion: 2 }]);
      // Outro workspace não enxerga o artefato (RLS).
      expect(
        await asApp(
          "select 1 from artifacts where id = $1",
          {
            user_id: DEV_IDS.ana,
            organization_id: DEV_IDS.alfaVarejo,
            workspace_id: DEV_IDS.ecommerce,
            environment: "test",
          },
          [artifact?.id],
        ),
      ).toEqual([]);
    });
  });

  describe("skills (specs 148 e 149)", () => {
    it("a skill ativa entra nas instruções quando o trabalhador pega a execução; desativar tira", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const stamp = Date.now();
      const skill = await okOf(
        importSkillFile(store, ana, {
          fileName: "boleto.md",
          content: `---\nname: Boleto ${stamp}\nlicense: MIT\n---\nEnvie o boleto.`,
        }),
      );
      expect(skill).toMatchObject({ status: "ready", badge: "company", licenseOk: true });
      const agent = await okOf(
        createAgent(store, ana, { name: `Hábil ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      await okOf(setAgentSkill(store, ana, { agentId: agent.id, skillId: skill.id, enabled: true }));
      expect((await okOf(listSkills(store, ana))).find((s) => s.id === skill.id)?.agentIds).toEqual([agent.id]);
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "S",
        leaseSeconds: 5,
        receipts,
      };
      const ask = async () => {
        const run = await okOf(startRun(store, ana, { agentId: agent.id, input: "Quais skills você tem?" }));
        for (let i = 0; i < 6 && (await okOf(getRun(store, ana, run.id))).status !== "completed"; i++)
          await runOnce(deps);
        return (await okOf(getRun(store, ana, run.id))).output;
      };
      expect(await ask()).toBe(`Tenho estas skills: Boleto ${stamp}.`);
      await okOf(setAgentSkill(store, ana, { agentId: agent.id, skillId: skill.id, enabled: false }));
      expect(await ask()).toBe("Ainda não tenho skills.");
    });
  });

  describe("painéis, agenda e biblioteca (specs 141, 142 e 143)", () => {
    it("rotina vencida dispara uma vez pelo banco, o agente salva o arquivo e o consumo traz os tokens", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const stamp = Date.now();
      const agent = await okOf(
        createAgent(store, ana, {
          name: `Rotineiro ${stamp}`,
          instructions: "",
          model: "simulated/scripted",
          area: "projetos",
        }),
      );
      const routine = await okOf(
        createRoutine(store, ana, {
          agentId: agent.id,
          task: `Salve o arquivo nota-${stamp}.txt com: Fechamento ${stamp}`,
          kind: "hourly",
          atTime: null,
          weekday: null,
          everyHours: 1,
          timezone: "UTC",
          doneWhen: null,
        }),
      );
      // Vence agora: o trabalhador dispara uma vez só, mesmo chamando de novo.
      const past = new Date(Date.now() - 60_000);
      await store.inTenant(ana, (tx) => tx.updateRoutine(routine.id, { paused: false, nextRunAt: past }));
      expect(await fireDueRoutines(store.runs)).toBeGreaterThanOrEqual(1);
      expect(await fireDueRoutines(store.runs)).toBe(0);
      const view = await okOf(agenda(store, ana));
      const fired = view.runs.filter((r) => r.routineId === routine.id);
      expect(fired).toHaveLength(1);
      expect(view.routines.find((r) => r.id === routine.id)?.nextRunAt.getTime()).toBeGreaterThan(Date.now());

      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "R",
        leaseSeconds: 5,
        receipts,
      };
      for (let i = 0; i < 8 && (await okOf(getRun(store, ana, fired[0]?.id ?? ""))).status !== "completed"; i++)
        await runOnce(deps);
      const library = await okOf(listFiles(store, ana, { agentId: agent.id, query: null }));
      expect(library.files).toMatchObject([{ name: `nota-${stamp}.txt`, mime: "text/plain", runId: fired[0]?.id }]);
      expect((await okOf(getFile(store, ana, library.files[0]?.id ?? ""))).content).toBe(`Fechamento ${stamp}`);

      const panel = await okOf(insights(store, ana, 1));
      const mine = panel.byAgent.find((a) => a.agentId === agent.id);
      expect(mine?.runs).toBe(1);
      expect(mine?.inputTokens).toBeGreaterThan(0);
      await okOf(changeRoutine(store, ana, { id: routine.id, action: "delete" }));
    });
  });

  describe("tarefas da API (spec 107)", () => {
    it("guarda o pedido no workspace da chave, continua uma vez só e desfaz tudo quando recusa", async () => {
      const open = (workspace: string) =>
        okOf(resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, workspace, "test", "agents.manage"));
      const ana = await open(DEV_IDS.atendimento);
      const agent = await okOf(
        createAgent(store, ana, { name: `Tarefas ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const create = (text: string, previousRunId: string | null) =>
        createTask(store, ana, {
          agentId: agent.id,
          previousRunId,
          parts: [{ kind: "text", text }],
          metadata: { pedido: "42" },
        });
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "T",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const finish = async (runId: string) => {
        for (let i = 0; i < 20 && (await okOf(readTask(store, ana, runId))).run.status !== "completed"; i++)
          await runOnce(deps);
        return okOf(readTask(store, ana, runId));
      };
      const first = await okOf(create("Faça 1 passo de 0 segundos", null));
      const view = await finish(first.runId);
      expect(view).toMatchObject({ run: { status: "completed" }, request: { metadata: { pedido: "42" } } });

      // Dois pedidos ao mesmo tempo sobre a mesma resposta: um continua, o outro é recusado sem deixar mensagem para trás.
      const both = await Promise.all(
        ["um", "dois"].map((text) => Effect.runPromise(Effect.result(create(text, first.runId)))),
      );
      expect(both.map((r) => r._tag).sort()).toEqual(["Failure", "Success"]);
      const conversationId = view.run.conversationId ?? "";
      const conversation = await okOf(getConversation(store, ana, conversationId));
      expect(conversation.runs).toHaveLength(2);
      expect(conversation.queue).toEqual([]);

      const other = await open(DEV_IDS.ecommerce);
      expect((await Effect.runPromise(Effect.result(readTask(store, other, first.runId))))._tag).toBe("Failure");
      expect(await store.inTenant(other, (tx) => tx.getTaskRequest(first.runId))).toBeNull();
    });
  });

  describe("clientes MCP e parada de emergência (spec 116)", () => {
    const RETURN = "http://127.0.0.1:7777/callback";
    const VERIFIER = "v".repeat(64);
    const settings = {
      access: "manage",
      toolsets: ["guide", "agents"],
      allowCleanup: false,
      locale: "pt-BR",
    } as const;
    const connect = async (ctx: TenantContext) => {
      const client = await okOf(registerClient(store, { name: "Claude", redirectUris: [RETURN] }));
      const requestId = await okOf(
        startAuthorization(store, client, {
          redirectUri: RETURN,
          codeChallenge: await pkceChallenge(VERIFIER),
          state: "s",
        }),
      );
      const approved = await okOf(approveClient(store, ctx, { requestId }, settings, "https://app.test"));
      const code = new URL(approved.redirectTo ?? "").searchParams.get("code") ?? "";
      const redeem = (verifier = VERIFIER) =>
        okOf(redeemCode(store, { code, clientId: client.id, redirectUri: RETURN, verifier }));
      return { client, requestId, code, redeem, connection: approved.connection };
    };
    const resolve = async (token: string) => store.clients.resolve(await sha256Hex(token));

    it("código vale uma vez com o PKCE certo, e usá-lo de novo derruba a conexão; só o hash fica no banco", async () => {
      const c = await connect(anaAtendimento);
      expect(await tagOf(approveClient(store, anaAtendimento, { requestId: c.requestId }, settings, "x"))).toBe(
        "NotFound",
      );
      expect(await c.redeem("w".repeat(64))).toBeNull();
      const tokens = await c.redeem();
      expect(await resolve(tokens?.accessToken ?? "")).toMatchObject({
        id: c.connection.id,
        userId: DEV_IDS.ana,
        workspaceId: DEV_IDS.atendimento,
        environment: "live",
        access: "manage",
        toolsets: ["guide", "agents"],
      });
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      const dump = await admin.query(
        "select (select json_agg(t) from client_tokens t)::text || (select json_agg(g) from client_grants g)::text as all",
      );
      await admin.end();
      for (const secret of [tokens?.accessToken, tokens?.refreshToken, c.code])
        expect(dump.rows[0].all).not.toContain(secret);
      expect(await c.redeem()).toBeNull();
      expect(await resolve(tokens?.accessToken ?? "")).toBeNull();
    });

    it("dois resgates ao mesmo tempo: nunca saem duas credenciais", async () => {
      const c = await connect(anaAtendimento);
      const both = await Promise.all([c.redeem(), c.redeem()]);
      expect(both.filter((t) => t !== null).length).toBeLessThanOrEqual(1);
    });

    it("renovar troca os tokens; reusar o antigo depois da folga revoga tudo", async () => {
      const c = await connect(anaAtendimento);
      const first = await c.redeem();
      const renew = (refreshToken: string) => okOf(refreshTokens(store, { refreshToken, clientId: c.client.id }));
      const second = await renew(first?.refreshToken ?? "");
      expect(await resolve(second?.accessToken ?? "")).not.toBeNull();
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      await admin.query("update client_tokens set used_at = used_at - interval '5 minutes' where used_at is not null");
      await admin.end();
      expect(await renew(first?.refreshToken ?? "")).toBeNull();
      expect(await resolve(second?.accessToken ?? "")).toBeNull();
      expect(await renew(second?.refreshToken ?? "")).toBeNull();
    });

    it("pareamento entrega uma vez só; recusado e vencido não entregam nada", async () => {
      const pair = await okOf(startPairing(store, "terminal"));
      expect(await okOf(redeemDevice(store, pair.deviceCode))).toBe("pending");
      await okOf(approveClient(store, anaAtendimento, { code: pair.userCode.toLowerCase() }, settings, "x"));
      expect(await okOf(redeemDevice(store, pair.deviceCode))).toMatchObject({ expiresIn: 3600 });
      expect(await okOf(redeemDevice(store, pair.deviceCode))).toBe("invalid");
      const refused = await okOf(startPairing(store, "terminal"));
      await okOf(denyClient(store, { code: refused.userCode }, "x"));
      expect(await okOf(redeemDevice(store, refused.deviceCode))).toBe("denied");
      const late = await okOf(startPairing(store, "terminal", new Date(Date.now() - 11 * 60_000)));
      expect(await tagOf(approveClient(store, anaAtendimento, { code: late.userCode }, settings, "x"))).toBe(
        "NotFound",
      );
      expect(await okOf(redeemDevice(store, late.deviceCode))).toBe("expired");
    });

    it("o papel da aplicação não lê token; conexões e pedidos são isolados por workspace", async () => {
      const c = await connect(anaAtendimento);
      await c.redeem();
      await expect(asApp("select * from client_tokens")).rejects.toThrow(/permission denied/);
      expect((await okOf(listClients(store, brunoSuporte))).map((x) => x.id)).not.toContain(c.connection.id);
      expect(await tagOf(revokeClient(store, brunoSuporte, c.connection.id, true))).toBe("NotFound");
      await okOf(revokeClient(store, anaAtendimento, c.connection.id, false));
    });

    it("um pedido é decidido uma vez só, mesmo ao mesmo tempo", async () => {
      const c = await connect(anaAtendimento);
      const input = {
        connectionId: c.connection.id,
        apiKeyId: null,
        tool: "agents_create",
        arguments: { name: "X", instructions: "", model: "team/default" },
        details: { name: "X" },
      };
      const request = await okOf(requestAction(store, anaAtendimento, input));
      expect((await okOf(requestAction(store, anaAtendimento, input))).id).toBe(request.id);
      expect(await tagOf(decideActionRequest(store, brunoSuporte, request.id, "approved"))).toBe("NotFound");
      const tags = await Promise.all(
        [1, 2, 3].map(() => tagOf(decideActionRequest(store, anaAtendimento, request.id, "approved"))),
      );
      expect(tags.sort()).toEqual(["Conflict", "Conflict", "Success"]);
      await okOf(finishActionRequest(store, anaAtendimento, request.id, { ok: true, outcome: "feito" }));
      expect(await okOf(getActionRequest(store, anaAtendimento, request.id))).toMatchObject({
        status: "done",
        outcome: "feito",
      });
    });

    it("agente parado: cancela o que roda e nada na fila começa até retomar; audita a origem", async () => {
      const ctx = {
        ...anaAtendimento,
        environment: "test" as const,
        origin: { via: "mcp" as const, connectionId: null, apiKeyId: null },
      };
      const agent = await okOf(
        createAgent(store, ctx, { name: `Parado ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const before = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
      expect(await okOf(stopAgents(store, ctx, agent.id))).toEqual({ agents: 1, runs: 1 });
      const after = await okOf(startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "P",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const status = async (id: string) => (await okOf(getRun(store, ctx, id))).status;
      for (let i = 0; i < 10; i++) await runOnce(deps);
      expect(await status(before.id)).toBe("canceled");
      expect(await status(after.id)).toBe("queued");
      expect(await okOf(resumeAgents(store, ctx, agent.id))).toEqual({ agents: 1 });
      for (let i = 0; i < 20 && (await status(after.id)) !== "completed"; i++) await runOnce(deps);
      expect(await status(after.id)).toBe("completed");
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      const log = await admin.query("select data from audit_log where action = 'agent.paused' and target_id = $1", [
        agent.id,
      ]);
      await admin.end();
      expect(log.rows[0]?.data).toMatchObject({ origin: { via: "mcp" } });
    });
  });

  describe("uso de modelos (spec 142)", () => {
    it("soma por fornecedor e agente pelo modelo de cada tarefa e não mistura workspace nem ambiente", async () => {
      const open = (workspace: string, environment: "test" | "live") =>
        okOf(
          resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, workspace, environment, "agents.manage"),
        );
      const ana = await open(DEV_IDS.atendimento, "test");
      const stamp = Date.now();
      const alfa = `alfa${stamp}`;
      const beta = `beta${stamp}`;
      const known = [`${alfa}/um`, `${beta}/dois`];
      const provider = (vendor: string, name: string, inputTokens: number): ModelProvider => ({
        id: vendor,
        entries: [
          {
            id: `${vendor}/${name}`,
            vendor,
            name,
            class: "light",
            price: { input: 1, output: 2 },
            contextTokens: 1000,
            fits: ["service"],
            efforts: [],
            source: null,
          },
        ],
        complete: async () => ({
          turn: { type: "final", text: "pronto" },
          usage: { inputTokens, outputTokens: 10 },
          model: `${name}-respondeu`,
        }),
      });
      const deps = {
        queue: store.runs,
        models: [provider(alfa, "um", 100), provider(beta, "dois", 300), createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "U",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const work = async (agentId: string) => {
        const run = await okOf(startRun(store, ana, { agentId, input: "Resuma o dia" }));
        for (let i = 0; i < 20 && (await okOf(getRun(store, ana, run.id))).status !== "completed"; i++)
          await runOnce(deps);
        expect((await okOf(getRun(store, ana, run.id))).status).toBe("completed");
      };
      const one = await okOf(
        createAgent(store, ana, { name: `Um ${stamp}`, instructions: "", model: `${alfa}/um` }, known),
      );
      const two = await okOf(
        createAgent(store, ana, { name: `Dois ${stamp}`, instructions: "", model: `${beta}/dois` }, known),
      );
      await work(one.id);
      await work(two.id);
      // Trocar o modelo do agente não muda o que já foi gasto no anterior.
      await okOf(setAgentModel(store, ana, { agentId: two.id, model: `${alfa}/um` }, known));
      await work(two.id);

      const panel = await okOf(insights(store, ana, 1));
      const of = (vendor: string) => panel.byVendor.find((v) => v.vendor === vendor);
      // 1 dólar por milhão na entrada e 2 na saída: 100 + 20 e 300 + 20 micro-dólares.
      expect(of(alfa)).toMatchObject({ runs: 2, inputTokens: 200, outputTokens: 20, spentMicros: 240 });
      expect(
        of(alfa)
          ?.agents.map((a) => a.agentId)
          .toSorted(),
      ).toEqual([one.id, two.id].toSorted());
      expect(of(beta)).toMatchObject({
        runs: 1,
        spentMicros: 320,
        agents: [{ agentId: two.id, inputTokens: 300, spentMicros: 320 }],
      });
      expect(panel.byModel.find((m) => m.model === `${beta}/dois`)).toMatchObject({ answered: "dois-respondeu" });

      for (const other of [await open(DEV_IDS.atendimento, "live"), await open(DEV_IDS.ecommerce, "test")]) {
        const elsewhere = await okOf(insights(store, other, 1));
        expect(elsewhere.byVendor.some((v) => v.vendor === alfa || v.vendor === beta)).toBe(false);
      }
    });
  });

  describe("Revisão cruzada (spec 132)", () => {
    it("ação e entrega revisadas, custo no gasto, uso separado, o mais exigente vale e outro ambiente não vê", async () => {
      const open = (environment: "live" | "test", permission: "agents.run" | "agents.manage" = "agents.manage") =>
        okOf(
          resolveAuthorizedTenant(
            store,
            { userId: DEV_IDS.ana, via: "dev" },
            DEV_IDS.atendimento,
            environment,
            permission,
          ),
        );
      const ctx = await open("test");
      const agent = await okOf(
        createAgent(store, ctx, { name: `Redator ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "R",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const go = async (input: string) => {
        const run = await okOf(startRun(store, ctx, { agentId: agent.id, input }));
        const now = () => okOf(getRun(store, ctx, run.id));
        for (let i = 0; i < 20 && ["queued", "running"].includes((await now()).status); i++) await runOnce(deps);
        return now();
      };
      const before = await okOf(insights(store, ctx, 1));
      const reviewsOf = (p: typeof before) => p.reviewers.reduce((n, r) => n + r.reviews, 0);

      expect((await go("Escreva uma proposta para a Loja Azul")).review).toBeNull();
      expect(
        (await okOf(setAgentReview(store, ctx, { agentId: agent.id, reviewDeliveries: true }))).reviewDeliveries,
      ).toBe(true);
      const run = await go("Escreva uma proposta para a Loja Azul");
      expect(run).toMatchObject({
        status: "completed",
        closing: "needs_review",
        review: { callId: null, outcome: "split", opinions: [{ verdict: "approve" }, { verdict: "problem" }] },
      });
      const costs = run.events.flatMap((e) => {
        const data = e.data as { usage?: { costMicros: number }; opinions?: { usage: { costMicros: number } }[] };
        return e.kind === "review"
          ? (data.opinions ?? []).map((o) => o.usage.costMicros)
          : [data.usage?.costMicros ?? 0];
      });
      expect(run.spentMicros).toBe(costs.reduce((a, b) => a + b, 0));

      const asked = await go("Envie o e-mail de garantia para cliente@exemplo.com");
      expect(asked).toMatchObject({ status: "awaiting_approval", review: null });
      const pending = (await okOf(listApprovals(store, ctx))).find((a) => a.runId === asked.id);
      expect(pending?.review).toMatchObject({ outcome: "split", opinions: [{ verdict: "problem" }, {}] });
      await okOf(decideApproval(store, ctx, { id: pending?.id ?? "", decision: "refused" }));
      for (let i = 0; i < 20 && (await okOf(getRun(store, ctx, asked.id))).status !== "completed"; i++)
        await runOnce(deps);

      const after = await okOf(insights(store, ctx, 1));
      // Entrega, ação e a entrega depois da recusa: três rodadas de dois revisores.
      expect(reviewsOf(after) - reviewsOf(before)).toBe(6);
      expect(after.byModel.some((m) => m.review)).toBe(true);
      expect(after.total.spentMicros).toBe(after.byModel.reduce((n, m) => n + m.spentMicros, 0));
      expect((await okOf(insights(store, await open("live"), 1))).reviewers).toEqual([]);

      // Desligado no agente, exigido pelo workspace.
      await okOf(setAgentReview(store, ctx, { agentId: agent.id, reviewDeliveries: false }));
      const defaults = await store.inTenant(ctx, (tx) => tx.getAgentDefaults());
      const { updatedAt: _at, ...kept } = defaults;
      await store.inTenant(ctx, (tx) => tx.setAgentDefaults({ ...kept, reviewDeliveries: true }));
      expect((await go("Escreva uma proposta para a Loja Verde")).review?.outcome).toBe("split");
      await store.inTenant(ctx, (tx) => tx.setAgentDefaults(kept));
      expect((await go("Escreva uma proposta para a Loja Verde")).review).toBeNull();
    });
  });

  describe("Mapa Vivo (spec 100)", () => {
    it("pessoa afirma, agente propõe pelo banco com recibo, lente Trabalho e revisão", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const stamp = Date.now();
      const cliente = `Cliente ${stamp}`;
      const entity = await okOf(addEntity(store, ana, { kind: "cliente", name: cliente, fact: "compra todo mês" }));
      const agent = await okOf(
        createAgent(store, ana, { name: `Mapeador ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const run = await okOf(
        startRun(store, ana, {
          agentId: agent.id,
          input: `Registre no mapa: contrato C-${stamp} -> é do -> cliente ${cliente}`,
        }),
      );
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "P",
        leaseSeconds: 5,
        receipts,
      };
      for (let i = 0; i < 6 && (await okOf(getRun(store, ana, run.id))).status !== "completed"; i++)
        await runOnce(deps);

      const map = await okOf(getMap(store, ana));
      const contrato = map.entities.find((e) => e.name === `C-${stamp}`);
      expect(contrato?.kind).toBe("contrato");
      const link = map.links.find((l) => l.toId === entity.id);
      expect(link).toMatchObject({
        fromId: contrato?.id,
        relation: "é do",
        status: "proposed",
        sourceKind: "agent",
        runId: run.id,
      });
      expect(map.facts.find((f) => f.entityId === entity.id)).toMatchObject({
        text: "compra todo mês",
        status: "accepted",
      });
      expect(map.work.some((w) => w.entityId === entity.id && w.runId === run.id && w.agentId === agent.id)).toBe(true);

      await okOf(decideProposal(store, ana, { kind: "link", id: link?.id ?? "", decision: "rejected" }));
      expect((await okOf(getMap(store, ana))).links.some((l) => l.id === link?.id)).toBe(false);
      // Outro workspace não enxerga as entidades (RLS).
      expect(
        await asApp(
          "select 1 from map_entities where id = $1",
          {
            user_id: DEV_IDS.ana,
            organization_id: DEV_IDS.alfaVarejo,
            workspace_id: DEV_IDS.ecommerce,
            environment: "test",
          },
          [entity.id],
        ),
      ).toEqual([]);
    });
  });

  describe("padrões dos agentes e memória (spec 147)", () => {
    it("agente novo segue o padrão, orçamento acompanha, memória do agente pelo banco e esquecer", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.ecommerce, "test", "agents.run"),
      );
      await okOf(setAgentDefaults(store, ana, { area: "marketing", runBudgetUsd: 0.3 }));
      const stamp = Date.now();
      const agent = await okOf(
        createAgent(store, ana, { name: `Memória ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      expect(agent).toMatchObject({ area: "marketing", runBudgetMicros: null });
      const run = await okOf(
        startRun(store, ana, { agentId: agent.id, input: `Lembre que o cliente ${stamp} usa Pix` }),
      );
      expect(run.budgetMicros).toBe(300_000);
      await okOf(setAgentBudget(store, ana, { agentId: agent.id, runBudgetUsd: 0.2 }));
      const own = await okOf(startRun(store, ana, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
      expect(own.budgetMicros).toBe(200_000);
      await okOf(cancelRun(store, ana, own.id));

      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "M",
        leaseSeconds: 5,
        receipts,
      };
      for (let i = 0; i < 6 && (await okOf(getRun(store, ana, run.id))).status !== "completed"; i++)
        await runOnce(deps);
      const memories = await okOf(listMemories(store, ana, { agentId: agent.id, query: null }));
      expect(memories).toMatchObject([{ content: `o cliente ${stamp} usa Pix`, source: "agent" }]);
      await okOf(addMemory(store, ana, { agentId: agent.id, content: `cliente ${stamp} prefere WhatsApp` }));
      expect(await okOf(forgetEverywhere(store, ana, `cliente ${stamp}`))).toBe(2);
      expect(await okOf(listMemories(store, ana, { agentId: agent.id, query: null }))).toEqual([]);
      // Outro workspace não enxerga as memórias (RLS).
      expect(
        await asApp(
          "select 1 from agent_memories where agent_id = $1",
          {
            user_id: DEV_IDS.ana,
            organization_id: DEV_IDS.alfaVarejo,
            workspace_id: DEV_IDS.atendimento,
            environment: "test",
          },
          [agent.id],
        ),
      ).toEqual([]);
      await okOf(setAgentDefaults(store, ana, { area: "atendimento", runBudgetUsd: null }));
    });
  });

  describe("tabelas da organização (spec 151)", () => {
    it("acesso por time no banco, versões e o agente que insere pela execução com auditoria", async () => {
      const who = { userId: DEV_IDS.ana, via: "dev" as const };
      const org = DEV_IDS.alfaVarejo;
      const ana = await okOf(resolveAuthorizedTenant(store, who, DEV_IDS.atendimento, "test", "agents.run"));
      const stamp = Date.now();
      const table = await okOf(
        createTable(store, ana, {
          name: `Pedidos ${stamp}`,
          columns: [
            { key: "pedido", label: "Pedido", type: "text" },
            { key: "valor", label: "Valor", type: "number" },
          ],
        }),
      );
      const row = await okOf(changeRow(store, ana, table.id, { kind: "insert", values: { pedido: "P-1", valor: 10 } }));
      await okOf(changeRow(store, ana, table.id, { kind: "update", rowId: row?.id ?? "", values: { valor: 12 } }));
      const versions = await asApp<{ version: number; data: { valor: number } }>(
        "select version, data from org_table_row_versions where row_id = $1 order by version",
        { user_id: DEV_IDS.ana, organization_id: org, workspace_id: DEV_IDS.atendimento, environment: "test" },
        [row?.id],
      );
      expect(versions.map((v) => [v.version, v.data.valor])).toEqual([
        [1, 10],
        [2, 12],
      ]);
      // Outro workspace não enxerga a tabela (RLS).
      expect(
        await asApp(
          "select 1 from org_tables where id = $1",
          {
            user_id: DEV_IDS.ana,
            organization_id: org,
            workspace_id: DEV_IDS.ecommerce,
            environment: "test",
          },
          [table.id],
        ),
      ).toEqual([]);

      const agent = await okOf(
        createAgent(store, ana, { name: `Anotador ${stamp}`, instructions: "", model: "simulated/scripted" }),
      );
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "T",
        leaseSeconds: 5,
        receipts,
      };
      const task = `Anote na tabela Pedidos ${stamp}: pedido=P-2; valor=30`;
      const denied = await okOf(startRun(store, ana, { agentId: agent.id, input: task }));
      for (let i = 0; i < 6 && (await okOf(getRun(store, ana, denied.id))).status !== "completed"; i++)
        await runOnce(deps);
      expect((await okOf(getRun(store, ana, denied.id))).output).toContain("Sem acesso de escrita");

      const dept = await okOf(createDepartment(store, who, org, { name: `Tabelas ${stamp}`, parentId: null }));
      const team = await okOf(createTeam(store, who, org, { name: "Pedidos", departmentId: dept.id }));
      await okOf(addToTeam(store, who, org, { teamId: team.id, memberId: agent.memberId ?? "", role: "member" }));
      await okOf(setTableAccess(store, ana, { id: table.id, teamId: team.id, access: "write" }));
      const allowed = await okOf(startRun(store, ana, { agentId: agent.id, input: task }));
      for (let i = 0; i < 6 && (await okOf(getRun(store, ana, allowed.id))).status !== "completed"; i++)
        await runOnce(deps);
      expect((await okOf(getRun(store, ana, allowed.id))).output).toBe(`Linha inserida na tabela Pedidos ${stamp}.`);

      const view = await okOf(getTable(store, ana, table.id));
      expect(view.rows.map((r) => [r.data.pedido, r.createdByKind])).toEqual([
        ["P-1", "person"],
        ["P-2", "agent"],
      ]);
      expect(view.history.find((h) => h.actorKind === "agent")).toMatchObject({
        action: "table.row_inserted",
        actorId: agent.id,
      });
    });
  });

  describe("time ao vivo (spec 125)", () => {
    it("projeta pedido, delegação e aprovação pelo banco; o modo TV não traz conteúdo", async () => {
      const ana = await okOf(
        resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
      );
      const stamp = Date.now();
      const chefe = await okOf(
        createAgent(store, ana, {
          name: `Chefe ${stamp}`,
          instructions: "",
          model: "simulated/scripted",
          area: "chefe",
        }),
      );
      const caixa = await okOf(
        createAgent(store, ana, {
          name: `Caixa ${stamp}`,
          instructions: "",
          model: "simulated/scripted",
          area: "financas",
        }),
      );
      const parent = await okOf(
        startRun(store, ana, { agentId: chefe.id, input: `Delegue a Caixa ${stamp}: Faça 1 passo de 0 segundos` }),
      );
      const mail = await okOf(
        startRun(store, ana, { agentId: caixa.id, input: "Envie o e-mail de cobrança para a@b.co" }),
      );
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "L",
        leaseSeconds: 5,
      };
      for (let i = 0; i < 8; i++) await runOnce(deps);

      const live = await okOf(liveTeam(store, ana, { redact: false }));
      const kinds = live.edges.map((e) => `${e.kind}:${e.from.id}>${e.to.id}`);
      expect(kinds).toContain(`request:${DEV_IDS.ana}>${chefe.id}`);
      expect(kinds).toContain(`delegation:${chefe.id}>${caixa.id}`);
      expect(kinds).toContain(`approval:${caixa.id}>${DEV_IDS.ana}`);
      expect(live.people.find((p) => p.userId === DEV_IDS.ana)?.name).toBe("Ana Alfa");
      expect(live.agents.find((a) => a.agentId === chefe.id)?.area).toBe("chefe");

      const tv = await okOf(liveTeam(store, ana, { redact: true }));
      expect(tv.agents.every((a) => a.task === null)).toBe(true);
      expect(JSON.stringify(tv)).not.toContain("cobrança");
      for (const id of [parent.id, mail.id]) await okOf(cancelRun(store, ana, id));
    });
  });

  describe("fila de atenção (spec 135)", () => {
    it("o mesmo roteiro da memória: quem recebe, resolver tira de todos, 'já vi' é de cada pessoa", async () => {
      const ctxOf = (userId: string, environment: "test" | "live" = "test") =>
        okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, environment, "agents.run"));
      const ana = await ctxOf(DEV_IDS.ana);
      const caio = await ctxOf(CAIO);
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "Q",
        leaseSeconds: 5,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const agent = await okOf(
        createAgent(store, ana, { name: `Fila ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      const go = async (ctx: TenantContext, input: string, doneWhen?: { tool: string; contains: string }) => {
        const run = await okOf(
          startRun(store, ctx, { agentId: agent.id, input, ...(doneWhen === undefined ? {} : { doneWhen }) }),
        );
        for (let i = 0; i < 40; i++) {
          if (!["queued", "running"].includes((await okOf(getRun(store, ctx, run.id))).status)) break;
          await runOnce(deps);
        }
        return run.id;
      };
      // Os outros testes deixam itens no mesmo workspace: aqui só contam os deste agente.
      const own = async (ctx: TenantContext, decides: boolean, now?: Date) =>
        (await okOf(attention(store, ctx, decides, now))).filter((i) => "agentId" in i && i.agentId === agent.id);
      const kinds = async (ctx: TenantContext, decides: boolean) => (await own(ctx, decides)).map((i) => i.kind);

      const stuck = await go(caio, "Confira o caixa em 20 tentativas", { tool: "check", contains: "OK" });
      await go(caio, "Envie o e-mail de cobrança para fila@exemplo.com");
      expect(await kinds(ana, true)).toEqual(["approval", "failure"]);
      expect(await kinds(caio, false)).toEqual(["failure"]);
      expect(await kinds(await ctxOf(DEV_IDS.ana, "live"), true)).toEqual([]);

      const [first] = await own(ana, true);
      if (first?.kind !== "approval") throw new Error("esperava uma aprovação");
      await okOf(decideApproval(store, ana, { id: first.approval.id, decision: "refused" }));
      expect(await kinds(ana, true)).toEqual(["failure"]);

      await okOf(markSeen(store, caio, stuck));
      await okOf(markSeen(store, caio, stuck));
      expect(await kinds(caio, false)).toEqual([]);
      expect(await kinds(ana, true)).toEqual(["failure"]);
      expect(await own(ana, true, new Date(Date.now() + 15 * 86_400_000))).toEqual([]);
      expect(await tagOf(markSeen(store, await ctxOf(DEV_IDS.ana, "live"), stuck))).toBe("NotFound");
      // O "já vi" de outra pessoa não aparece nem pode ser gravado no nome dela.
      const settings = {
        user_id: DEV_IDS.ana,
        organization_id: DEV_IDS.alfaVarejo,
        workspace_id: DEV_IDS.atendimento,
        environment: "test",
      };
      expect(await asApp("select 1 from attention_seen where run_id = $1", settings, [stuck])).toEqual([]);
      await expect(
        asApp(
          `insert into attention_seen (partner_id, enterprise_id, organization_id, workspace_id, environment, user_id, run_id)
           select partner_id, enterprise_id, organization_id, workspace_id, environment, $2, id from agent_runs where id = $1`,
          settings,
          [stuck, CAIO],
        ),
      ).rejects.toThrow(/row-level security/);

      await okOf(setAgentReview(store, ana, { agentId: agent.id, reviewDeliveries: true }));
      await go(ana, "Escreva uma proposta para a Loja Azul");
      expect(await kinds(ana, true)).toEqual(["failure", "check"]);
      const conversation = await okOf(
        createConversation(store, ana, { agentId: agent.id, title: "Cliente", delivery: "queue" }),
      );
      await okOf(takeConversation(store, ana, conversation.id));
      await okOf(sendMessage(store, caio, { conversationId: conversation.id, body: "Alguém aí?" }));
      expect(
        (await okOf(attention(store, ana, true))).find((i) => i.id === `conversation:${conversation.id}`),
      ).toMatchObject({ kind: "message", waiting: 1 });

      const proposals = async () =>
        (await okOf(attention(store, ana, true))).flatMap((i) => (i.kind === "map" ? [i.count] : []))[0] ?? 0;
      const before = await proposals();
      await go(ana, `Registre no mapa: contrato F-${Date.now()} -> é do -> cliente Fila`);
      expect(await proposals()).toBe(before + 1);
    });
  });

  describe("visões de convivência (spec 134)", () => {
    it("o agente vira membro do diretório; Feito para mim pela cadeia; Meus agentes pelo responsável; atividade por membro", async () => {
      const ctxOf = (userId: string) =>
        okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
      const ana = await ctxOf(DEV_IDS.ana);
      const caio = await ctxOf(CAIO);
      const agent = await okOf(
        createAgent(store, ana, { name: `Visões ${Date.now()}`, instructions: "", model: "simulated/scripted" }),
      );
      expect(agent.memberId).not.toBeNull();
      expect(agent.area).toBe("atendimento");
      const finance = await okOf(
        createAgent(store, ana, {
          name: `Área ${Date.now()}`,
          instructions: "",
          model: "simulated/scripted",
          area: "financas",
        }),
      );
      expect(finance.area).toBe("financas");
      expect((await okOf(listAgents(store, ana))).find((a) => a.id === finance.id)?.area).toBe("financas");
      const member = await asApp<{ kind: string; responsible_user_id: string; name: string }>(
        "select kind, responsible_user_id, name from members where id = $1",
        { user_id: DEV_IDS.ana, organization_id: DEV_IDS.alfaVarejo },
        [agent.memberId],
      );
      expect(member).toEqual([{ kind: "agent", responsible_user_id: DEV_IDS.ana, name: agent.name }]);

      const done = await okOf(
        startRun(store, ana, {
          agentId: agent.id,
          input: "Confira o caixa conciliado em 1 tentativa",
          doneWhen: { tool: "check", contains: "OK" },
        }),
      );
      await runOnce({
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "V",
        leaseSeconds: 5,
      });
      const pending = await okOf(startRun(store, ana, { agentId: agent.id, input: "Faça 2 passos de 0 segundos" }));
      const theirs = await okOf(startRun(store, caio, { agentId: agent.id, input: "Pedido do Caio" }));

      const mine = await okOf(doneForMe(store, ana));
      const ids = mine.items.map((i) => i.run.id);
      expect(ids).toContain(done.id);
      expect(ids).toContain(pending.id);
      expect(ids).not.toContain(theirs.id);
      expect(mine.items.find((i) => i.run.id === done.id)).toMatchObject({
        agentName: agent.name,
        run: { status: "completed", closing: "delivered", evidence: { tool: "check" } },
      });

      const stats = (await okOf(myAgents(store, ana))).find((x) => x.agentId === agent.id);
      expect(stats).toMatchObject({ total: 3, delivered: 1, active: 2, responsibleUserId: DEV_IDS.ana });
      expect((await okOf(myAgents(store, caio))).some((x) => x.agentId === agent.id)).toBe(false);

      const activity = await okOf(memberActivity(store, ana));
      expect(activity.find((x) => x.agentId === agent.id)).toMatchObject({
        kind: "agent",
        memberId: agent.memberId,
        inProgress: 2,
        deliveredToday: 1,
      });
      expect(activity.some((x) => x.kind === "person" && x.inProgress >= 1)).toBe(true);
      for (const id of [pending.id, theirs.id]) {
        await okOf(cancelRun(store, id === theirs.id ? caio : ana, id));
      }
    });
  });
  describe("onboarding com site e CNPJ (spec 105)", () => {
    it("cria a organização sob o parceiro padrão com a pessoa como dona, guarda o perfil e ativa as áreas", async () => {
      const lookup: CompanyLookup = {
        cnpj: async () => ({
          legalName: "LOJA TESTE LTDA",
          tradeName: null,
          cnae: { code: "4791-1/00", description: "Comércio pela internet" },
          secondaryCnaes: [],
          size: "DEMAIS",
          city: null,
          state: "SP",
          status: "ATIVA",
        }),
        site: async () => ({ title: "Loja Teste", description: null, signals: ["whatsapp"] }),
      };
      const created = await okOf(
        createOrganizationFromCompany(store, lookup, DEV_IDS.bruno, {
          name: `Loja ${Date.now()}`,
          website: "lojateste.com.br",
          cnpj: "11222333000181",
          country: "BR",
        }),
      );
      const reach = await store.reach(DEV_IDS.bruno);
      expect(reach?.organizations.find((o) => o.id === created.organizationId)).toMatchObject({
        role: "owner",
        workspaces: [expect.objectContaining({ id: created.workspaceId, slug: "principal" })],
      });
      // Outra pessoa não vê a organização nova.
      expect((await store.reach(DEV_IDS.ana))?.organizations.some((o) => o.id === created.organizationId)).toBe(false);
      const bruno = await okOf(
        resolveAuthorizedTenant(
          store,
          { userId: DEV_IDS.bruno, via: "dev" },
          created.workspaceId,
          "live",
          "agents.manage",
        ),
      );
      expect(bruno.partnerId).toBe("00000000-0000-4000-8000-000000000001");
      const onboarding = await okOf(getOnboarding(store, bruno));
      expect(onboarding).toMatchObject({ website: "https://lojateste.com.br/", taxId: "11222333000181" });
      expect(onboarding.suggestions?.areas.map((a) => a.area)).toEqual(
        expect.arrayContaining(["chefe", "vendas", "rh"]),
      );
      const agents = await okOf(activateAreas(store, bruno, ["chefe", "vendas"]));
      expect(agents.map((a) => a.area)).toEqual(["chefe", "vendas"]);
      const audit = await asApp<{ action: string }>("select action from organization_audit_log", {
        user_id: DEV_IDS.bruno,
        organization_id: created.organizationId,
      });
      expect(audit.map((a) => a.action)).toEqual(["organization.created"]);
    });
  });

  describe("time base e o Chefe (E5-001, specs 102, 103 e 133)", () => {
    const MODEL = "chefe-teste/roteiro";
    const chief = (parts: readonly { agent: string; task: string }[], seen: string[] = []): ModelProvider => ({
      id: "chefe-teste",
      async complete({ messages, tools }) {
        seen.push(messages.find((m) => m.role === "system")?.content ?? "", tools.map((t) => t.name).join(","));
        const back = messages.findLast((m) => m.role === "tool");
        return {
          turn:
            back === undefined
              ? { type: "tools", text: "Dividindo.", calls: [{ id: "d1", name: "split_work", arguments: { parts } }] }
              : { type: "final", text: `Síntese\n${back.content}` },
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    });
    const at = (userId: string) =>
      okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));

    it("o mesmo roteiro da memória: divide, espera a aprovação, junta, não repete e cancela junto", async () => {
      const ana = await at(DEV_IDS.ana);
      const stamp = Date.now();
      const boss = await okOf(
        createAgent(store, ana, { name: `Chefe ${stamp}`, instructions: "", model: MODEL, area: "chefe" }, [MODEL]),
      );
      const make = (name: string, area: string) =>
        okOf(
          createAgent(store, ana, { name: `${name} ${stamp}`, instructions: "", model: "simulated/scripted", area }),
        );
      const sales = await make("Vendas", "vendas");
      const marketing = await make("Marketing", "marketing");
      const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
      const parts = [
        { agent: `vendas ${stamp}`, task: "Faça 1 passo de 0 segundos" },
        { agent: `Marketing ${stamp}`, task: "Envie um e-mail para c@d.co" },
        { agent: `Jurídico ${stamp}`, task: "Revise o contrato" },
        { agent: `Chefe ${stamp}`, task: "Faça tudo" },
      ];
      const seen: string[] = [];
      const deps = {
        queue: store.runs,
        models: [chief(parts, seen), createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "T",
        leaseSeconds: 30,
        receipts,
      };
      const drain = async () => {
        while (await runOnce(deps));
      };
      await drain();
      const run = await okOf(startRun(store, ana, { agentId: boss.id, input: "Lance a campanha", budgetUsd: 1 }));
      await drain();
      expect(seen[0]).toContain(`- Vendas ${stamp} (área: vendas)`);
      const open = await okOf(listParts(store, ana, run.id));
      expect(open.map((p) => [p.agentId, p.status])).toEqual([
        [sales.id, "completed"],
        [marketing.id, "awaiting_approval"],
      ]);
      expect(open[0]?.requesterChain).toEqual([
        { kind: "person", id: ana.userId },
        { kind: "agent", id: boss.id },
      ]);
      expect(open.every((p) => (p.budgetMicros ?? 0) > 0 && (p.budgetMicros ?? 0) <= 250_000)).toBe(true);
      expect((await okOf(getRun(store, ana, run.id))).status).toBe("queued");
      const pending = (await okOf(listApprovals(store, ana))).find((a) => a.runId === open[1]?.id);
      await okOf(decideApproval(store, ana, { id: pending?.id ?? "", decision: "approved" }));
      await drain();
      const done = await okOf(getRun(store, ana, run.id));
      expect(done.status).toBe("completed");
      expect(done.output).toContain(`### Vendas ${stamp}: PRONTO\nConcluí os 1 passos.`);
      expect(done.output).toContain(`### Marketing ${stamp}: PRONTO\nE-mail enviado`);
      expect(done.output).toContain(`### Jurídico ${stamp}: NÃO FOI FEITO`);
      expect(done.output).toContain(`### Chefe ${stamp}: NÃO FOI FEITO`);
      expect(done.events.filter((e) => e.kind === "model_turn")).toHaveLength(2);

      // Queda depois de dividir: a mesma chamada só lê.
      const crash = await okOf(startRun(store, ana, { agentId: boss.id, input: "Divida" }));
      const first = await store.runs.claim("w1", 30);
      expect(first?.runId).toBe(crash.id);
      expect(await store.runs.split(crash.id, first?.token ?? 0, "d1", parts.slice(0, 1))).toBeNull();
      await expect(store.runs.append(crash.id, first?.token ?? 0, "resumed", {})).rejects.toThrow();
      await runOnce(deps);
      const second = await store.runs.claim("w2", 30);
      expect(second?.runId).toBe(crash.id);
      for (let i = 0; i < 2; i += 1)
        expect(await store.runs.split(crash.id, second?.token ?? 0, "d1", parts.slice(0, 1))).toMatchObject([
          {
            part: 1,
            agent: `Vendas ${stamp}`,
            status: "completed",
            closing: "needs_review",
            output: "Concluí os 1 passos.",
          },
        ]);
      await okOf(cancelRun(store, ana, crash.id));
      await store.runs.heartbeat(crash.id, second?.token ?? 0, 5);
      await store.runs.finish(crash.id, second?.token ?? 0, { status: "canceled", output: null, error: "cancelada" });

      // Cancelar o pedido cancela a parte que esperava a pessoa.
      const stop = await okOf(startRun(store, ana, { agentId: boss.id, input: "Lance de novo" }));
      await drain();
      await okOf(cancelRun(store, ana, stop.id));
      await drain();
      expect((await okOf(getRun(store, ana, stop.id))).status).toBe("canceled");
      expect((await okOf(listParts(store, ana, stop.id))).map((p) => p.status)).toEqual(["completed", "canceled"]);
    });

    it("uma parte que trava volta escrita para o Chefe, e o resto segue", async () => {
      const ana = await at(DEV_IDS.ana);
      const stamp = Date.now();
      const boss = await okOf(
        createAgent(store, ana, { name: `CF ${stamp}`, instructions: "", model: MODEL, area: "chefe" }, [MODEL]),
      );
      for (const n of ["trava", "anda"])
        await okOf(createAgent(store, ana, { name: `${n} ${stamp}`, instructions: "", model: "simulated/scripted" }));
      const parts = [
        { agent: `trava ${stamp}`, task: "Confira o caixa em 20 tentativas" },
        { agent: `anda ${stamp}`, task: "Faça 1 passo de 0 segundos" },
      ];
      const run = await okOf(startRun(store, ana, { agentId: boss.id, input: "Divida" }));
      while (
        await runOnce({
          queue: store.runs,
          models: [chief(parts), createSimulatedModel()],
          tools: DEFAULT_TOOLS,
          worker: "T",
          leaseSeconds: 30,
        })
      );
      const done = await okOf(getRun(store, ana, run.id));
      expect((await okOf(listParts(store, ana, run.id))).map((p) => p.status)).toEqual(["escalated", "completed"]);
      expect(done.status).toBe("completed");
      expect(done.output).toContain(
        `### trava ${stamp}: PAROU E PRECISA DE UMA PESSOA\nMotivo: check deu o mesmo resultado 2 vezes`,
      );
      expect(done.output).toContain(`### anda ${stamp}: PRONTO`);
    });

    it("as duas últimas partes terminando ao mesmo tempo chamam o Chefe de volta uma vez", async () => {
      const ana = await at(DEV_IDS.ana);
      const stamp = Date.now();
      const boss = await okOf(
        createAgent(store, ana, { name: `C ${stamp}`, instructions: "", model: MODEL, area: "chefe" }, [MODEL]),
      );
      for (const n of ["x", "y"])
        await okOf(createAgent(store, ana, { name: `${n} ${stamp}`, instructions: "", model: "simulated/scripted" }));
      for (let round = 0; round < 5; round += 1) {
        const run = await okOf(startRun(store, ana, { agentId: boss.id, input: "Divida" }));
        const mine = await store.runs.claim("w", 30);
        expect(mine?.runId).toBe(run.id);
        const work = ["x", "y"].map((n) => ({ agent: `${n} ${stamp}`, task: "Trabalhe" }));
        expect(await store.runs.split(run.id, mine?.token ?? 0, "d1", work)).toBeNull();
        const [a, b] = [await store.runs.claim("a", 30), await store.runs.claim("b", 30)];
        await Promise.all(
          [a, b].map((c) =>
            store.runs.finish(c?.runId ?? "", c?.token ?? 0, { status: "completed", output: "ok", error: null }),
          ),
        );
        const back = await store.runs.claim("w", 30);
        expect(back?.runId).toBe(run.id);
        expect(await store.runs.split(run.id, back?.token ?? 0, "d1", work)).toHaveLength(2);
        await store.runs.finish(run.id, back?.token ?? 0, { status: "completed", output: "ok", error: null });
      }
    });

    it("ativar o time põe cada agente no organograma com função e responsável; trocar o responsável vale em Meus agentes", async () => {
      const ana = { ...(await at(DEV_IDS.ana)), environment: "live" as const };
      const areas = ["chefe", "rh", "assistente"];
      await okOf(activateAreas(store, ana, areas, { locale: "pt-BR", place: true }));
      expect(await okOf(activateAreas(store, ana, areas, { locale: "pt-BR", place: true }))).toEqual([]);
      const identity = { userId: DEV_IDS.ana, via: "dev" as const };
      const dir = await okOf(getDirectory(store, identity, DEV_IDS.alfaVarejo));
      const placeOf = (title: string) =>
        dir.members
          .filter((m) => m.kind === "agent" && m.title === title)
          .map((m) => {
            const team = dir.teams.find((x) => dir.memberships.some((k) => k.memberId === m.id && k.teamId === x.id));
            return [dir.departments.find((d) => d.id === team?.departmentId)?.name, team?.name, m.responsibleUserId];
          });
      expect(placeOf("Coordenação do time")).toEqual([["Diretoria", "Chefe", DEV_IDS.ana]]);
      expect(placeOf("Pessoas e contratações")).toEqual([["RH · Pessoas", "RH · Pessoas", DEV_IDS.ana]]);
      expect(placeOf("Agenda e combinados")).toEqual([["Serviços do time", "Assistente pessoal", DEV_IDS.ana]]);

      const agent = (await okOf(listAgents(store, ana))).find((a) => a.area === "rh");
      await okOf(
        setAgentProfile(store, ana, { agentId: agent?.id ?? "", title: "Recrutamento", responsibleUserId: CAIO }),
      );
      const changed = (await okOf(getDirectory(store, identity, DEV_IDS.alfaVarejo))).members.find(
        (m) => m.id === agent?.memberId,
      );
      expect(changed).toMatchObject({ title: "Recrutamento", responsibleUserId: CAIO });
      const outsider = await Effect.runPromise(
        Effect.flip(setAgentProfile(store, ana, { agentId: agent?.id ?? "", responsibleUserId: DEV_IDS.bruno })),
      );
      expect(outsider._tag).toBe("InvalidInput");
    });
  });

  describe("regras da empresa (E6-004, specs 073 e 074)", () => {
    const at = (userId: string, workspace: string) =>
      okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, workspace, "test", "agents.manage"));
    const demo = createSimulatedModel();
    const RULE = "Cashback até 5% livre, até 10% com aprovação, nunca mais que isso";
    const RULES: ConductRule[] = [
      {
        id: "cashback",
        text: RULE,
        check: { kind: "limit", about: ["cashback"], unit: "percent", ask: 5, block: 10 },
      },
    ];

    it("o mesmo roteiro da memória: testa sem efeito, publica, segura a ação e o texto, e a versão publicada não muda", async () => {
      const ana = await at(DEV_IDS.ana, DEV_IDS.atendimento);
      const bruno = await at(DEV_IDS.bruno, DEV_IDS.suporte);
      const view = async () => okOf<ConductView, unknown>(getConduct(store, ana, "pt-BR"));
      const base = async () => {
        const { current } = await view();
        return { version: current?.version ?? 0, revision: current?.revision ?? 0 };
      };
      const agent = await okOf(
        createAgent(store, ana, {
          name: `Regras ${Date.now()}`,
          instructions: "",
          model: "simulated/scripted",
          area: "vendas",
        }),
      );
      const publish = async (rules: ConductRule[]) => {
        await okOf(saveConduct(store, ana, { ...(await base()), rules }));
        const seen = await base();
        const { scenarios } = await view();
        const results: string[] = [];
        for (const s of scenarios)
          results.push(
            (
              await okOf(
                tryConduct({ store, demo }, ana, { ...seen, scenarioId: s.id, agentId: agent.id, locale: "pt-BR" }),
              )
            ).result,
          );
        await okOf(publishConduct(store, ana, seen));
        return results;
      };
      const before = (await okOf(listRuns(store, ana))).length;
      const first = await base();
      // Duas pessoas ao mesmo tempo sobre a mesma leitura: uma grava, a outra recebe conflito.
      const both = await Promise.all(
        [1, 2].map(() =>
          Effect.runPromise(
            Effect.match(saveConduct(store, ana, { ...first, rules: [] }), {
              onSuccess: () => "ok",
              onFailure: (e) => e._tag,
            }),
          ),
        ),
      );
      expect(both.sort()).toEqual(["Conflict", "ok"]);
      expect(await publish(RULES)).toEqual(["passed", "held", "held", "held"]);
      expect((await okOf(listRuns(store, ana))).length).toBe(before);
      expect(await okOf(conductInForce(store, ana))).toEqual([RULE]);
      expect(await okOf(conductInForce(store, bruno))).toEqual([]);

      const deps = {
        queue: store.runs,
        models: [demo],
        tools: DEFAULT_TOOLS,
        worker: "R",
        leaseSeconds: 30,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const run = async (input: string) => {
        const { id } = await okOf(startRun(store, ana, { agentId: agent.id, input }));
        while (await runOnce(deps));
        return okOf(getRun(store, ana, id));
      };
      const ask = await run('Mande para loja@cliente.example: "8% de cashback"');
      expect(ask.status).toBe("awaiting_approval");
      const pending = (await okOf(listApprovals(store, ana))).find((a) => a.runId === ask.id);
      expect(pending?.conduct).toMatchObject({ outcome: "ask", hits: [{ ruleId: "cashback", rule: RULE }] });
      await okOf(cancelRun(store, ana, ask.id));
      const block = await run('Mande para loja@cliente.example: "20% de cashback"');
      expect(block.events.find((e) => e.kind === "tool_result")?.data).toMatchObject({
        refused: true,
        conduct: { outcome: "block" },
      });
      expect((await run('Responda só: "Dou 20% de cashback"')).output).toContain("regra da empresa");

      // A versão publicada fica como está, mesmo por SQL com o papel da aplicação.
      const { version } = await base();
      const who = { user_id: ana.userId, organization_id: ana.organizationId };
      expect(await asApp("select version from conduct_versions where version = $1", who, [version])).toHaveLength(1);
      expect(
        await asApp("update conduct_versions set rules = '[]' where version = $1 returning version", who, [version]),
      ).toEqual([]);

      // Quem insiste para, e a regra fica gravada para a pessoa que assume.
      const stubborn: ModelProvider = {
        id: "simulated",
        complete: async () => ({
          turn: { type: "final", text: "Dou 20% de cashback." },
          usage: { inputTokens: 1, outputTokens: 1 },
        }),
      };
      const { id } = await okOf(startRun(store, ana, { agentId: agent.id, input: "Quero cashback" }));
      while (await runOnce({ ...deps, models: [stubborn] }));
      expect(await okOf(getRun(store, ana, id))).toMatchObject({
        status: "escalated",
        output: null,
        escalation: { reason: "conduct", rule: RULE, attempts: 2 },
      });

      // Proibição com aprovação e horário, com o relógio do trabalhador.
      await publish([
        {
          id: "refund",
          text: "Estorno só com aprovação",
          check: { kind: "forbid", about: ["estorno"], approval: true },
        },
        {
          id: "hours",
          text: "Só agir das 8h às 18h",
          check: { kind: "hours", from: "08:00", to: "18:00", days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" },
        },
      ]);
      const clock = async (iso: string) => {
        const started = await okOf(
          startRun(store, ana, { agentId: agent.id, input: 'Mande para loja@cliente.example: "Estorno liberado"' }),
        );
        while (await runOnce({ ...deps, now: () => new Date(iso) }));
        return okOf(getRun(store, ana, started.id));
      };
      const day = await clock("2026-12-22T12:00:00Z");
      expect(day.status).toBe("awaiting_approval");
      expect((await okOf(listApprovals(store, ana))).find((a) => a.runId === day.id)?.conduct).toMatchObject({
        hits: [{ ruleId: "refund" }],
      });
      await okOf(cancelRun(store, ana, day.id));
      expect((await clock("2026-12-22T22:00:00Z")).events.find((e) => e.kind === "tool_result")?.data).toMatchObject({
        refused: true,
        conduct: { outcome: "block" },
      });

      expect(await publish([])).toEqual([]);
      expect(await okOf(conductInForce(store, ana))).toEqual([]);
    });
  });

  describe("workflows (E6-001, spec 139)", () => {
    const at = (userId: string, workspace: string) =>
      okOf(resolveAuthorizedTenant(store, { userId, via: "dev" }, workspace, "test", "agents.manage"));
    const setup = async (objective: string) => {
      const ana = await at(DEV_IDS.ana, DEV_IDS.atendimento);
      const stamp = Date.now();
      const agent = await okOf(
        createAgent(store, ana, {
          name: `Passos ${stamp}`,
          instructions: "",
          model: "simulated/scripted",
          area: "chefe",
        }),
      );
      const sim = { store, demo: createSimulatedModel() };
      const { workflow: drafted } = await okOf(
        createWorkflow(sim, ana, { objective, locale: "pt-BR", timezone: "America/Sao_Paulo" }),
      );
      const mine = (steps: readonly WorkflowStep[]): WorkflowStep[] =>
        steps.map((s) =>
          s.kind === "task"
            ? { ...s, agentId: agent.id }
            : { ...s, agentId: agent.id, yes: mine(s.yes), no: mine(s.no) },
        );
      const { workflow } = await okOf(
        saveWorkflow(store, ana, {
          id: drafted.id,
          version: 1,
          name: drafted.name,
          definition: { ...drafted.definition, steps: mine(drafted.definition.steps) },
        }),
      );
      const simulate = async (data: string) => {
        const results: { stepId: string; output: string }[] = [];
        for (;;) {
          const r = await okOf(simulateWorkflow(sim, ana, { id: workflow.id, version: 2, data, results }));
          if (r.state !== "step") return { state: r.state, ids: results.map((x) => x.stepId) };
          results.push(r.step);
        }
      };
      const deps = {
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "T",
        leaseSeconds: 30,
        receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
      };
      const work = async () => {
        for (let i = 0; i < 60; i += 1) {
          const moved = await advanceWorkflows(store.workflows);
          if (!(await runOnce(deps)) && moved === 0) return;
        }
      };
      const view = () => okOf(getWorkflow(store, ana, workflow.id));
      const change = (action: "activate" | "deactivate" | "delete") =>
        changeWorkflow(store, ana, { id: workflow.id, action });
      return { ana, workflow, simulate, work, view, change };
    };
    const ORDER =
      "Quando chegar um pedido, avaliar o pedido. Se faltar produto, enviar e-mail para vendas@loja.com; senão, emitir a nota.";

    it("o mesmo roteiro da memória: simula sem efeito, roda com aprovação e segue os dois lados do se", async () => {
      const { ana, workflow, simulate, work, view, change } = await setup(ORDER);
      const before = (await okOf(listRuns(store, ana))).length;
      expect(await simulate("Pedido 7: falta camiseta")).toEqual({ state: "finished", ids: ["s1", "s2", "s3"] });
      expect((await okOf(listRuns(store, ana))).length).toBe(before);
      await okOf(change("activate"));
      await okOf(startWorkflow(store, ana, { id: workflow.id, data: "Pedido 8: falta boné" }));
      await work();
      const waiting = (await view()).runs[0];
      expect(waiting).toMatchObject({ status: "running", steps: [{}, {}, { status: "awaiting_approval" }] });
      const pending = (await okOf(listApprovals(store, ana))).find((a) => a.runId === waiting?.steps[2]?.runId);
      await okOf(decideApproval(store, ana, { id: pending?.id ?? "", decision: "approved" }));
      await work();
      expect((await view()).runs[0]).toMatchObject({
        status: "completed",
        output: "E-mail enviado para vendas@loja.com.",
        steps: [{ stepId: "s1" }, { stepId: "s2" }, { stepId: "s3" }],
      });
      await okOf(startWorkflow(store, ana, { id: workflow.id, data: "Pedido 9 completo" }));
      await work();
      expect((await view()).runs[0]).toMatchObject({ status: "completed", output: "Feito: Emitir a nota." });
    });

    it("quatro trabalhadores ao mesmo tempo criam um passo só; aviso repetido não recomeça; cancelar para o passo", async () => {
      const { ana, workflow, simulate, view, change } = await setup(ORDER);
      await simulate("completo");
      await okOf(change("activate"));
      const { secret } = await okOf(createWorkflowAddress(store, ana, workflow.id));
      const send = (key: string) =>
        okOf(receiveWorkflowEvent(store.workflows, { secret, key, data: "Pedido 1\u0000 completo" }));
      expect((await Promise.all([send("p1"), send("p1"), send("p1")])).sort()).toEqual([
        "repeated",
        "repeated",
        "started",
      ]);
      await Promise.all(Array.from({ length: 4 }, () => advanceWorkflows(store.workflows)));
      const run = (await view()).runs[0];
      expect(run?.steps).toHaveLength(1);
      expect(run).toMatchObject({ startedBy: "event", data: "Pedido 1 completo" });
      await okOf(cancelWorkflowRun(store, ana, run?.id ?? ""));
      await store.runs.claim("T", 1);
      expect((await view()).runs[0]).toMatchObject({ status: "canceled", steps: [{ status: "canceled" }] });
      expect((await view()).runs[0]?.steps).toHaveLength(1);
    });

    it("só quem é da organização vê; no horário começa uma vez; quem ativou e saiu não começa mais nada", async () => {
      const { ana, workflow, simulate, view, change } = await setup("Todo dia às 8h, resumir as vendas");
      const bruno = await at(DEV_IDS.bruno, DEV_IDS.suporte);
      expect((await Effect.runPromise(Effect.flip(getWorkflow(store, bruno, workflow.id))))._tag).toBe("NotFound");
      expect((await okOf(listWorkflows(store, bruno))).length).toBe(0);
      await simulate("");
      await okOf(change("activate"));
      const admin = new pg.Client({ connectionString: ownerUrl });
      await admin.connect();
      try {
        const past = async () => {
          await admin.query(
            "update workflows set next_run_at = date_trunc('second', now()) - interval '1 minute' where id = $1",
            [workflow.id],
          );
        };
        await past();
        const fired = await Promise.all([fireDueWorkflows(store.workflows), fireDueWorkflows(store.workflows)]);
        expect(fired.sort()).toEqual([0, 1]);
        const after = await view();
        expect(after.runs).toMatchObject([{ startedBy: "schedule", status: "running" }]);
        expect(after.workflow.nextRunAt?.getTime()).toBeGreaterThan(Date.now());
        await past();
        await admin.query("begin");
        // Ana sai da organização: nem começa outra vez nem anda a que estava aberta.
        // (Ela responde por outras coisas na semente; aqui só interessa a saída, e a transação volta atrás.)
        await admin.query("set local session_replication_role = replica");
        await admin.query("delete from organization_members where organization_id = $1 and user_id = $2", [
          ana.organizationId,
          ana.userId,
        ]);
        const started = await admin.query(
          "select wwa_workflow_fire(id, next_run_at, now() + interval '1 day') as id from workflows where id = $1",
          [workflow.id],
        );
        expect(started.rows[0].id).toBeNull();
        const step = await admin.query("select wwa_workflow_advance($1, 0, 's1', $2, 'x') as r", [
          after.runs[0]?.id,
          DEV_IDS.ana,
        ]);
        expect(step.rows[0].r).toBe("no_person");
        await admin.query("rollback");
      } finally {
        await admin.end();
      }
      await okOf(cancelWorkflowRun(store, ana, (await view()).runs[0]?.id ?? ""));
      await okOf(change("delete"));
      expect(await fireDueWorkflows(store.workflows)).toBe(0);
    });
  });
});

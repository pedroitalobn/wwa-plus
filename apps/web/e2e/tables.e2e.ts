import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav, startConversation } from "./nav.ts";

/**
 * Spec 151 ponta a ponta (E6-006): criar uma tabela, inserir e editar pela tela, dar acesso a um time, fazer um agente do time inserir
 * linhas e ver a auditoria; quem está no time só com leitura vê sem poder editar. Com o trabalhador real. Precisa do banco semeado.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
const ANA = "00000000-0000-4000-8000-00000000aaaa";
const CAIO = "00000000-0000-4000-8000-00000000cccc";
const ORG = "00000000-0000-4000-8000-0000000000a1";
const WORKSPACE = "00000000-0000-4000-8000-00000000a101";
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "200", WWA_WORKER_CONCURRENCY: "2" },
    stdio: "ignore",
  });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

/** Chamada da API como Ana, para montar o time (a tela do diretório tem o próprio e2e). */
async function rpc<T>(page: Page, path: string, json: unknown): Promise<T> {
  const r = await page.request.post(`${API}/rpc/${path}`, {
    data: { json },
    headers: { "x-wwa-dev-user": ANA, "x-wwa-workspace": WORKSPACE, "x-wwa-environment": "test" },
  });
  expect(r.status(), `${path}: ${await r.text()}`).toBe(200);
  return ((await r.json()) as { json: T }).json;
}

async function enterAs(page: Page, user: string, workspace: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: user });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await page.getByTestId("env-test").click();
}

test("tabela com acesso por time: agente do time insere, auditoria mostra, leitor não edita", async ({ page }) => {
  const stamp = Date.now();
  const name = `Pedidos ${stamp}`;
  const agentName = `Anotador ${stamp}`;
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");

  // Criar a tabela pela tela.
  await nav(page, "nav-tabelas");
  await page.getByTestId("tabela-nome").fill(name);
  await page.getByTestId("coluna-rotulo").nth(0).fill("Pedido");
  await page.getByTestId("coluna-mais").click();
  await page.getByTestId("coluna-rotulo").nth(1).fill("Valor");
  await page.getByTestId("coluna-tipo").nth(1).selectOption("number");
  await page.getByTestId("coluna-mais").click();
  await page.getByTestId("coluna-rotulo").nth(2).fill("Pago");
  await page.getByTestId("coluna-tipo").nth(2).selectOption("boolean");
  await page.getByTestId("tabela-criar").click();
  const opened = page.getByTestId("tabela-aberta");
  await expect(opened).toContainText(name);
  await expect(opened.getByTestId("tabela-acesso")).toHaveText("Dono da estrutura");

  // Inserir e editar (nova versão).
  const form = opened.getByTestId("linha-nova");
  await form.getByTestId("campo-pedido").fill("P-1");
  await form.getByTestId("campo-valor").fill("120");
  await form.getByTestId("campo-pago").selectOption("false");
  await form.getByTestId("linha-inserir").click();
  const first = opened.getByTestId("tabela-linha").filter({ hasText: "P-1" });
  await expect(first).toContainText("v1");
  await first.getByTestId("linha-editar").click();
  const edit = opened.getByTestId("linha-edicao");
  await edit.getByTestId("campo-pago").selectOption("true");
  await edit.getByTestId("linha-salvar").click();
  await expect(opened.getByTestId("tabela-linha").filter({ hasText: "P-1" })).toContainText("Sim");
  await expect(opened.getByTestId("tabela-linha").filter({ hasText: "P-1" })).toContainText("v2");

  // Um time com o Caio (leitura) e um time com o agente (escrita).
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agentName);
  const dept = await rpc<{ id: string }>(page, "departments/create", { organizationId: ORG, name: `Tabelas ${stamp}` });
  const readers = await rpc<{ id: string }>(page, "teams/create", {
    organizationId: ORG,
    name: `Leitura ${stamp}`,
    departmentId: dept.id,
  });
  const writers = await rpc<{ id: string }>(page, "teams/create", {
    organizationId: ORG,
    name: `Escrita ${stamp}`,
    departmentId: dept.id,
  });
  const members = (
    await rpc<{ members: { id: string; userId: string | null; kind: string; name: string | null }[] }>(
      page,
      "directory/get",
      {
        organizationId: ORG,
      },
    )
  ).members;
  const caio = members.find((m) => m.userId === CAIO)?.id ?? "";
  const bot = members.find((m) => m.kind === "agent" && m.name === agentName)?.id ?? "";
  await rpc(page, "memberships/add", { organizationId: ORG, teamId: readers.id, memberId: caio });
  await rpc(page, "memberships/add", { organizationId: ORG, teamId: writers.id, memberId: bot });

  // O dono dá os acessos pela tela.
  await nav(page, "nav-tabelas");
  await page.getByTestId("tabela-item").filter({ hasText: name }).click();
  const owner = page.getByTestId("tabela-dono");
  await owner.getByTestId("acesso-time").selectOption({ label: `Escrita ${stamp}` });
  await owner.getByTestId("acesso-nivel").selectOption("write");
  await owner.getByTestId("acesso-salvar").click();
  await expect(owner.getByTestId("tabela-acesso-time").filter({ hasText: `Escrita ${stamp}` })).toContainText(
    "Pode editar",
  );
  await owner.getByTestId("acesso-time").selectOption({ label: `Leitura ${stamp}` });
  await owner.getByTestId("acesso-nivel").selectOption("read");
  await owner.getByTestId("acesso-salvar").click();
  await expect(owner.getByTestId("tabela-acesso-time").filter({ hasText: `Leitura ${stamp}` })).toContainText(
    "Só leitura",
  );

  // O agente do time insere uma linha pela execução.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agentName });
  await page.getByTestId("agente-tarefa").fill(`Anote na tabela ${name}: pedido=P-2; valor=80; pago=false`);
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agentName }).first();
  await expect(run.getByTestId("execucao-saida")).toHaveText(`Linha inserida na tabela ${name}.`, { timeout: 20_000 });

  await nav(page, "nav-tabelas");
  await page.getByTestId("tabela-item").filter({ hasText: name }).click();
  const agentRow = opened.getByTestId("tabela-linha").filter({ hasText: "P-2" });
  await expect(agentRow).toContainText("Agente");
  await expect(agentRow).toContainText("80");
  const history = opened.getByTestId("tabela-historico");
  await expect(history.filter({ hasText: agentName })).toContainText("Inseriu uma linha");
  await expect(history.filter({ hasText: "Mudou o acesso de um time" })).toHaveCount(2);
  await expect(history.filter({ hasText: "Editou uma linha" })).toHaveCount(1);

  // Pela conversa (spec 170): perguntar pelas linhas e corrigir uma delas; a tela mostra a correção.
  const chat = page.getByTestId("conversa");
  await startConversation(page, agentName, `Perguntar ${stamp}`, `Consulte a tabela ${name}`);
  await expect(chat).toContainText("Soma: valor = 200.", { timeout: 20_000 });
  await chat.getByTestId("turno-passos").first().click();
  await expect(chat.getByTestId("turno-diario")).toContainText("Consultou as tabelas");
  await startConversation(
    page,
    agentName,
    `Corrigir ${stamp}`,
    `Corrija na tabela ${name} a linha de P-2: pago=true; valor=95`,
  );
  await expect(chat).toContainText(`Linha corrigida na tabela ${name}`, { timeout: 20_000 });
  await nav(page, "nav-tabelas");
  await page.getByTestId("tabela-item").filter({ hasText: name }).click();
  await expect(agentRow).toContainText("95");
  await expect(agentRow).toContainText("Sim");
  await expect(agentRow).toContainText("v2");
  await expect(history.filter({ hasText: agentName }).filter({ hasText: "Editou uma linha" })).toHaveCount(1);

  // Caio, no time de leitura, vê a tabela sem poder editar.
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await nav(page, "nav-tabelas");
  await page.getByTestId("tabela-item").filter({ hasText: name }).click();
  await expect(opened.getByTestId("tabela-acesso")).toHaveText("Só leitura");
  await expect(opened.getByTestId("tabela-linha")).toHaveCount(2);
  await expect(opened.getByTestId("linha-nova")).toHaveCount(0);
  await expect(opened.getByTestId("linha-editar")).toHaveCount(0);
  await expect(page.getByTestId("tabela-dono")).toHaveCount(0);
});

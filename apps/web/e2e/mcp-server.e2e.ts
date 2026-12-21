import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav } from "./nav.ts";

/**
 * Spec 116 ponta a ponta (E2-006): um cliente MCP com o SDK oficial conecta pelo endereço público, a pessoa aprova no navegador, o cliente
 * manda tarefa, para o agente e pede uma ação que só roda com a decisão de uma pessoa. O mesmo pelo terminal, com `wwa mcp`.
 */
const API = "http://localhost:4311";
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const WORKER = file("../../worker/src/main.ts");
const CLI = file("../../cli/src/main.ts");
const CLIENT = file("../../../packages/adapters/src/providers/mcp/server/client-check.ts");
const children: ChildProcess[] = [];
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "50", WWA_WORKER_CONCURRENCY: "2" },
    stdio: "ignore",
  });
});
test.afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
});
test.afterAll(() => {
  worker?.kill("SIGKILL");
});

/** Processo que fala por linhas: espera a próxima linha e escreve na entrada. */
function talk(args: string[], env: Record<string, string>, from: "stdout" | "stderr" = "stdout") {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  const lines = createInterface({ input: child[from] })[Symbol.asyncIterator]();
  const next = async () => {
    const r = await lines.next();
    if (r.done) throw new Error(`o processo terminou: ${args.join(" ")}`);
    return r.value;
  };
  const event = async () => JSON.parse(await next()) as Record<string, unknown> & { event: string };
  const call = async (name: string, input: Record<string, unknown> = {}) => {
    child.stdin.write(`${JSON.stringify({ name, arguments: input })}\n`);
    const r = await event();
    expect(r.event, JSON.stringify(r)).toBe("result");
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(String(r.text));
    } catch {}
    return { failed: r.failed as boolean, text: String(r.text), data };
  };
  return { child, next, event, call };
}

async function asAna(page: Page) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
}

test("um assistente conecta com a aprovação da pessoa, manda tarefa, e o que não se desfaz espera a decisão na Inbox", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const agentName = `Pesquisa ${Date.now()}`;
  await asAna(page);
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agentName);
  await nav(page, "nav-api");
  const url = (await page.getByTestId("clientes-endereco").textContent()) ?? "";
  expect(url).toBe(`${baseURL}/mcp`);

  // Conectar: o cliente descobre tudo pelo endereço; a pessoa confere e escolhe o nível.
  const assistant = talk([CLIENT], { WWA_MCP_URL: url });
  const asked = await assistant.event();
  expect(asked.event).toBe("authorize");
  await page.goto(String(asked.url));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assistente de teste quer usar os seus agentes");
  await expect(page.getByTestId("autorizar-destino")).toContainText("http://127.0.0.1:");
  await expect(page.getByTestId("autorizar-onde")).toHaveText("Alfa Varejo · Atendimento");
  await page.getByTestId("autorizar-nivel-manage").check();
  await page.getByTestId("autorizar-aprovar").click();
  const connected = await assistant.event();
  expect(connected).toMatchObject({ event: "connected", server: "wwa-plus" });
  expect(connected.tools).toEqual(
    expect.arrayContaining(["wwa_guide", "tasks_run", "agents_create", "emergency_stop"]),
  );
  expect(connected.tools).not.toContain("memory_forget");

  // Mandar uma tarefa e receber a resposta do agente.
  const { data: agents } = await assistant.call("agents_list");
  const agent = (agents.agents as { id: string; name: string }[]).find((a) => a.name === agentName);
  const task = await assistant.call("tasks_run", { agentId: agent?.id, task: "Faça 1 passo de 0 segundos" });
  expect(task.data).toMatchObject({ status: "completed" });

  // Ação que dá trabalho para desfazer: nada roda até a pessoa decidir, em frase e não em JSON.
  const newName = `Vendas ${Date.now()}`;
  const input = { name: newName, instructions: "Responde orçamentos", model: "simulated/scripted" };
  const pending = await assistant.call("agents_create", input);
  expect(pending.data).toMatchObject({ status: "pending_approval" });
  const requestId = pending.data.requestId;
  expect((await assistant.call("agents_list")).text).not.toContain(newName);
  await page.goto("/inbox");
  const card = page.getByTestId("pedido-cliente").filter({ hasText: newName });
  await expect(card).toContainText(`Criar o agente ${newName}`);
  await expect(card).toContainText("Assistente de teste");
  await card.getByTestId("pedido-aprovar").click();
  await expect(page.getByTestId("pedidos-clientes")).toContainText("Feito");
  expect((await assistant.call("request_status", { requestId })).data).toMatchObject({ status: "done" });
  expect((await assistant.call("agents_list")).text).toContain(newName);

  const refused = await assistant.call("agents_create", { ...input, name: `${newName} B` });
  await page
    .getByTestId("pedido-cliente")
    .filter({ hasText: `${newName} B` })
    .getByTestId("pedido-recusar")
    .click();
  await expect(page.getByTestId("pedidos-clientes")).toContainText("Recusado");
  expect((await assistant.call("request_status", { requestId: refused.data.requestId })).data).toMatchObject({
    status: "refused",
  });
  expect((await assistant.call("agents_list")).text).not.toContain(`${newName} B`);

  // Emergência: o cliente para o agente no meio do trabalho; a pessoa vê e retoma.
  const long = await assistant.call("tasks_run", {
    agentId: agent?.id,
    task: "Faça 20 passos de 1 segundo",
    waitSeconds: 0,
  });
  expect((await assistant.call("emergency_stop", { agentId: agent?.id })).data).toMatchObject({ agents: 1, runs: 1 });
  expect((await assistant.call("tasks_get", { taskId: long.data.taskId, waitSeconds: 20 })).data).toMatchObject({
    status: "cancelled",
  });
  await page.goto(`/agents/${agent?.id}`);
  await expect(page.getByTestId("agente-parado")).toBeVisible();
  expect((await assistant.call("tasks_run", { agentId: agent?.id, task: "oi" })).text).toContain("parado");
  await page.getByTestId("agente-retomar").click();
  await expect(page.getByTestId("agente-parar")).toBeVisible();
  const again = await assistant.call("tasks_run", { agentId: agent?.id, task: "Faça 1 passo de 0 segundos" });
  expect(again.data).toMatchObject({ status: "completed" });

  // Revogar corta na próxima chamada.
  await nav(page, "nav-api");
  const row = page
    .getByTestId("cliente")
    .filter({ has: page.getByTestId("cliente-revogar") })
    .first();
  await expect(row).toContainText("Assistente de teste");
  await row.getByTestId("cliente-revogar").click();
  await expect(page.getByTestId("clientes")).toContainText("Revogada");
  assistant.child.stdin?.write(`${JSON.stringify({ name: "agents_list", arguments: {} })}\n`);
  expect((await assistant.event()).event).not.toBe("result");
});

test("recusar devolve o motivo ao assistente e nenhum acesso é dado", async ({ page, baseURL }) => {
  await asAna(page);
  const assistant = talk([CLIENT], { WWA_MCP_URL: `${baseURL}/mcp` });
  await page.goto(String((await assistant.event()).url));
  await page.getByTestId("autorizar-recusar").click();
  expect(await assistant.event()).toMatchObject({ event: "error", error: "access_denied" });
  await page.waitForURL(/\/callback\?error=access_denied/);
  await page.goto("/authorize?request=00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("alert")).toContainText("não existe mais");
});

test("quem chega sem sessão entra primeiro e volta para o pedido do assistente", async ({ page, baseURL }) => {
  // Só em produção a entrada é obrigatória: a tela lê o ambiente do status da API.
  await page.route("**/rpc/system/status", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, json: { ...body.json, environment: "production" } } });
  });
  const assistant = talk([CLIENT], { WWA_MCP_URL: `${baseURL}/mcp` });
  await page.goto(String((await assistant.event()).url));
  await expect(page).toHaveURL(/\/sign-in$/);
  const email = `eva.mcp.${Date.now()}@exemplo.com`;
  await page.getByTestId("auth-switch").click();
  await page.getByTestId("auth-name").fill("Eva Teste");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(`senha-${randomUUID()}`);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toContainText(email);
  await page.goto((await page.getByTestId("dev-verify-link").getAttribute("href")) ?? "");
  await expect(page).toHaveURL(/\/authorize\?request=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assistente de teste quer usar os seus agentes");
  // Voltou uma vez só: abrir o início depois não leva de novo ao pedido.
  await page.goto("/");
  await expect(page.getByTestId("nav-user")).toHaveText("Eva Teste");
});

test("no terminal: wwa mcp login mostra o código, a pessoa confirma, e um cliente stdio usa a conexão", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60_000);
  await asAna(page);
  const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), "wwa-e2e-")), WWA_API_URL: String(baseURL), LANG: "pt_BR" };
  const login = talk([CLI, "mcp", "login"], env, "stderr");
  const code = /[A-Z]{4}-[A-Z]{4}/.exec(await login.next())?.[0] ?? "";
  expect(code).not.toBe("");
  // Digitado, e não pelo link: é o caso de quem está com o terminal em outra máquina.
  await page.goto("/pair");
  await page.getByTestId("parear-codigo").fill(code.toLowerCase());
  await page.getByTestId("parear-continuar").click();
  await expect(page.getByTestId("autorizar-destino")).toContainText("terminal");
  await page.getByTestId("autorizar-nivel-read").check();
  await page.getByTestId("autorizar-aprovar").click();
  await expect(page.getByTestId("autorizar-fim")).toContainText("Pode voltar para o terminal");
  expect(await login.next()).toContain("Conectado");

  const command = JSON.stringify([process.execPath, CLI, "mcp"]);
  const assistant = talk([CLIENT], { ...env, WWA_MCP_COMMAND: command });
  const connected = await assistant.event();
  expect(connected).toMatchObject({ event: "connected", server: "wwa-plus" });
  expect(connected.tools).toContain("agents_list");
  expect(connected.tools).not.toContain("tasks_run");
  expect((await assistant.call("connection_info")).data).toMatchObject({ readOnly: true, environment: "test" });
  expect((await assistant.call("emergency_stop")).failed).toBe(true);
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createAgent, startConversation } from "./nav.ts";

/**
 * Spec 118, história 4: agentes e conversas à esquerda, o chat no centro e o agente à direita. A coluna da direita mostra o arquivo que a
 * conversa produziu, troca o modelo, lembra se a pessoa a fechou e vira gaveta no celular. Precisa do banco migrado e semeado.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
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

test("três colunas: conversas, chat e os detalhes do agente com o que a conversa produziu", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Lia ${stamp}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent, "financas");

  await startConversation(page, agent, `Fechamento ${stamp}`, `Salve o arquivo contas-${stamp}.md com: Total ${stamp}`);
  const chat = page.getByTestId("conversa");
  const details = page.getByTestId("detalhes");
  await expect(details).toContainText(agent);
  await expect(details).toContainText("Finanças");

  // O arquivo aparece à direita e abre ali mesmo.
  const file = details.getByTestId("detalhes-arquivo").filter({ hasText: `contas-${stamp}.md` });
  await expect(file).toBeVisible({ timeout: 20_000 });
  await file.click();
  const preview = page.getByTestId("detalhes-previa");
  await expect(preview.locator("pre")).toHaveText(`Total ${stamp}`);
  await preview.getByRole("button", { name: "Fechar" }).click();
  await expect(preview).toHaveCount(0);

  // O chat fica entre as duas colunas, sem sobrepor nenhuma.
  const left = await page.locator("aside").first().boundingBox();
  const middle = await chat.boundingBox();
  const right = await page.locator("aside").last().boundingBox();
  if (left === null || middle === null || right === null) throw new Error("faltou uma coluna");
  expect(left.x + left.width).toBeLessThanOrEqual(middle.x);
  expect(middle.x + middle.width).toBeLessThanOrEqual(right.x);

  // A troca de modelo à direita vale também para o seletor da conversa.
  await details.getByTestId("detalhes-modelo").selectOption("team/quality");
  await expect(page.getByTestId("conversa-modelo")).toHaveValue("team/quality");

  // Todas as conversas, com busca pelo título ou pelo agente.
  await page.getByTestId("lateral-ver-conversas").click();
  const talks = page.getByTestId("lateral-conversas").getByTestId("lateral-conversa");
  await page.getByTestId("lateral-buscar").fill(agent.toUpperCase());
  await expect(talks).toHaveCount(1);
  await expect(talks).toContainText(`Fechamento ${stamp}`);
  await page.getByTestId("lateral-buscar").fill("nenhuma conversa se chama assim");
  await expect(talks).toHaveCount(0);

  // Fechar a coluna continua valendo depois de recarregar.
  await page.getByTestId("detalhes-abrir").click();
  await expect(details).toHaveCount(0);
  await page.reload();
  await expect(chat).toBeVisible();
  await expect(page.getByTestId("detalhes-abrir")).toHaveAttribute("aria-expanded", "false");
  await expect(details).toHaveCount(0);

  // No celular os detalhes abrem por cima, sem rolagem lateral.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(details).toBeHidden();
  await page.getByTestId("detalhes-abrir").click();
  await expect(details).toBeVisible();
  await expect(details.getByTestId("detalhes-modelo")).toHaveValue("team/quality");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
});

test("escrever enquanto a mensagem anterior é enviada não perde o texto", async ({ page }) => {
  const agent = `Rui ${Date.now()}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent);
  await startConversation(page, agent, "Rápido", "Faça 1 passo de 0 segundos");

  // O envio demora de propósito; a pessoa já escreve a próxima.
  await page.route("**/rpc/conversations/send", async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.continue();
  });
  const field = page.getByTestId("conversa-mensagem");
  await field.fill("primeira");
  await page.getByTestId("conversa-enviar").click();
  await field.fill("segunda");
  await expect(page.getByTestId("conversa-aviso")).toBeVisible();
  await expect(field).toHaveValue("segunda");
  await page.getByTestId("conversa-enviar").click();
  await expect(field).toHaveValue("");
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { devices, expect, type Page, test } from "@playwright/test";
import { createAgent } from "./nav.ts";

/**
 * Spec 135 ponta a ponta (E4-004): o pedido aparece nas duas telas da pessoa, ela aprova pelo navegador do celular e ele some do inbox aberto
 * no computador sem recarregar. Com API, banco e trabalhador reais.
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

/** Um workspace que os outros testes não usam para aprovações: a contagem da fila é só deste. */
async function asAna(page: Page) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · E-commerce" });
  await page.getByTestId("env-test").click();
}

async function run(page: Page, agent: string, task: string) {
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill(task);
  await page.getByTestId("agente-executar").click();
}

test("aprovar pelo celular tira o pedido do inbox aberto no computador, sem recarregar", async ({ page, browser }) => {
  const stamp = Date.now();
  const agent = `Fila ${stamp}`;
  const to = `fila-${stamp}@exemplo.com`;
  await asAna(page);
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent);
  await run(page, agent, `Envie o e-mail de cobrança para ${to}`);
  await page.getByTestId("nav-inbox").click();
  const onDesk = page.getByTestId("atencao").getByTestId("aprovacao").filter({ hasText: to });
  await expect(onDesk).toContainText(agent, { timeout: 20_000 });
  await expect(page.getByTestId("nav-inbox-total")).toBeVisible();
  await expect(page).toHaveTitle(/^\(\d+\) WWA\+$/);
  await page.evaluate(() => {
    document.body.dataset.same = "1";
  });

  const phone = await browser.newContext({
    ...devices["iPhone 15"],
    storageState: await page.context().storageState(),
  });
  try {
    const small = await phone.newPage();
    await small.goto("/");
    await small.getByTestId("atencao-pilula").tap();
    const onPhone = small.getByTestId("aprovacao").filter({ hasText: to });
    await expect(onPhone).toBeVisible();
    expect(await small.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await onPhone.getByTestId("aprovar").tap();
    await expect(onDesk).toHaveCount(0, { timeout: 5000 });
    await expect(onPhone).toHaveCount(0);
  } finally {
    await phone.close();
  }
  expect(await page.evaluate(() => document.body.dataset.same)).toBe("1");
  await page.getByTestId("nav-agentes").click();
  const execution = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(execution.getByTestId("execucao-status")).toHaveText("Concluída", { timeout: 20_000 });
});

test("tarefa que travou espera na fila até a pessoa dizer que viu", async ({ page }) => {
  const agent = `Trava ${Date.now()}`;
  await asAna(page);
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent);
  await run(page, agent, "Confira o caixa em 20 tentativas");
  await page.getByTestId("nav-inbox").click();
  const item = page.getByTestId("atencao-item").filter({ hasText: agent });
  await expect(item).toContainText("a mesma tentativa deu sempre o mesmo resultado", { timeout: 20_000 });
  await item.getByTestId("atencao-ja-vi").click();
  await expect(item).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("atencao")).toBeVisible();
  await expect(item).toHaveCount(0);
});

test("o app se instala na tela inicial: manifesto e ícones respondem", async ({ page, request, baseURL }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(new URL(href ?? "", baseURL).href)).json();
  expect(manifest).toMatchObject({ name: "WWA+", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) {
    const file = await request.get(new URL(icon.src, baseURL).href);
    expect(file.headers()["content-type"]).toBe("image/png");
  }
});

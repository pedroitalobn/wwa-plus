import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 043 ponta a ponta (E3-004): uma tarefa que repete o mesmo erro escala no segundo resultado igual, e o teto de gasto para uma
 * tarefa longa. Tudo pela tela, com o trabalhador real. Precisa do banco migrado e semeado.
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

async function openAgents(page: Page, agentName: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agentName);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: agentName })).toHaveCount(1);
  await page.getByTestId("agente-escolha").selectOption({ label: agentName });
}

test("tarefa que repete o mesmo erro escala para a pessoa no segundo resultado igual", async ({ page }) => {
  const name = `Conferente ${Date.now()}`;
  await openAgents(page, name);
  await page.getByTestId("agente-tarefa").fill("Confira a conciliação de 12/11 em 5 tentativas");
  await page.getByTestId("agente-executar").click();

  const run = page.getByTestId("execucao").filter({ hasText: name }).first();
  await expect(run.getByTestId("execucao-status")).toHaveText("Precisa de você", { timeout: 20_000 });
  const escalation = run.getByTestId("execucao-escalada");
  await expect(escalation).toContainText("O mesmo resultado apareceu 2 vezes em check");
  await expect(escalation).toContainText("ESPERADO diferença 0,00 · VISTO diferença 1.250,00");
  await run.getByRole("button", { name: "Ver diário" }).click();
  await expect(run.getByTestId("execucao-diario").getByText("Modelo respondeu")).toHaveCount(2);
  await expect(run.getByTestId("execucao-diario").getByText("Ferramenta concluiu")).toHaveCount(2);

  // A escalada fica na auditoria do ambiente, com o agente como autor.
  await page.getByTestId("nav-workspace").click();
  await page.getByTestId("tab-audit").click();
  const entry = page.getByTestId("audit-entry").filter({ hasText: "Escalou uma tarefa para uma pessoa" }).first();
  await expect(entry).toContainText("Agente");
});

test("o teto de gasto para uma tarefa longa", async ({ page }) => {
  const name = `Econômico ${Date.now()}`;
  await openAgents(page, name);
  await page.getByTestId("agente-tarefa").fill("Faça 20 passos de 0 segundos");
  await page.getByTestId("agente-teto").fill("0.005");
  await page.getByTestId("agente-executar").click();

  const run = page.getByTestId("execucao").filter({ hasText: name }).first();
  await expect(run.getByTestId("execucao-status")).toHaveText("Precisa de você", { timeout: 20_000 });
  await expect(run.getByTestId("execucao-escalada")).toContainText("Parou no teto de gasto");
  await expect(run.getByTestId("execucao-escalada")).toContainText("US$ 0,005");
  await expect(run.getByTestId("execucao-gasto")).toContainText("de US$ 0,005");
  await run.getByRole("button", { name: "Ver diário" }).click();
  const steps = run.getByTestId("execucao-diario").getByText("Ferramenta concluiu");
  await expect(steps.first()).toBeVisible();
  expect(await steps.count()).toBeLessThan(20);
});

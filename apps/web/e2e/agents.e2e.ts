import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Spec 010 ponta a ponta (E3-001): uma tarefa longa entra pela tela, o trabalhador é morto (SIGKILL) no meio e outro sobe; a
 * execução continua do ponto em que parou e termina, e a tela mostra a retomada. Precisa do banco migrado e semeado.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
const workers: ChildProcess[] = [];

const startWorker = () => {
  const child = spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "200", WWA_WORKER_CONCURRENCY: "2" },
    stdio: "ignore",
  });
  workers.push(child);
  return child;
};

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

test.afterAll(() => {
  for (const w of workers) w.kill("SIGKILL");
});

test("tarefa longa sobrevive à queda do trabalhador e termina pela tela", async ({ page }) => {
  test.setTimeout(90_000);
  const name = `Pesquisador ${Date.now()}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();

  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
  await page.getByTestId("agente-escolha").selectOption({ label: name });
  await page.getByTestId("agente-tarefa").fill("Faça 20 passos de 0.5 segundos");
  await page.getByTestId("agente-executar").click();

  const run = page.getByTestId("execucao").filter({ hasText: name }).first();
  await expect(run.getByTestId("execucao-status")).toHaveText("Na fila");
  await run.getByRole("button", { name: "Ver diário" }).click();

  // Primeiro trabalhador: executa alguns passos e é morto sem aviso.
  const first = startWorker();
  await expect(run.getByTestId("execucao-status")).toHaveText("Executando", { timeout: 15_000 });
  const steps = run.getByTestId("execucao-diario").getByText("Ferramenta concluiu");
  await expect.poll(() => steps.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  first.kill("SIGKILL");
  const beforeCrash = await steps.count();
  expect(beforeCrash).toBeLessThan(20);
  await expect(run.getByTestId("execucao-status")).toHaveText("Executando");

  // Outro trabalhador sobe, espera o aluguel vencer e continua do passo seguinte.
  startWorker();
  await expect(run.getByTestId("execucao-status")).toHaveText("Concluída", { timeout: 45_000 });
  await expect(run.getByTestId("execucao-saida")).toHaveText("Concluí os 20 passos.");
  await expect(run).toContainText("Retomada 1 vez(es) depois de uma queda");
  await expect(run.getByTestId("execucao-diario").getByText("Ferramenta concluiu")).toHaveCount(20);
  await expect(run.getByTestId("execucao-diario").getByText("Trabalhador assumiu")).toHaveCount(2);
});

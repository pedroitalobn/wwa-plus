import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 110 ponta a ponta (E3-002): "concluído quando" verificável; ENTREGUE só com evidência, PRECISA CONFERIR sem critério e
 * BLOQUEADO na falha repetida, escalando para a pessoa. Tudo pela tela, com o trabalhador real. Precisa do banco migrado e semeado.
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

async function start(page: Page, label: string, task: string, contains?: string) {
  const name = `${label} ${Date.now()}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
  await page.getByTestId("agente-escolha").selectOption({ label: name });
  await page.getByTestId("agente-tarefa").fill(task);
  if (contains !== undefined) {
    await page.getByTestId("criterio-ferramenta").selectOption("check");
    await page.getByTestId("criterio-texto").fill(contains);
  }
  await page.getByTestId("agente-executar").click();
  return page.getByTestId("execucao").filter({ hasText: name }).first();
}

test("ENTREGUE só com a evidência anexada; sem critério, PRECISA CONFERIR", async ({ page }) => {
  const delivered = await start(page, "Conciliador", "Confira o caixa conciliado em 1 tentativa", "OK");
  await expect(delivered.getByTestId("execucao-fechamento")).toHaveText("ENTREGUE", { timeout: 20_000 });
  await expect(delivered).toContainText("Concluído quando check devolver um resultado com “OK”");
  await expect(delivered.getByTestId("execucao-evidencia")).toContainText("Evidência: resultado de check");
  await expect(delivered.getByTestId("execucao-evidencia")).toContainText("OK o caixa conciliado");

  const loose = await start(page, "Solto", "Faça 1 passo de 0 segundos");
  await expect(loose.getByTestId("execucao-fechamento")).toHaveText("PRECISA CONFERIR", { timeout: 20_000 });
  await expect(loose.getByTestId("execucao-evidencia")).toHaveCount(0);
});

test("a mesma falha da verificação duas vezes fecha BLOQUEADO e escala para a pessoa", async ({ page }) => {
  const run = await start(page, "Apressado", "Faça 1 passo de 0 segundos", "OK");
  await expect(run.getByTestId("execucao-fechamento")).toHaveText("BLOQUEADO", { timeout: 20_000 });
  await expect(run.getByTestId("execucao-status")).toHaveText("Precisa de você");
  const escalation = run.getByTestId("execucao-escalada");
  await expect(escalation).toContainText("A verificação falhou igual 2 vezes");
  await expect(escalation).toContainText('Esperado: um resultado de check com "OK"');
  await expect(escalation).toContainText("Visto: nenhum resultado de check");
  await run.getByRole("button", { name: "Ver diário" }).click();
  await expect(run.getByTestId("diario-verification")).toHaveCount(1);
  await expect(run.getByTestId("execucao-evidencia")).toHaveCount(0);
});

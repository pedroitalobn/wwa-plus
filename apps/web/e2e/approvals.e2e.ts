import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 111 ponta a ponta (E3-003): ação sem desfazer pede aprovação; recusar não roda nada; aprovar roda e o recibo assinado aparece
 * conferido no diário e na auditoria. Tudo pela tela, com o trabalhador real. Precisa do banco migrado e semeado.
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

async function askEmail(page: Page, to: string) {
  const name = `Cobrança ${to}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
  await page.getByTestId("agente-escolha").selectOption({ label: name });
  await page.getByTestId("agente-tarefa").fill(`Envie o e-mail de cobrança para ${to}`);
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: name }).first();
  await expect(run.getByTestId("execucao-status")).toHaveText("Aguardando aprovação", { timeout: 20_000 });
  const approval = page.getByTestId("aprovacao").filter({ hasText: to });
  await expect(approval).toContainText("send_email");
  return { run, approval };
}

test("recusar uma ação sem desfazer não roda nada", async ({ page }) => {
  const to = `recusa-${Date.now()}@exemplo.com`;
  const { run, approval } = await askEmail(page, to);
  await approval.getByTestId("recusar").click();
  await expect(approval).toHaveCount(0);
  await expect(run.getByTestId("execucao-status")).toHaveText("Concluída", { timeout: 20_000 });
  await expect(run.getByTestId("execucao-saida")).toHaveText("Não enviei: a pessoa recusou o envio.");
  await run.getByRole("button", { name: "Ver diário" }).click();
  await expect(run.getByTestId("diario-approval")).toHaveCount(1);
  await expect(run.getByTestId("diario-receipt")).toHaveCount(0);
});

test("aprovar roda a ação uma vez e o recibo assinado aparece conferido no diário e na auditoria", async ({ page }) => {
  const to = `aprova-${Date.now()}@exemplo.com`;
  const { run, approval } = await askEmail(page, to);
  await approval.getByTestId("aprovar").click();
  await expect(run.getByTestId("execucao-status")).toHaveText("Concluída", { timeout: 20_000 });
  await expect(run.getByTestId("execucao-saida")).toHaveText(`E-mail enviado para ${to}.`);
  await run.getByRole("button", { name: "Ver diário" }).click();
  await expect(run.getByTestId("diario-receipt")).toHaveCount(1);
  await expect(run.getByTestId("diario-receipt")).toContainText("Recibo assinado");
  await expect(run.getByTestId("diario-receipt")).toContainText("assinatura conferida");

  await page.getByTestId("nav-workspace").click();
  await page.getByTestId("tab-audit").click();
  const entries = page.getByTestId("audit-entry");
  await expect(entries.filter({ hasText: "Executou uma ação com recibo assinado" }).first()).toContainText("Agente");
  await expect(entries.filter({ hasText: "Aprovou uma ação sem desfazer" }).first()).toContainText("Pessoa");
});

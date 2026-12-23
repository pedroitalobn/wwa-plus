import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav, startConversation } from "./nav.ts";

/**
 * Spec 132 ponta a ponta (E3-007): dois modelos revisam sem um ver o outro. Na entrega, a discordância fecha como PRECISA CONFERIR com os
 * pareceres lado a lado; num e-mail, os pareceres chegam junto do pedido e nada sai antes da pessoa. Com o trabalhador real e os revisores
 * de demonstração. Precisa do banco migrado e semeado.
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

async function openAs(page: Page, name: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, name);
}

test("entrega: os revisores discordam, fecha PRECISA CONFERIR e o painel mostra quem pegou", async ({ page }) => {
  const name = `Redator ${Date.now()}`;
  await openAs(page, name);
  await nav(page, "nav-meus-agentes");
  await page
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click();
  const toggle = page.getByTestId("agente-revisao");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeEnabled();

  await startConversation(page, name, "Proposta", "Escreva uma proposta para a Loja Azul");
  await expect(page.getByTestId("turno-fechamento")).toHaveText("PRECISA CONFERIR", { timeout: 20_000 });
  const review = page.getByTestId("revisao");
  await expect(review).toContainText("Os dois modelos discordam");
  await expect(review.getByTestId("parecer")).toHaveCount(2);
  await expect(review.locator('[data-verdict="approve"]')).toContainText("Aprovou");
  await expect(review.locator('[data-verdict="problem"]')).toContainText("R$ 4.800");
  await page.getByTestId("turno-passos").click();
  await expect(page.getByTestId("passo-revisao")).toContainText("discordaram");

  await nav(page, "nav-painel");
  await page.getByTestId("painel-aba-consumo").click();
  const values = page.locator('[data-testid="painel-revisor"][data-model="simulated/review-values"]');
  await expect(values).toContainText("Demonstração: confere valores");
  await expect(values.locator("td").nth(3)).not.toHaveText("0");
  await expect(page.getByTestId("painel-modelo").filter({ hasText: "Revisão" }).first()).toBeVisible();
});

test("e-mail: o pedido chega com os dois pareceres e nada sai antes da pessoa", async ({ page }) => {
  const name = `Cobrança ${Date.now()}`;
  const to = `garantia-${Date.now()}@exemplo.com`;
  await openAs(page, name);
  await startConversation(page, name, "Aviso", `Envie o e-mail de garantia para ${to}`);
  const approval = page.getByTestId("aprovacao");
  await expect(approval).toContainText(to, { timeout: 20_000 });
  await expect(approval.getByTestId("parecer")).toHaveCount(2);
  await expect(approval.locator('[data-verdict="problem"]')).toContainText("Promete algo que a tarefa não autoriza");
  await expect(page.getByTestId("turno")).toHaveAttribute("data-status", "awaiting_approval");
  await approval.getByTestId("recusar").click();
  await expect(page.getByTestId("turno-resposta")).toContainText("Não enviei: a pessoa recusou o envio.", {
    timeout: 20_000,
  });
});

test("workspace: exigir revisão de todos aparece no agente, que não pode desligar", async ({ page }) => {
  const name = `Exigente ${Date.now()}`;
  await openAs(page, name);
  await nav(page, "nav-ajustes");
  await page.getByTestId("ajustes-item-padroes").click();
  const everywhere = page.getByTestId("padrao-revisao");
  await everywhere.check();
  await page.getByTestId("padrao-salvar").click();
  await expect(page.getByTestId("padroes-form")).toContainText("Atualizado");
  try {
    await nav(page, "nav-meus-agentes");
    await page
      .getByRole("link", { name: new RegExp(name) })
      .first()
      .click();
    await expect(page.getByTestId("agente-revisao")).toBeChecked();
    await expect(page.getByTestId("agente-revisao")).toBeDisabled();
  } finally {
    await nav(page, "nav-ajustes");
    await page.getByTestId("ajustes-item-padroes").click();
    await everywhere.uncheck();
    await page.getByTestId("padrao-salvar").click();
    await expect(page.getByTestId("padrao-salvar")).toBeEnabled();
  }
});

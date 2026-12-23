import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav } from "./nav.ts";

/**
 * Workflows ponta a ponta (E6-001): descrever um processo numa frase, editar cartões, simular com um exemplo sem efeito nenhum, ligar e
 * ver as vezes terminarem, começando à mão e pelo endereço que outro sistema chama. API, banco e trabalhador reais; modelo de demonstração.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
let worker: ChildProcess | undefined;

test.beforeEach(async ({ page, request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "200", WWA_WORKER_CONCURRENCY: "4" },
    stdio: "ignore",
  });
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

const step = (page: Page, id: string) => page.locator(`[data-testid="workflow-passo"][data-step="${id}"]`);

test("descreve, edita, simula sem efeito, liga e roda pelos dois lados do se", async ({ page, request }) => {
  const agent = `Pedidos ${Date.now()}`;
  await page.goto("/agents");
  await createAgent(page, agent);

  await nav(page, "nav-workflows");
  await page
    .getByTestId("workflow-descrever")
    .fill(
      `Quando chegar um pedido, pedir ao ${agent} a lista dos itens. Se faltar produto, enviar e-mail para vendas@loja.example; senão, emitir a nota`,
    );
  await page.getByTestId("workflow-criar").click();

  // Os cartões nascem prontos: o começo, dois passos soltos do texto e o "se" com os dois lados.
  await expect(page.getByTestId("workflow-jeito")).toHaveValue("event");
  await expect(page.getByTestId("workflow-passo")).toHaveCount(4);
  await expect(step(page, "s2")).toHaveAttribute("data-kind", "decision");
  for (const id of ["s1", "s2", "s3", "s4"]) {
    await step(page, id).getByTestId("workflow-passo-agente").first().selectOption({ label: agent });
    await expect(step(page, id).getByTestId("workflow-passo-agente").first().locator("option:checked")).toHaveText(
      agent,
    );
  }

  // Editar um cartão vale na hora, vira versão e muda o código; desfazer volta.
  const text = step(page, "s1").getByTestId("workflow-passo-texto");
  await text.fill("Listar os itens e o endereço");
  await text.press("Enter");
  await page.getByTestId("workflow-codigo-abrir").click();
  await expect(page.getByTestId("workflow-codigo")).toContainText("Listar os itens e o endereço");
  await page.getByTestId("workflow-novo").last().click();
  await page.getByTestId("workflow-novo-texto").fill("Agradecer ao cliente");
  await page.getByTestId("workflow-novo-passo").click();
  await expect(page.getByTestId("workflow-codigo")).toContainText("Agradecer ao cliente");
  await page.getByTestId("workflow-desfazer").click();
  await expect(page.getByTestId("workflow-codigo")).not.toContainText("Agradecer ao cliente");
  await expect(page.getByTestId("workflow-passo")).toHaveCount(4);

  // Só liga depois de simular; a simulação mostra o que seria feito e não deixa pedido nenhum no Inbox.
  await expect(page.getByTestId("workflow-ligar")).toBeDisabled();
  await page.getByTestId("workflow-dados").fill("Pedido 7: falta o boné azul");
  await page.getByTestId("workflow-simular").click();
  await expect(page.getByTestId("workflow-simulacao-fim")).toBeVisible();
  await expect(step(page, "s3").getByTestId("workflow-faria")).toContainText("Pediria a sua aprovação antes");
  await expect(step(page, "s3").getByTestId("workflow-faria")).toContainText("to: vendas@loja.example");
  await expect(step(page, "s4").getByTestId("workflow-simulado")).toHaveCount(0);
  await expect(page.getByTestId("workflow-vez")).toHaveCount(0);

  await page.getByTestId("workflow-endereco-criar").click();
  const address = (await page.getByTestId("workflow-endereco").textContent()) ?? "";
  await page.getByTestId("workflow-ligar").click();
  await expect(page.getByTestId("workflow-estado")).toHaveText("Ligado");

  // Outro sistema avisa duas vezes do mesmo pedido: começa uma, e termina pelo lado do "não".
  for (const repeated of [false, true]) {
    const sent = await request.post(address, { data: "Pedido 8 completo", headers: { "idempotency-key": "p8" } });
    expect([sent.status(), await sent.json()]).toEqual([202, { received: true, repeated }]);
  }
  const runs = page.getByTestId("workflow-vez");
  await expect(runs).toHaveCount(1, { timeout: 20_000 });
  await expect(runs.first()).toHaveAttribute("data-status", "completed", { timeout: 30_000 });
  await expect(runs.first()).toContainText("Outro sistema");
  await expect(runs.first()).toContainText(/emitir a nota/i);

  // À mão, com produto faltando: para na aprovação, a pessoa aprova no Inbox e a vez termina.
  await page.getByTestId("workflow-comecar-dados").fill("Pedido 9: falta a camiseta M");
  await page.getByTestId("workflow-comecar").click();
  await expect(page.getByTestId("workflow-vez-aprovar")).toBeVisible({ timeout: 30_000 });
  const url = page.url();
  await page.getByTestId("workflow-vez-aprovar").click();
  const pending = page.getByTestId("aprovacao").filter({ hasText: "vendas@loja.example" }).first();
  await pending.getByTestId("aprovar").click();
  await page.goto(url);
  await expect(runs).toHaveCount(2);
  await expect(runs.first()).toHaveAttribute("data-status", "completed", { timeout: 30_000 });
  await expect(runs.first()).toContainText("E-mail enviado para vendas@loja.example");

  // Apagar pede confirmação e some da lista.
  await page.getByTestId("workflow-versoes").click();
  await page.getByTestId("workflow-apagar").click();
  await page.getByTestId("workflow-apagar").click();
  await expect(page.getByTestId("workflows")).toBeVisible();
  expect((await request.post(address, { data: "x" })).status()).toBe(404);
});

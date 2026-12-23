import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Time base ponta a ponta (E5-001): concluir o onboarding, ver os agentes nos departamentos com função e responsável, trocar um deles e
 * pedir algo amplo ao Chefe, que divide entre as áreas e junta o resultado. Com API, banco e trabalhador reais e o modelo de demonstração.
 */
const API = "http://localhost:4311";
const COMPANIES = "http://127.0.0.1:4334";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "200", WWA_WORKER_CONCURRENCY: "4" },
    stdio: "ignore",
  });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

test("o time nasce nos departamentos, e o Chefe divide um pedido amplo e junta o resultado", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Olga Onboarding" });
  await page.goto("/new-organization");
  await page.getByTestId("onboarding-site").fill(`${COMPANIES}/site`);
  await page.getByTestId("onboarding-ler").click();
  // Marca tudo que a tela oferece: o Chefe, as sete áreas do MVP e os três agentes da empresa toda estão aí.
  await expect(page.getByTestId("onboarding-para-todos").getByTestId("onboarding-area")).toHaveCount(3);
  for (const box of await page.getByTestId("onboarding-area").locator("input").all()) await box.check();
  await page.getByTestId("onboarding-nome").fill(`Time Base ${Date.now()}`);
  await page.getByTestId("onboarding-criar").click();
  await page.getByTestId("onboarding-organograma").click();

  // Cada agente num departamento, com função e responsável; o Chefe na diretoria, primeiro.
  const seats = page.getByTestId("organograma-agente");
  for (const area of [
    ...["chefe", "atendimento", "comercial", "vendas", "marketing", "financas", "administrativo", "rh"],
    ...["assistente", "tarefas", "comunicacoes"],
  ]) {
    const seat = page.locator(`[data-testid="organograma-agente"][data-area="${area}"]`);
    await expect(seat).toHaveCount(1);
    await expect(seat.getByTestId("organograma-funcao")).not.toHaveText("Sem função definida");
    await expect(seat.getByTestId("organograma-responsavel")).toHaveText("Responsável: Olga Onboarding");
  }
  const departments = page.getByTestId("organograma-departamento");
  await expect(departments.first()).toContainText("Diretoria");
  await expect(departments.first()).toContainText("Coordenação do time");
  await expect(departments.filter({ hasText: "Serviços do time" }).getByTestId("organograma-agente")).toHaveCount(3);

  // Trocar a função vale na hora.
  const people = seats.filter({ hasText: "Pessoas e contratações" });
  await people.getByTestId("organograma-editar").click();
  await page.getByTestId("organograma-campo-funcao").fill("Recrutamento");
  await page.getByTestId("organograma-salvar").click();
  await expect(seats.filter({ hasText: "Recrutamento" })).toHaveCount(1);

  // O pedido amplo: a divisão aparece na conversa, cada parte anda por conta própria e o Chefe responde no fim.
  await page.getByTestId("nav-inicio").click();
  await page.getByTestId("conversa-agente").selectOption({ label: "Chefe" });
  await page.getByTestId("inicio-mensagem").fill("Lance a campanha de Natal");
  await page.getByTestId("inicio-enviar").click();
  const parts = page.getByTestId("parte");
  await expect(parts).toHaveCount(3, { timeout: 20_000 });
  expect((await parts.evaluateAll((all) => all.map((p) => p.dataset.area))).sort()).toEqual([
    "atendimento",
    "marketing",
    "vendas",
  ]);
  await expect(page.getByTestId("turno")).toHaveAttribute("data-status", "completed", { timeout: 45_000 });
  await expect(page.getByTestId("partes-andamento")).toHaveText("3 de 3 prontas");
  await expect(page.getByTestId("turno-resposta")).toContainText("Marketing: PRONTO");
  await parts.first().getByTestId("parte-abrir").click();
  await expect(parts.first().getByTestId("parte-resultado")).toContainText("Concluí");
});

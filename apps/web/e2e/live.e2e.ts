import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 125 ponta a ponta (E6-003): o time ao vivo com agentes trabalhando. A delegação do Chefe para outra área e o pedido de aprovação
 * viram linhas na Órbita e na Lista; o modo TV mostra só números e estados. Com o trabalhador real. Precisa do banco migrado e semeado.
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

async function createAgent(page: Page, name: string, area: string) {
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-area").selectOption(area);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
}

async function ask(page: Page, agent: string, task: string) {
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill(task);
  await page.getByTestId("agente-executar").click();
}

test("delegação e aprovação viram linhas; o modo TV mostra só números e estados", async ({ page }) => {
  const stamp = Date.now();
  const chefe = `Chefe ${stamp}`;
  const caixa = `Caixa ${stamp}`;
  const to = `vivo-${stamp}@exemplo.com`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, chefe, "chefe");
  await createAgent(page, caixa, "financas");
  await ask(page, chefe, `Delegue a ${caixa}: Faça 8 passos de 2 segundos`);
  await ask(page, caixa, `Envie o e-mail do fechamento para ${to}`);
  await expect(page.getByTestId("aprovacao").filter({ hasText: to })).toHaveCount(1, { timeout: 20_000 });

  await page.getByTestId("nav-ao-vivo").click();
  const chefeNode = page.getByTestId("live-agente").filter({ hasText: chefe });
  const caixaNode = page.getByTestId("live-agente").filter({ hasText: caixa });
  await expect(chefeNode).toHaveCount(1);
  const chefeId = await chefeNode.getAttribute("data-agent");
  const caixaId = await caixaNode.getAttribute("data-agent");
  // Órbita: Chefe → Caixa (delegação) e Caixa → Ana (aprovação, na cor da decisão humana).
  await expect(
    page.locator(`[data-testid="live-edge"][data-kind="delegation"][data-from="${chefeId}"][data-to="${caixaId}"]`),
  ).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator(`[data-testid="live-edge"][data-kind="approval"][data-from="${caixaId}"]`)).toHaveCount(1);
  await expect(page.getByTestId("live-pessoa").filter({ hasText: "Ana Alfa" })).toHaveCount(1);
  await expect(caixaNode).toHaveAttribute("data-state", "aguardando_voce");
  await expect(Number(await page.getByTestId("ind-aprovacoes").locator("span").first().textContent())).toBeGreaterThan(
    0,
  );

  // O painel lateral mostra a tarefa e com quem troca.
  await caixaNode.click();
  const panel = page.getByTestId("painel-agente");
  await expect(panel).toContainText(caixa);
  await expect(panel).toContainText("Aguardando você");
  await expect(panel).toContainText(chefe);
  await expect(panel).toContainText("Aprovação de Ana Alfa");

  // Lista: a mesma informação em tabela.
  await page.getByTestId("vista-lista").click();
  const row = page.locator(`[data-testid="lista-agente"][data-agent="${caixaId}"]`);
  await expect(row.getByTestId("lista-estado")).toHaveText("Aguardando você");
  await expect(row.getByTestId("lista-troca")).toContainText(chefe);
  await expect(row.getByTestId("lista-troca")).toContainText("Ana Alfa");
  await expect(row.getByTestId("lista-espera")).toHaveText("Aprovação de Ana Alfa");
  await expect(row).toContainText("fechamento");

  // Modo TV: números e estados, nunca o conteúdo.
  await page.getByTestId("modo-tv").click();
  const tv = page.getByTestId("tv");
  await expect(tv.getByTestId("live-agente").filter({ hasText: caixa })).toHaveAttribute(
    "data-state",
    "aguardando_voce",
  );
  await expect(tv.getByTestId("live-pessoa").filter({ hasText: "AA" })).toHaveCount(1);
  await expect(tv).not.toContainText("fechamento");
  await expect(tv).not.toContainText("Ana Alfa");
  await expect(tv).not.toContainText("passos");
  await page.getByTestId("sair-tv").click();
  await expect(tv).toHaveCount(0);

  // Aprovar some com a linha de aprovação.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("aprovacao").filter({ hasText: to }).getByTestId("aprovar").click();
  await page.getByTestId("nav-ao-vivo").click();
  await expect(page.locator(`[data-testid="live-edge"][data-kind="approval"][data-from="${caixaId}"]`)).toHaveCount(0, {
    timeout: 20_000,
  });
});

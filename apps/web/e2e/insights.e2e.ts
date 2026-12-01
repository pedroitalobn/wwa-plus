import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Specs 141, 142 e 143 ponta a ponta (E6-005): ROI por área com a linha de base, consumo por agente, agenda com a nota de cada execução
 * e o arquivo do agente na biblioteca. Com o trabalhador real. Precisa do banco migrado e semeado.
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

test("ROI por área, consumo, agenda com a nota de cada execução e o arquivo na biblioteca", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Auditor ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();

  // Uma entrega com evidência na área de Qualidade.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-area").selectOption("qualidade");
  await page.getByTestId("agente-criar").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill("Confira o lote conciliado em 1 tentativa");
  await page.getByTestId("criterio-ferramenta").selectOption("check");
  await page.getByTestId("criterio-texto").fill("OK");
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(run.getByTestId("execucao-status")).toHaveText("Concluída", { timeout: 20_000 });

  // ROI por área: com a linha de base, horas economizadas e retorno.
  await page.getByTestId("nav-painel").click();
  const quality = page.locator('[data-testid="painel-roi-area"][data-area="qualidade"]');
  await expect(quality).toContainText("Qualidade");
  await page.getByTestId("base-area").selectOption("qualidade");
  await page.getByTestId("base-minutos").fill("30");
  await page.getByTestId("base-hora").fill("40");
  await page.getByTestId("base-salvar").click();
  await expect(quality.getByTestId("painel-roi-horas")).not.toHaveText("Defina a linha de base");
  await expect(quality.getByTestId("painel-roi-valor")).toContainText("US$");
  await expect(quality.getByTestId("painel-roi-retorno")).toContainText("×");

  // Consumo por agente, com tokens.
  await page.getByTestId("painel-aba-consumo").click();
  const usage = page.getByTestId("painel-consumo-agente").filter({ hasText: agent });
  await expect(usage).toContainText("Qualidade");
  await expect(usage.locator("td").nth(3)).not.toHaveText("0");

  // Agenda: uma rotina, rodar agora e a nota da execução.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-agenda").click();
  await page.getByTestId("rotina-agente").selectOption({ label: agent });
  await page.getByTestId("rotina-tipo").selectOption("daily");
  await page.getByTestId("rotina-hora").fill("08:00");
  await page.getByTestId("rotina-tarefa").fill(`Salve o arquivo relatorio-${stamp}.md com: Fechamento do dia ${stamp}`);
  await page.getByTestId("rotina-criar").click();
  const routine = page.getByTestId("agenda-rotina").filter({ hasText: agent });
  await expect(routine.getByTestId("agenda-quando")).toContainText("Todo dia às 08:00");
  await expect(routine.getByTestId("agenda-quando")).toContainText("próxima");
  await routine.getByTestId("agenda-rodar").click();
  const entry = page
    .getByTestId("agenda-execucao")
    .filter({ hasText: `relatorio-${stamp}.md` })
    .first();
  await expect(entry.getByTestId("agenda-da-rotina")).toHaveText("Rotina");
  await expect(entry.getByTestId("agenda-nota")).toHaveText(
    `Precisa conferir: Arquivo relatorio-${stamp}.md salvo na biblioteca.`,
    { timeout: 20_000 },
  );
  await routine.getByTestId("agenda-apagar").click();
  await expect(routine).toHaveCount(0);

  // Biblioteca: achar o arquivo do agente e abrir.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-biblioteca").click();
  await page.getByTestId("biblioteca-busca").fill(String(stamp));
  const file = page.getByTestId("biblioteca-arquivo").filter({ hasText: `relatorio-${stamp}.md` });
  await expect(file).toContainText(agent);
  await file.click();
  await expect(page.getByTestId("biblioteca-conteudo")).toHaveText(`Fechamento do dia ${stamp}`);
  await expect(page.getByTestId("biblioteca-espaco")).toContainText("Espaço usado");
});

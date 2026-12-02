import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Spec 134 ponta a ponta (E5-007): pedir tarefas a agentes, ver em "Feito para mim" com a evidência, ver "Meus agentes" e a página do time
 * com pessoas e agentes lado a lado (o agente entra no time pelo diretório). Precisa do banco migrado e semeado.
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

test("Feito para mim com evidência, Meus agentes e a página do time com pessoas e agentes lado a lado", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const agent = `Analista ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();

  // Pedir uma tarefa com critério de conclusão.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-criar").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill("Confira o caixa conciliado em 1 tentativa");
  await page.getByTestId("criterio-ferramenta").selectOption("check");
  await page.getByTestId("criterio-texto").fill("OK");
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(run.getByTestId("execucao-fechamento")).toHaveText("ENTREGUE", { timeout: 20_000 });

  // Feito para mim: a entrega com a evidência.
  await page.getByTestId("nav-para-mim").click();
  const delivered = page.getByTestId("para-mim-done").getByTestId("para-mim-item").filter({ hasText: agent });
  await expect(delivered.getByTestId("para-mim-fechamento")).toHaveText("ENTREGUE");
  await expect(delivered.getByTestId("para-mim-evidencia")).toContainText("OK o caixa conciliado");
  await expect(page.getByTestId("para-mim-totais")).toContainText("entregue(s)");

  // Meus agentes: a Ana responde pelo agente que criou.
  await page.getByTestId("nav-meus-agentes").click();
  const mine = page.getByTestId("meus-agentes-item").filter({ hasText: agent });
  await expect(mine.getByTestId("meus-agentes-numeros")).toContainText("1 entregue(s)");

  // O agente entra num time pelo diretório, junto com a Ana.
  await page.getByTestId("nav-acessos").click();
  await page.getByTestId("dept-nome").fill(`Financeiro ${stamp}`);
  await page.getByTestId("dept-criar").click();
  await page.getByTestId("time-nome").fill(`Tesouraria ${stamp}`);
  await page.getByTestId("time-dept").selectOption({ label: `Financeiro ${stamp}` });
  await page.getByTestId("time-criar").click();
  const teamBox = page.getByTestId("diretorio-time").filter({ hasText: `Tesouraria ${stamp}` });
  for (const who of ["Ana Alfa", agent]) {
    await page.getByTestId("colocar-pessoa").selectOption({ label: who });
    await page.getByTestId("colocar-time").selectOption({ label: `Financeiro ${stamp} › Tesouraria ${stamp}` });
    await page.getByTestId("colocar-botao").click();
    await expect(teamBox.getByTestId("diretorio-participacao").filter({ hasText: who })).toHaveCount(1);
  }

  // Página do time: pessoas e agentes lado a lado, e pedir a um agente do time.
  await page.getByTestId("nav-time").click();
  await page.getByTestId("time-escolha").selectOption({ label: `Tesouraria ${stamp}` });
  await expect(page.getByTestId("time-pessoas").getByTestId("time-pessoa")).toContainText("Ana Alfa");
  const agentCard = page.getByTestId("time-agentes").getByTestId("time-agente").filter({ hasText: agent });
  await expect(agentCard.getByTestId("time-agente-numeros")).toContainText("1 entregue(s) hoje");
  await page.getByTestId("time-pedir-agente").selectOption({ label: agent });
  await page.getByTestId("time-pedir-tarefa").fill("Faça 8 passos de 1 segundos");
  await page.getByTestId("time-pedir").click();
  await expect(agentCard.getByTestId("time-agente-agora")).toHaveText("Fazendo agora: Faça 8 passos de 1 segundos", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("time-pessoa").filter({ hasText: "Ana Alfa" })).toContainText(
    "Pediu: Faça 8 passos de 1 segundos",
  );
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Spec 100 ponta a ponta (E6-008): abrir o Mapa Vivo, clicar num cliente e ver o que se sabe dele (com recibo, inclusive a proposta de um
 * agente revisada) e quais agentes trabalham nele; a visão em lista mostra o mesmo. Com o trabalhador real. Precisa do banco semeado.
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

test("clicar num cliente mostra o que se sabe dele e quais agentes trabalham nele", async ({ page }) => {
  const stamp = Date.now();
  const cliente = `Loja ${stamp}`;
  const agent = `Cobrador ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();

  // Ana anota o cliente com um fato.
  await page.getByTestId("nav-mapa").click();
  await page.getByTestId("mapa-novo-tipo").selectOption("cliente");
  await page.getByTestId("mapa-novo-nome").fill(cliente);
  await page.getByTestId("mapa-novo-fato").fill("paga por boleto");
  await page.getByTestId("mapa-novo-salvar").click();

  // Um agente propõe um fato e outro pedido sobre o mesmo cliente segue trabalhando.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-area").selectOption("financas");
  await page.getByTestId("agente-criar").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill(`Registre no mapa: cliente ${cliente}: prefere contato de manhã`);
  await page.getByTestId("agente-executar").click();
  const proposal = page.getByTestId("execucao").filter({ hasText: "Registre no mapa" }).first();
  await expect(proposal.getByTestId("execucao-saida")).toHaveText(
    `Proposta registrada no mapa sobre ${cliente}, aguardando revisão.`,
    { timeout: 20_000 },
  );
  await page.getByTestId("agente-tarefa").fill(`Faça 8 passos de 2 segundos de cobrança para a ${cliente}`);
  await page.getByTestId("agente-executar").click();

  // Abrir o Mapa Vivo e clicar no cliente.
  await page.getByTestId("nav-mapa").click();
  await page.getByTestId("mapa-filtro").fill(String(stamp));
  const node = page.getByTestId("mapa-entidade").filter({ hasText: cliente });
  await expect(node).toContainText("Cliente");
  await expect(page.getByTestId("mapa-agente").filter({ hasText: agent })).toHaveCount(1);
  await node.click();
  const panel = page.getByTestId("mapa-painel");
  const known = panel.getByTestId("mapa-fato").filter({ hasText: "paga por boleto" });
  await expect(known.getByTestId("mapa-recibo")).toContainText("Anotado por você");
  const proposed = panel.getByTestId("mapa-fato").filter({ hasText: "prefere contato de manhã" });
  await expect(proposed).toHaveAttribute("data-status", "proposed");
  await expect(proposed.getByTestId("mapa-recibo")).toContainText(`Proposto por ${agent}`);
  const working = panel.getByTestId("mapa-painel-agente").filter({ hasText: "Trabalhando" });
  await expect(working).toContainText(agent, { timeout: 20_000 });
  await expect(working).toContainText("de cobrança para a");

  // Revisar a proposta.
  await proposed.getByTestId("mapa-aceitar").click();
  await expect(proposed).toHaveAttribute("data-status", "accepted");
  await expect(proposed.getByText("Proposta")).toHaveCount(0);

  // Visão em lista: a mesma informação.
  await page.getByTestId("mapa-vista-lista").click();
  const row = page.getByTestId("mapa-lista-entidade").filter({ hasText: cliente });
  await expect(row).toContainText("Cliente");
  await expect(row.getByTestId("mapa-lista-agentes")).toContainText(agent);
});

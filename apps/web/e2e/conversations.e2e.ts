import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 152 ponta a ponta (E3-008): com o agente ocupado as mensagens vão para a fila; reordenar, editar e enviar agora (o agente
 * considera a mensagem no turno em andamento); o fim do turno começa o próximo da fila. Delegação entre agentes com a cadeia de quem
 * pediu: a ferramenta final roda para a Ana e é negada para o Caio. Precisa do banco migrado e semeado.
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

/** O rótulo do workspace leva a organização só para quem está em mais de uma (Ana: "Alfa Varejo · Atendimento"; Caio: "Atendimento"). */
async function enter(page: Page, user: string, workspace = "Alfa Varejo · Atendimento") {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: user });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
}

async function createAgent(page: Page, name: string) {
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
}

test("fila com o agente ocupado: reordenar, editar, enviar agora e o próximo turno", async ({ page }) => {
  test.setTimeout(90_000);
  const agent = `Analista ${Date.now()}`;
  await enter(page, "Ana Alfa");
  await createAgent(page, agent);
  const panel = page.getByTestId("conversas");
  await panel.getByTestId("conversa-agente").selectOption({ label: agent });
  await panel.getByTestId("conversa-titulo").fill("Relatório do mês");
  await panel.getByTestId("conversa-criar").click();
  const conversation = panel.getByTestId("conversa");
  const say = async (text: string) => {
    await conversation.getByTestId("conversa-mensagem").fill(text);
    await conversation.getByTestId("conversa-enviar").click();
  };

  await say("Faça 20 passos de 0.5 segundos");
  await expect(conversation.getByTestId("conversa-aviso")).toHaveText("O agente começou um turno com a sua mensagem.");
  await say("Faça 1 passo de 0 segundos");
  await expect(conversation.getByTestId("conversa-aviso")).toHaveText(
    "O agente está ocupado: a mensagem foi para a fila.",
  );
  await say("pare agora");
  const items = conversation.getByTestId("fila-item");
  await expect(items.getByTestId("fila-texto")).toHaveText(["Faça 1 passo de 0 segundos", "pare agora"]);

  // Reordenar e editar.
  await items.nth(1).getByTestId("fila-subir").click();
  await expect(items.getByTestId("fila-texto")).toHaveText(["pare agora", "Faça 1 passo de 0 segundos"]);
  await items.nth(1).getByTestId("fila-editar").click();
  await items.nth(1).getByTestId("fila-edicao").fill("Faça 2 passos de 0 segundos");
  await items.nth(1).getByTestId("fila-salvar").click();
  await expect(items.getByTestId("fila-texto")).toHaveText(["pare agora", "Faça 2 passos de 0 segundos"]);

  // Enviar agora com o turno rodando: o agente considera a mensagem e para.
  const turns = conversation.getByTestId("turno");
  await expect(turns.first()).toHaveAttribute("data-status", "running", { timeout: 15_000 });
  await items.first().getByTestId("fila-agora").click();
  await expect(conversation.getByTestId("conversa-aviso")).toHaveText(
    "Mensagem direcionada ao turno em andamento: o agente a considera no próximo passo.",
  );
  await expect(turns.first().getByTestId("turno-resposta")).toContainText('a pedido: "pare agora".', {
    timeout: 20_000,
  });

  // O fim do turno começa o próximo da fila.
  await expect(turns).toHaveCount(2);
  await expect(turns.nth(1)).toContainText("Faça 2 passos de 0 segundos");
  await expect(turns.nth(1).getByTestId("turno-resposta")).toHaveText("Concluí os 2 passos.", { timeout: 20_000 });
  await expect(conversation.getByTestId("fila-item")).toHaveCount(0);
});

test("delegação: a ferramenta final roda para a Ana e é negada pelo direito do Caio, com a cadeia visível", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const coordinator = `Coordenador ${stamp}`;
  const directory = `Diretório ${stamp}`;
  const task = `Delegue a ${directory}: Liste os membros`;
  await enter(page, "Ana Alfa");
  await createAgent(page, coordinator);
  await createAgent(page, directory);

  const delegate = async () => {
    await page.getByTestId("agente-escolha").selectOption({ label: coordinator });
    await page.getByTestId("agente-tarefa").fill(task);
    await page.getByTestId("agente-executar").click();
  };
  const childRun = () =>
    page
      .getByTestId("execucao")
      .filter({ has: page.getByTestId("execucao-cadeia") })
      .filter({ hasText: directory })
      .first();

  await delegate();
  await expect(childRun().getByTestId("execucao-cadeia")).toHaveText(`A pedido de você → ${coordinator}`, {
    timeout: 20_000,
  });
  await expect(childRun().getByTestId("execucao-saida")).toContainText("Membros da organização", { timeout: 20_000 });

  await enter(page, "Caio Colaborador", "Atendimento");
  await delegate();
  await expect(childRun().getByTestId("execucao-cadeia")).toHaveText(`A pedido de você → ${coordinator}`, {
    timeout: 20_000,
  });
  await expect(childRun().getByTestId("execucao-saida")).toHaveText(
    "NEGADO: quem começou a cadeia não tem a permissão members.read; nada foi executado.",
    { timeout: 20_000 },
  );
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 015 ponta a ponta (E4-003): ver a conversa no inbox, assumir (o agente para), responder como pessoa e devolver ao agente, que
 * retoma com a troca no histórico. Precisa do banco migrado e semeado.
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

test("ver no inbox, assumir, responder como pessoa e devolver ao agente", async ({ page }) => {
  test.setTimeout(90_000);
  const agent = `Atendente ${Date.now()}`;
  const title = `Cliente ${Date.now()}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-criar").click();
  const panel = page.getByTestId("conversas");
  await panel.getByTestId("conversa-agente").selectOption({ label: agent });
  await panel.getByTestId("conversa-titulo").fill(title);
  await panel.getByTestId("conversa-criar").click();
  const say = async (text: string) => {
    await panel.getByTestId("conversa-mensagem").fill(text);
    await panel.getByTestId("conversa-enviar").click();
  };
  const openConversation = async () => {
    await page.getByTestId("nav-agentes").click();
    await panel.getByTestId("conversa-agente").selectOption({ label: agent });
    await panel.getByTestId("conversa-item").filter({ hasText: title }).click();
  };
  await say("Faça 20 passos de 0.5 segundos");

  // Ver no inbox: a conversa está com o agente.
  await page.getByTestId("nav-inbox").click();
  const item = page.getByTestId("inbox-item").filter({ hasText: title });
  await expect(item.getByTestId("inbox-estado")).toHaveText("Com o agente");
  await item.click();
  const thread = page.getByTestId("inbox-conversa");
  await expect(thread.getByTestId("inbox-linha").first()).toContainText("Faça 20 passos de 0.5 segundos");

  // Assumir: o agente para e a conversa fica com a pessoa.
  await thread.getByTestId("inbox-assumir").click();
  await expect(item.getByTestId("inbox-estado")).toHaveText("Com você");
  await expect(thread.getByTestId("inbox-linha").filter({ hasText: "Cancelada" })).toHaveCount(1, { timeout: 15_000 });

  // A mensagem que chega fica com a pessoa, que responde.
  await openConversation();
  await say("Quero falar com alguém");
  await expect(panel.getByTestId("conversa-aviso")).toHaveText(
    "A conversa está com uma pessoa: a mensagem ficou com ela no inbox.",
  );
  await page.getByTestId("nav-inbox").click();
  await item.click();
  await expect(thread.getByTestId("inbox-linha").filter({ hasText: "Quero falar com alguém" })).toHaveCount(1);
  await thread.getByTestId("inbox-resposta").fill("Aqui é a Ana, já resolvi o seu pedido.");
  await thread.getByTestId("inbox-responder").click();
  await expect(
    thread.getByTestId("inbox-linha").filter({ hasText: "Aqui é a Ana, já resolvi o seu pedido." }),
  ).toContainText("Pessoa");

  // Devolver ao agente: ele retoma com a troca no histórico.
  await thread.getByTestId("inbox-devolver").click();
  await expect(item.getByTestId("inbox-estado")).toHaveText("Com o agente");
  await openConversation();
  await say("Resuma a conversa");
  await expect(panel.getByTestId("turno").last().getByTestId("turno-resposta")).toHaveText(
    'Retomei a conversa: 1 mensagens antes; última resposta da pessoa: "Aqui é a Ana, já resolvi o seu pedido.".',
    { timeout: 20_000 },
  );
});

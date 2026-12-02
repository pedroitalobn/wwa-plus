import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Frame, type Page, test } from "@playwright/test";

/**
 * Specs 122 e 123 ponta a ponta (E6-002): pedir um mini app ao agente; o app roda isolado e não faz nada antes de aprovar as capacidades;
 * publicar um link externo e ver o pedido de aprovação com a checagem de dados sensíveis; o visitante vê só o app. Com o trabalhador real.
 * Precisa do banco migrado e semeado.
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

async function appFrame(page: Page): Promise<Frame> {
  const handle = await page.getByTestId("mini-app-frame").elementHandle();
  const frame = await handle?.contentFrame();
  if (frame == null) throw new Error("sem o quadro do mini app");
  return frame;
}

test("pedir um mini app, aprovar as capacidades e publicar fora com aprovação e checagem de dados sensíveis", async ({
  page,
  browser,
}) => {
  const stamp = Date.now();
  const agent = `Construtor ${stamp}`;
  const title = `Pedidos ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-criar").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill(`Faça um mini app de pedidos ${stamp}`);
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(run.getByTestId("execucao-saida")).toHaveText(
    `Mini app criado: ${title}. Aguarda a aprovação das capacidades (banco, quem_ve).`,
    { timeout: 20_000 },
  );

  // O app abre isolado: sem acesso à página de fora, sem rede, e nada funciona antes da aprovação.
  await page.getByTestId("nav-apps").click();
  await page.getByTestId("mini-app-item").filter({ hasText: title }).click();
  await expect(page.getByTestId("mini-app-estado")).toHaveText("Aguardando aprovação");
  await expect(page.getByTestId("mini-app-capacidade")).toHaveCount(2);
  let frame = await appFrame(page);
  await expect(frame.getByTestId("app-aviso")).toHaveText("Aguardando a aprovação das capacidades.");
  await expect(frame.getByTestId("app-quem")).toHaveText("Sem acesso ao seu nome.");
  expect(
    await frame.evaluate(() => {
      try {
        return window.parent.document.title;
      } catch {
        return "isolado";
      }
    }),
  ).toBe("isolado");
  expect(
    await frame.evaluate(() =>
      fetch("http://localhost:4311/health").then(
        () => "rede",
        () => "sem rede",
      ),
    ),
  ).toBe("sem rede");

  // Aprovar as capacidades: o app passa a funcionar com quem está vendo.
  await page.getByTestId("mini-app-aprovar").click();
  await expect(page.getByTestId("mini-app-estado")).toHaveText("Capacidades aprovadas");
  frame = await appFrame(page);
  await expect(frame.getByTestId("app-quem")).toHaveText("Olá, Ana Alfa.");
  await frame.getByTestId("app-item").fill("Café em grãos");
  await frame.getByTestId("app-contato").fill("maria@cliente.com.br");
  await frame.getByTestId("app-enviar").click();
  await expect(frame.getByTestId("app-aviso")).toHaveText("Pedido enviado.");
  await expect(frame.getByTestId("app-lista")).toContainText("Café em grãos · 1");

  // Publicar fora: o pedido fica pendente, com a checagem (o e-mail de terceiro no registro); aprovar pede a confirmação.
  await page.getByTestId("mini-app-dias").fill("7");
  await page.getByTestId("mini-app-pedir-publicacao").click();
  const publication = page.getByTestId("publicacao").first();
  await expect(publication).toHaveAttribute("data-status", "pending");
  await expect(publication.getByTestId("checagem")).toContainText("Checagem de dados sensíveis: 1 achado.");
  await expect(publication.getByTestId("achado")).toHaveAttribute("data-kind", "email");
  await expect(publication.getByTestId("achado")).toContainText("registro 1");
  await expect(publication.getByTestId("achado")).not.toContainText("maria@cliente.com.br");
  await expect(publication.getByTestId("publicacao-aprovar")).toBeDisabled();
  await publication.getByTestId("publicacao-confirmar").check();
  await publication.getByTestId("publicacao-aprovar").click();
  await expect(publication).toHaveAttribute("data-status", "active");
  const link = (await publication.getByTestId("publicacao-link").textContent()) ?? "";
  expect(link).toMatch(/\/p\/[A-Za-z0-9_-]{32}$/);

  // O visitante (outro navegador, sem login) vê só o app; envia um pedido e não vê os registros de ninguém.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto(link);
  await expect(visitor.getByTestId("nav-workspace")).toHaveCount(0);
  const outside = await appFrame(visitor);
  await expect(outside.getByTestId("app-quem")).toHaveText("Faça o seu pedido.");
  await expect(outside.getByTestId("app-lista").locator("li")).toHaveCount(0);
  await outside.getByTestId("app-item").fill("Leite");
  await outside.getByTestId("app-enviar").click();
  await expect(outside.getByTestId("app-aviso")).toHaveText("Pedido enviado.");
  await expect(outside.getByTestId("app-lista").locator("li")).toHaveCount(0);

  // Dentro da empresa, o pedido do visitante chegou ao banco do app.
  await page.reload();
  await page.getByTestId("mini-app-item").filter({ hasText: title }).click();
  frame = await appFrame(page);
  await expect(frame.getByTestId("app-lista")).toContainText("Leite · 1");

  // Revogar fecha o link.
  await page.getByTestId("publicacao").first().getByTestId("publicacao-revogar").click();
  await expect(page.getByTestId("publicacao").first()).toHaveAttribute("data-status", "revoked");
  await visitor.reload();
  await expect(visitor.getByTestId("publica-indisponivel")).toBeVisible();
  await visitorContext.close();
});

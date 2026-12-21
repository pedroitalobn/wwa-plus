import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav, startConversation } from "./nav.ts";

/**
 * Specs 131, 138 e 118 ponta a ponta: o objetivo vira agente com modelo e apps, a conversa começa na página inicial, a chave de um
 * fornecedor troca a demonstração pelo modelo e a curadoria pode ser mudada pela pessoa. Precisa do banco migrado e semeado, do
 * fornecedor de modelos de teste e dos servidores MCP de teste (sobem pelo Playwright).
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
const KEY = "sk-teste-de-modelo-0001";
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: {
      ...process.env,
      WWA_WORKER_POLL_MS: "200",
      // O mesmo cofre e o mesmo fornecedor de teste da API (playwright.config.ts).
      WWA_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"),
      WWA_MODEL_ENDPOINTS: "deepseek=http://127.0.0.1:4335/v1,mistral=http://127.0.0.1:4335/v1",
    },
    stdio: "ignore",
  });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

async function enter(page: Page, workspace: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await page.getByTestId("env-test").click();
}
const vendor = (page: Page) => page.locator('[data-testid="fornecedor"][data-vendor="deepseek"]');

/** Cada execução começa sem chave: uma rodada interrompida pode ter deixado a dela. */
async function withoutKey(page: Page) {
  await nav(page, "nav-modelos");
  await expect(vendor(page)).toBeVisible();
  if ((await vendor(page).getByTestId("fornecedor-remover").count()) > 0) {
    await vendor(page).getByTestId("fornecedor-remover").click();
    await expect(vendor(page).getByTestId("fornecedor-abrir")).toBeVisible();
  }
}

test("do objetivo à primeira conversa sem nenhuma chave: proposta pelas regras, app conectado na hora e publicação", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  await enter(page, "Alfa Varejo · E-commerce");
  await withoutKey(page);
  await page.getByTestId("nav-novo-agente").click();
  await page.getByTestId("criar-objetivo").fill("Cobrar boletos vencidos e me mostrar cada mensagem antes de enviar");
  await page.getByTestId("criar-montar").click();

  // A proposta já vem respondida: área, autonomia que a pessoa pediu no objetivo e o que o agente faz.
  await expect(page.getByTestId("criar-revisao")).toBeVisible();
  await expect(page.getByTestId("criar-revisao")).toContainText("sem usar um modelo");
  await expect(page.getByTestId("criar-area")).toHaveValue("financas");
  await expect(page.getByTestId("criar-faz").locator("li")).toHaveCount(3);
  await expect(page.getByLabel("Perguntar antes de mudar algo")).toBeChecked();
  await expect(page.getByTestId("criar-demo")).toBeVisible();
  await expect(page.getByTestId("criar-melhores").locator("li").first()).toContainText("por tarefa");
  await page.getByTestId("criar-nome").fill(`Cobrador ${stamp}`);

  // Um app com login: a pessoa autoriza no site dele e volta para a mesma proposta, com o app marcado.
  await page.getByTestId("apps-todos").click();
  await page.getByTestId("app-nome").fill(`Financeiro ${stamp}`);
  await page.getByTestId("app-url").fill("http://127.0.0.1:4332/mcp");
  await page.getByTestId("app-conectar-url").click();
  await expect(page.getByRole("heading", { name: "Autorizar o WWA+?" })).toBeVisible();
  await page.getByRole("button", { name: "Autorizar" }).click();
  await expect(page).toHaveURL(/\/new-agent$/);
  await expect(page.getByTestId("criar-nome")).toHaveValue(`Cobrador ${stamp}`);
  const app = page.getByTestId("app-linha").filter({ hasText: `Financeiro ${stamp}` });
  await expect(app.getByTestId("app-usar")).toBeChecked();

  // Sem chave, o teste diz a verdade em vez de fingir uma resposta.
  await page.getByTestId("criar-teste-mensagem").fill("Quanto falta receber?");
  await page.getByTestId("criar-teste-enviar").click();
  await expect(page.getByTestId("criar-teste-resposta")).toContainText("conecte a chave de um fornecedor");

  await page.getByTestId("criar-publicar").click();
  await expect(page).toHaveURL(/\/\?agent=/);
  await expect(page.getByTestId("conversa-agente").locator("option:checked")).toHaveText(`Cobrador ${stamp}`);
  await expect(page.getByTestId("inicio-sugestoes").getByRole("button")).toHaveCount(3);
  await expect(page.getByTestId("aviso-demo")).toBeVisible();

  // A conversa abre em tela cheia, a aprovação aparece ali mesmo e o agente conclui.
  await page.getByTestId("inicio-mensagem").fill(`Envie o e-mail de cobrança para cliente-${stamp}@exemplo.com`);
  await page.getByTestId("inicio-enviar").click();
  await expect(page).toHaveURL(/\/conversations\//);
  await expect(page.getByTestId("aprovacao")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("aprovar").click();
  await expect(page.getByTestId("turno")).toHaveAttribute("data-status", "completed", { timeout: 20_000 });

  // O app ficou só neste agente.
  await page
    .getByTestId("lateral-agente")
    .filter({ hasText: `Cobrador ${stamp}` })
    .getByRole("link")
    .first()
    .click();
  await expect(app.getByTestId("app-usar")).toBeChecked();
});

test("com a chave de um fornecedor, um modelo propõe, testa, conversa e usa o app do agente", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  await enter(page, "Alfa Logística · Operações");
  await withoutKey(page);
  expect(await page.getByTestId("modelo").count()).toBeGreaterThan(20);

  // Chave errada é recusada na hora; a certa conecta e nunca volta para a tela.
  await vendor(page).getByTestId("fornecedor-abrir").click();
  await vendor(page).getByTestId("modelo-chave").fill("sk-chave-errada-0000");
  await vendor(page).getByTestId("modelo-conectar").click();
  await expect(vendor(page).getByRole("alert")).toContainText("O fornecedor recusou a chave");
  await vendor(page).getByTestId("modelo-chave").fill(KEY);
  await vendor(page).getByTestId("modelo-conectar").click();
  await expect(vendor(page).getByTestId("fornecedor-estado")).toHaveText("Conectado (final 0001) · 2 modelos");
  expect(await page.content()).not.toContain(KEY);

  // A proposta vem do modelo, com o porquê e o custo; o teste mostra quem respondeu.
  await page.getByTestId("nav-novo-agente").click();
  await page.getByTestId("criar-objetivo").fill("Cuidar das cobranças em atraso com gentileza");
  await page.getByTestId("criar-montar").click();
  await expect(page.getByTestId("criar-revisao")).toContainText("Proposta escrita por um modelo conectado");
  await expect(page.getByTestId("criar-nome")).toHaveValue("Cobrança Gentil");
  await expect(page.getByTestId("criar-time-economy")).toContainText("DeepSeek V4 Flash");
  await expect(page.getByTestId("criar-time-economy")).toContainText("por tarefa");
  await page.getByTestId("criar-nome").fill(`Gentil ${stamp}`);
  await page.getByTestId("criar-time-economy").click();
  await page.getByTestId("criar-teste-mensagem").fill("Oi");
  await page.getByTestId("criar-teste-enviar").click();
  await expect(page.getByTestId("criar-teste-resposta")).toContainText("deepseek-v4-flash recebeu: Oi");
  await expect(page.getByTestId("criar-teste-resposta")).toContainText("DeepSeek V4 Flash");

  await page.getByTestId("apps-todos").click();
  await page.getByTestId("app-nome").fill(`ERP ${stamp}`);
  await page.getByTestId("app-url").fill("http://127.0.0.1:4331/mcp");
  await page.getByTestId("app-conectar-url").click();
  const app = page.getByTestId("app-linha").filter({ hasText: `ERP ${stamp}` });
  await expect(app.getByTestId("app-usar")).toBeChecked();
  await page.getByTestId("criar-publicar").click();

  // O agente responde com o modelo e consulta o app que foi marcado.
  await page.getByTestId("inicio-mensagem").fill('Use buscar_pedido com {"numero":"42"}');
  await page.getByTestId("inicio-enviar").click();
  const turns = page.getByTestId("turno");
  await expect(turns.first().getByTestId("turno-resposta")).toContainText("Resultado do app:", { timeout: 30_000 });
  await expect(turns.first().getByTestId("turno-resposta")).toContainText("42");

  // O rastro diz que modelo respondeu, pelo nome (este não aceita esforço).
  await turns.first().getByTestId("turno-passos").click();
  await expect(turns.first().getByTestId("turno-diario")).toContainText("Pensou com DeepSeek V4 Flash");

  // Trocar o estilo do agente muda o custo estimado por tarefa.
  await page
    .getByTestId("conversa")
    .getByRole("link", { name: `Gentil ${stamp}` })
    .click();
  const estimate = page.getByTestId("agente-modelo-atual");
  await page.getByTestId("agente-modelo").selectOption("team/economy");
  await expect(estimate).toContainText("DeepSeek V4 Flash");
  const cheaper = await estimate.textContent();
  await page.getByTestId("agente-modelo").selectOption("team/quality");
  await expect(estimate).toContainText("DeepSeek V4 Pro");
  await expect(estimate).toContainText("por tarefa");
  expect(await estimate.textContent()).not.toBe(cheaper);
  await page.goBack();

  // A pessoa escolhe outro modelo no meio da conversa; vale na próxima mensagem.
  await page.getByTestId("conversa-modelo").selectOption({ label: "DeepSeek V4 Pro" });
  await expect(page.getByTestId("conversa-modelo")).toHaveValue("deepseek/deepseek-v4-pro");
  await expect(page.getByTestId("conversa-modelo")).toBeEnabled();
  await page.getByTestId("conversa-mensagem").fill("E agora?");
  await page.getByTestId("conversa-enviar").click();
  await expect(turns.nth(1).getByTestId("turno-resposta")).toContainText("deepseek-v4-pro recebeu: E agora?", {
    timeout: 30_000,
  });

  // Remover a chave volta para a demonstração, com aviso, e tudo fica na auditoria.
  await nav(page, "nav-modelos");
  await vendor(page).getByTestId("fornecedor-remover").click();
  await expect(page.getByTestId("modelos-situacao")).toContainText("Nenhum fornecedor de modelo conectado");
  await nav(page, "nav-workspace");
  await page.getByTestId("tab-audit").click();
  const audit = page.getByTestId("audit-entry");
  for (const text of [
    "Conectou um fornecedor de modelos",
    "Trocou o modelo de um agente",
    "Removeu um fornecedor de modelos",
  ])
    await expect(audit.filter({ hasText: text }).first()).toBeVisible();
});

test("dois agentes em fornecedores diferentes: tokens e custo estimado por fornecedor, modelo e agente", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  await enter(page, "Alfa Logística · Operações");
  const vendors = [
    { id: "deepseek", name: "DeepSeek", model: "DeepSeek V4 Flash", agent: `Conferente ${stamp}` },
    { id: "mistral", name: "Mistral", model: "Mistral Medium", agent: `Redator ${stamp}` },
  ];
  const card = (id: string) => page.locator(`[data-testid="fornecedor"][data-vendor="${id}"]`);
  await nav(page, "nav-modelos");
  await expect(vendor(page)).toBeVisible();
  for (const v of vendors) {
    if ((await card(v.id).getByTestId("fornecedor-remover").count()) === 0) {
      await card(v.id).getByTestId("fornecedor-abrir").click();
      await card(v.id).getByTestId("modelo-chave").fill(KEY);
      await card(v.id).getByTestId("modelo-conectar").click();
    }
    await expect(card(v.id).getByTestId("fornecedor-estado")).toContainText("Conectado");
  }

  // Um agente em cada fornecedor, cada um com a sua tarefa.
  for (const v of vendors) {
    await page.getByTestId("nav-agentes").click();
    await page.getByTestId("agente-avancado-abrir").click();
    await page.getByTestId("agente-modelo").selectOption({ label: v.model });
    await createAgent(page, v.agent);
    await startConversation(page, v.agent, `Uso ${v.agent}`, "Resuma o dia");
    await expect(page.getByTestId("turno-resposta")).toContainText("recebeu: Resuma o dia", { timeout: 30_000 });
  }

  await nav(page, "nav-painel");
  await page.getByTestId("painel-aba-consumo").click();
  for (const v of vendors) {
    const line = page
      .locator(`[data-testid="painel-fornecedor"][data-vendor="${v.id}"]`)
      .getByTestId("painel-fornecedor-agente")
      .filter({ hasText: v.agent });
    const cost = line.locator("td").nth(1);
    await expect(cost).toContainText("US$");
    await expect(cost).not.toHaveText(/^US\$\s*0,00$/);
    await expect(line.locator("td").nth(2)).toHaveText("1");
    await expect(line.locator("td").nth(3)).toHaveText("1.000");
    await expect(line.locator("td").nth(4)).toHaveText("200");
    await expect(page.getByTestId("painel-modelo").filter({ hasText: v.model })).toBeVisible();
  }
  await expect(page.getByTestId("painel")).toContainText("separados dos créditos de plataforma");

  await nav(page, "nav-modelos");
  for (const v of vendors) {
    await card(v.id).getByTestId("fornecedor-remover").click();
    await expect(card(v.id).getByTestId("fornecedor-abrir")).toBeVisible();
  }
});

test("no celular, a conversa e o menu cabem na tela", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("abrir-menu").click();
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("nav-inicio").click();
  await expect(page.getByTestId("nav-inicio")).toBeHidden();
  for (const path of ["/", "/new-agent", "/models", "/agents", "/connections"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, `${path} passa da largura da tela`).toBe(0);
  }
});

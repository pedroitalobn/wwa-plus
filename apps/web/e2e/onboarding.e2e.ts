import { expect, test } from "@playwright/test";
import { nav } from "./nav.ts";

/**
 * Spec 105 ponta a ponta (E5-006): criar uma organização informando site e CNPJ e ver as áreas e conexões sugeridas, com o motivo de
 * cada uma; o time nasce com as áreas escolhidas. O CNPJ (formato BrasilAPI) e o site de teste rodam na porta 4334
 * (playwright.config.ts). Precisa do banco migrado e semeado.
 */
const API = "http://localhost:4311";
const COMPANIES = "http://127.0.0.1:4334";

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

test("criar uma organização pelo site e pelo CNPJ e ver as áreas e conexões sugeridas", async ({ page }) => {
  // Pessoa recém-cadastrada da semente, sem organização (a primeira passada vê o convite na tela do workspace).
  const name = `Café Aurora ${Date.now()}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Olga Onboarding" });
  await page.goto("/new-organization");

  // CNPJ com dígito errado é recusado antes de sair para a rede.
  await page.getByTestId("onboarding-cnpj").fill("11.222.333/0001-82");
  await page.getByTestId("onboarding-ler").click();
  await expect(page.getByRole("alert")).toBeVisible();

  await page.getByTestId("onboarding-site").fill(`${COMPANIES}/site`);
  await page.getByTestId("onboarding-cnpj").fill("11.222.333/0001-81");
  await page.getByTestId("onboarding-ler").click();

  // O que deu para ler: nome fantasia, razão social, CNAE, porte, cidade e os sinais do site.
  const profile = page.getByTestId("onboarding-perfil");
  await expect(page.getByTestId("onboarding-perfil-nome")).toHaveText("Café Aurora");
  await expect(profile).toContainText("CAFE AURORA COMERCIO DE ALIMENTOS LTDA");
  await expect(profile).toContainText("4791-1/00");
  await expect(profile).toContainText("Empresa de pequeno porte");
  await expect(page.getByTestId("onboarding-sinais")).toContainText("Shopify");

  // Áreas sugeridas com o motivo: o Chefe sempre, Vendas pelo CNAE e pelo site, Produção pela torrefação (CNAE secundário).
  const areas = page.getByTestId("onboarding-area");
  await expect(areas.first()).toHaveAttribute("data-area", "chefe");
  const vendas = page.locator('[data-testid="onboarding-area"][data-area="vendas"]');
  await expect(vendas.getByTestId("onboarding-motivo")).toHaveText("CNAE 4791-1/00 · O site mostra Shopify");
  await expect(page.locator('[data-testid="onboarding-area"][data-area="atendimento"]')).toContainText(
    "O site mostra Shopify e WhatsApp",
  );
  await expect(page.locator('[data-testid="onboarding-area"][data-area="producao"]')).toContainText("1081-3/02");
  await expect(page.locator('[data-testid="onboarding-area"][data-area="rh"]')).toContainText("página de vagas");

  // Conexões sugeridas com o motivo.
  const shopify = page.locator('[data-testid="onboarding-conexao"][data-key="shopify"]');
  await expect(shopify).toContainText("O site mostra Shopify");
  await expect(page.locator('[data-testid="onboarding-conexao"][data-key="whatsapp"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="onboarding-conexao"][data-key="email"]')).toContainText("Toda empresa");

  // Escolhe as áreas (tira Produção), dá o nome e cria.
  await page.locator('[data-testid="onboarding-area"][data-area="producao"]').locator("input").uncheck();
  await page.getByTestId("onboarding-nome").fill(name);
  // Os três agentes da empresa toda vêm marcados; as áreas que a empresa não sugeriu ficam à mão, desmarcadas.
  await expect(page.getByTestId("onboarding-para-todos").getByTestId("onboarding-area")).toHaveCount(3);
  for (const more of await page.getByTestId("onboarding-mais-areas").locator("input").all())
    await expect(more).not.toBeChecked();
  const total = await areas.locator("input:checked").count();
  await expect(page.getByTestId("onboarding-criar")).toHaveText(`Criar organização com ${total} áreas`);
  await page.getByTestId("onboarding-criar").click();
  await expect(page.getByTestId("onboarding-pronto")).toContainText(`${name} está pronta`);

  // O time nasceu com as áreas escolhidas, no workspace Principal da organização nova.
  await page.getByTestId("onboarding-ver-time").click();
  const choices = page.getByTestId("agente-escolha").locator("option");
  await expect(choices.filter({ hasText: "Vendas" })).toHaveCount(1);
  await expect(choices.filter({ hasText: "Chefe" })).toHaveCount(1);
  await expect(choices.filter({ hasText: "Produção" })).toHaveCount(0);

  await nav(page, "nav-workspace");
  await expect(page.getByTestId("workspace-name")).toHaveText(`${name} · Principal`);
});

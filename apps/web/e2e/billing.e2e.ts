import { expect, type Page, test } from "@playwright/test";
import { expectNoNav, nav } from "./nav.ts";

/**
 * Spec 005 ponta a ponta com o provedor de pagamento simulado (só fora de produção): a dona assina um plano pago, volta do pagamento
 * com o plano ativo e os créditos do plano; quem não tem billing.manage não vê a Cobrança. A verificação com a Stripe em modo de teste
 * depende da chave no ambiente (docs/99 #14). Precisa do banco migrado e semeado.
 */
test.beforeEach(async ({ request }) => {
  const response = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function enterAs(page: Page, name: string, workspace: string) {
  await page.goto("/workspace");
  await page.getByTestId("dev-user").selectOption({ label: name });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await expect(page.getByTestId("workspace-name")).toBeVisible();
}

test("a dona assina um plano pago pelo checkout simulado e volta com plano e créditos", async ({ page }) => {
  await enterAs(page, "Ana Alfa", "Alfa Logística · Operações");
  await nav(page, "nav-cobranca");
  await expect(page.getByTestId("cobranca-plano")).toBeVisible();
  // Rodável de novo: assina o plano pago que ainda não é o atual.
  const target = (await page.getByTestId("plano-pro").getByText("Seu plano").count()) > 0 ? "business" : "pro";
  const expected = target === "pro" ? { name: "Pro", credits: "2.000" } : { name: "Business", credits: "10.000" };

  await page.getByTestId(`assinar-${target}`).click();
  await expect(page).toHaveURL(/\/billing\/simulated\?session=sim_/);
  await page.getByTestId("simulado-desistir").click();
  await expect(page.getByTestId("cobranca-aviso")).toHaveText("Pagamento cancelado; nada mudou.");

  await page.getByTestId(`assinar-${target}`).click();
  await page.getByTestId("simulado-pagar").click();
  await expect(page.getByTestId("cobranca-aviso")).toHaveText("Pagamento confirmado: o plano já está ativo.");
  await expect(page.getByTestId("cobranca-plano")).toContainText(`Plano ${expected.name}`);
  await expect(page.getByTestId("cobranca-saldo")).toHaveText(
    `${expected.credits} de ${expected.credits} créditos neste ciclo`,
  );
  await expect(page.getByTestId("cobranca-plano")).toContainText("Você é a pessoa titular do plano.");
  await expect(page.getByTestId("ledger-entry").first()).toContainText(`Créditos do plano · ${expected.name}`);
  await expect(page).toHaveURL(/\/billing$/);
});

test("quem não tem billing.manage não vê a Cobrança", async ({ page }) => {
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await expectNoNav(page, "nav-cobranca");
  await page.goto("/billing");
  await expect(page.getByTestId("cobranca").getByRole("status")).toHaveText("Você não tem permissão para isso.");
});

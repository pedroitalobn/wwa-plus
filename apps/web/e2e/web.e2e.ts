import { expect, test } from "@playwright/test";
import { nav } from "./nav.ts";

/**
 * Spec 156 ponta a ponta: perfis de proxy, recusa de destino interno e raspagem real pelo worker (Crawl4AI).
 * Precisa do banco e do worker (`WWA_E2E_SCRAPER=1` sobe o worker no playwright.config.ts). No CI os dois são obrigatórios.
 */
test.beforeEach(async ({ request }) => {
  const db = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = db?.status() === 200 && process.env.WWA_E2E_SCRAPER === "1";
  if (process.env.CI) expect(ready, "no CI a tela Web precisa do banco e do worker de raspagem").toBe(true);
  test.skip(!ready, "sem banco ou sem worker: rode pnpm db:migrate, pnpm db:seed e WWA_E2E_SCRAPER=1");
});

async function openWeb(page: import("@playwright/test").Page) {
  await page.goto("/web");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
}

test("perfil de proxy guarda a senha sem mostrar e destino interno é recusado", async ({ page }) => {
  await openWeb(page);
  const name = `Proxy ${Date.now()}`;
  await page.getByTestId("proxy-name").fill(name);
  await page.getByTestId("proxy-host").fill("proxy.exemplo.com");
  await page.getByTestId("proxy-port").fill("3128");
  await page.getByTestId("proxy-username").fill("cliente");
  await page.getByTestId("proxy-password").fill("senha-que-nao-volta");
  await page.getByTestId("proxy-create").click();
  const item = page.getByTestId("proxy").filter({ hasText: name });
  await expect(item).toContainText("Com usuário e senha");
  expect(await page.content()).not.toContain("senha-que-nao-volta");
  await item.getByRole("button", { name: "Remover" }).click();
  await expect(item).toHaveCount(0);

  await page.getByTestId("scrape-url").fill("http://169.254.169.254/latest/meta-data/");
  await page.getByTestId("scrape-submit").click();
  await expect(page.getByTestId("scrape-error")).toHaveText("Esse endereço é interno e não pode ser raspado.");
});

test("raspa uma página pública como Markdown pelo worker", async ({ page }) => {
  test.setTimeout(90_000);
  await openWeb(page);
  await page.getByTestId("scrape-proxy").selectOption({ label: "Sem proxy" });
  await page.getByTestId("scrape-url").fill("https://example.com/");
  await page.getByTestId("scrape-submit").click();
  await expect(page.getByTestId("scrape-title")).toHaveText("Example Domain", { timeout: 45_000 });
  await expect(page.getByTestId("scrape-markdown")).toContainText("documentation examples");

  // Spec 005: a raspagem lançou o débito de 1 crédito no ledger da organização.
  await nav(page, "nav-cobranca");
  await expect(page.getByTestId("ledger-entry").first()).toContainText("Uso · Raspagem de página");
  await expect(page.getByTestId("ledger-entry").first()).toContainText("-1");
});

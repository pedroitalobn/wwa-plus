import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 002 ponta a ponta: entrar como pessoas de organizações diferentes, alternar live/test e ver a auditoria.
 * Precisa do banco migrado e semeado (pnpm db:migrate && pnpm db:seed); sem banco, é pulado com aviso.
 */
test.beforeEach(async ({ request }) => {
  const response = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  // No CI o banco é obrigatório: uma API que perdeu o banco precisa falhar aqui, não pular os testes.
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

const titles = (page: Page) => page.getByTestId("note").locator("span.font-medium");

async function enterAs(page: Page, name: string) {
  await page.goto("/workspace");
  await page.getByTestId("dev-user").selectOption({ label: name });
}

test("pessoas de organizações diferentes não veem os dados umas das outras", async ({ page }) => {
  const unique = `Só da Alfa ${Date.now()}`;
  await enterAs(page, "Ana Alfa");
  await expect(page.getByTestId("workspace").locator("option")).toHaveText([
    "Alfa Logística · Operações",
    "Alfa Varejo · Atendimento",
    "Alfa Varejo · E-commerce",
  ]);
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-live").click();
  await page.getByTestId("note-title").fill(unique);
  await page.getByTestId("note-create").click();
  await expect(titles(page).filter({ hasText: unique })).toHaveCount(1);

  await enterAs(page, "Bruno Beta");
  await expect(page.getByTestId("workspace-name")).toHaveText("Beta Serviços · Suporte");
  await expect(page.getByTestId("workspace")).toHaveCount(0); // um só workspace: sem seletor
  await expect(titles(page).first()).toBeVisible();
  await expect(titles(page).filter({ hasText: "Alfa" })).toHaveCount(0);
});

test("live e test ficam separados e o ambiente de teste é sinalizado", async ({ page }) => {
  const unique = `Rascunho ${Date.now()}`;
  await enterAs(page, "Ana Alfa");
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · E-commerce" });
  await page.getByTestId("env-test").click();
  await expect(page.getByTestId("test-banner")).toBeVisible();
  await page.getByTestId("note-title").fill(unique);
  await page.getByTestId("note-create").click();
  await expect(titles(page).filter({ hasText: unique })).toHaveCount(1);

  await page.getByTestId("env-live").click();
  await expect(page.getByTestId("test-banner")).toHaveCount(0);
  await expect(titles(page).first()).toBeVisible();
  await expect(titles(page).filter({ hasText: unique })).toHaveCount(0);
});

test("criar e apagar aparecem na auditoria do ambiente", async ({ page }) => {
  const unique = `Auditar ${Date.now()}`;
  await enterAs(page, "Ana Alfa");
  await page.getByTestId("workspace").selectOption({ label: "Alfa Logística · Operações" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("note-title").fill(unique);
  await page.getByTestId("note-create").click();
  const note = page.getByTestId("note").filter({ hasText: unique });
  await expect(note).toHaveCount(1);
  await note.getByRole("button").click();
  await expect(note).toHaveCount(0);
  await page.getByTestId("tab-audit").click();
  await expect(page.getByTestId("audit-entry").first()).toContainText("Apagou uma anotação");
  await expect(page.getByTestId("audit-entry").nth(1)).toContainText("Criou uma anotação");
});

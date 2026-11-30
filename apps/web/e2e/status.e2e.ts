import { expect, test } from "@playwright/test";

const textos = {
  "pt-BR": { titulo: "Status do sistema", ambiente: "Teste", banco: "Banco de dados" },
  en: { titulo: "System status", ambiente: "Test", banco: "Database" },
  es: { titulo: "Estado del sistema", ambiente: "Prueba", banco: "Base de datos" },
} as const;

test("mostra o status vindo da API e troca os três idiomas", async ({ page }) => {
  await page.goto("/status");
  const card = page.getByTestId("status-card");
  await expect(card).toBeVisible();
  await expect(page.getByTestId("version")).toHaveText("0.1.0");
  await expect(page.getByTestId("dependency-database")).toBeVisible();
  await expect(page.getByTestId("dependency-messaging")).toBeVisible();

  for (const [locale, esperado] of Object.entries(textos)) {
    await page.getByTestId("locale").selectOption(locale);
    await expect(page.locator("h1")).toHaveText(esperado.titulo);
    await expect(page.getByTestId("environment")).toHaveText(esperado.ambiente);
    await expect(page.getByTestId("dependency-database")).toContainText(esperado.banco);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
  }
});

test("troca entre os modos Roxo e Papel", async ({ page }) => {
  await page.goto("/status");
  await page.getByRole("button", { name: "Papel" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Roxo" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

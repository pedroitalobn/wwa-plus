import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 164 ponta a ponta: entrar pelo nome de usuário, pelo link no e-mail, trocar a senha pelo link e entrar com o celular e o código,
 * tudo pela caixa de saída de desenvolvimento. Precisa do banco (no CI é obrigatório).
 */
test.beforeEach(async ({ request, page }) => {
  const db = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = db?.status() === 200;
  if (process.env.CI) expect(ready, "no CI o auth precisa do banco").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate e pnpm db:seed");
  // Cada teste vem de um IP de cliente próprio: os limites de cadastro e envio são por IP e os testes rodam em paralelo.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${1 + Math.floor(Math.random() * 250)}` });
});

async function signUpAndConfirm(page: Page, name: string, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByTestId("auth-switch").click();
  await page.getByTestId("auth-name").fill(name);
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toContainText(email);
  const link = await page.getByTestId("dev-verify-link").getAttribute("href");
  await page.goto(link ?? "");
  await expect(page.getByTestId("nav-user")).toHaveText(name);
}

test("nome de usuário: troca em Segurança e entra com ele e a senha", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const password = `senha-${randomUUID()}`;
  await signUpAndConfirm(page, "Gil Usuário", `gil.${stamp}@exemplo.com`, password);

  await page.goto("/security");
  await expect(page.getByTestId("seg-usuario")).toHaveValue(/^gilusuario/);
  await page.getByTestId("seg-usuario").fill(`gil.${stamp}`);
  await page.getByTestId("seg-usuario-salvar").click();
  await expect(page.getByTestId("seg-acesso-ok")).toHaveText("Nome de usuário salvo.");

  await page.getByTestId("nav-sair").click();
  await page.getByTestId("auth-email").fill(`gil.${stamp}`);
  await page.getByTestId("auth-password").fill("errada-000000");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-error")).toHaveText("E-mail, nome de usuário ou senha incorretos.");
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("nav-user")).toHaveText("Gil Usuário");
});

test("link no e-mail e esqueci a senha", async ({ page }) => {
  const email = `hana.${Date.now()}@exemplo.com`;
  await signUpAndConfirm(page, "Hana Link", email, `senha-${randomUUID()}`);
  await page.getByTestId("nav-sair").click();

  await page.getByTestId("auth-magic").click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toContainText(email);
  await page.goto((await page.getByTestId("dev-verify-link").getAttribute("href")) ?? "");
  await expect(page.getByTestId("nav-user")).toHaveText("Hana Link");
  await page.getByTestId("nav-sair").click();

  await page.getByTestId("auth-forgot").click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toContainText(email);
  await page.goto((await page.getByTestId("dev-verify-link").getAttribute("href")) ?? "");
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  const newPassword = `nova-${randomUUID()}`;
  await page.getByTestId("reset-password").fill(newPassword);
  await page.getByTestId("reset-repeat").fill(`${newPassword}x`);
  await page.getByTestId("reset-submit").click();
  await expect(page.getByTestId("auth-error")).toHaveText("As senhas não são iguais.");
  await page.getByTestId("reset-repeat").fill(newPassword);
  await page.getByTestId("reset-submit").click();
  await expect(page.getByTestId("reset-ok")).toBeVisible();

  await page.goto("/sign-in");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(newPassword);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("nav-user")).toHaveText("Hana Link");
});

test("celular: cadastra com código em Segurança e entra com outro código", async ({ page }) => {
  const phone = `+55119${String(Date.now()).slice(-8)}`;
  await signUpAndConfirm(page, "Ivo Celular", `ivo.${Date.now()}@exemplo.com`, `senha-${randomUUID()}`);

  await page.goto("/security");
  await expect(page.getByTestId("seg-celular")).toHaveText("Nenhum celular cadastrado.");
  await page.getByTestId("seg-celular-numero").fill(phone);
  await page.getByTestId("seg-celular-enviar").click();
  let code = "";
  await expect
    .poll(async () => {
      const sent = await page.request.post("http://localhost:4311/rpc/dev/emails", { data: { json: { to: phone } } });
      code = /\b(\d{6})\b/.exec(JSON.stringify(await sent.json()))?.[1] ?? "";
      return code;
    })
    .toMatch(/^\d{6}$/);
  await page.getByTestId("seg-celular-codigo").fill(code);
  await page.getByTestId("seg-celular-confirmar").click();
  await expect(page.getByTestId("seg-celular")).toHaveText(phone);

  await page.getByTestId("nav-sair").click();
  await page.getByTestId("auth-phone").click();
  await page.getByTestId("auth-phone-number").fill(phone);
  await page.getByTestId("auth-submit").click();
  const shown = (await page.getByTestId("dev-code").textContent()) ?? "";
  await page.getByTestId("auth-code").fill(/(\d{6})/.exec(shown)?.[1] ?? "");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("nav-user")).toHaveText("Ivo Celular");
});

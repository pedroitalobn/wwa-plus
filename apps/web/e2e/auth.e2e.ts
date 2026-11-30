import { createHmac, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 003 ponta a ponta: criar conta, confirmar pelo link da caixa de saída de desenvolvimento, passkey num autenticador
 * WebAuthn virtual e 2FA pedido no login seguinte. Precisa do banco (no CI é obrigatório).
 */
test.beforeEach(async ({ request }) => {
  const db = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = db?.status() === 200;
  if (process.env.CI) expect(ready, "no CI o auth precisa do banco").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate e pnpm db:seed");
});

/** TOTP (RFC 6238) como o aplicativo autenticador calcularia. */
function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((b) => Number.parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const offset = (h.at(-1) ?? 0) & 0xf;
  return String((h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function signUpAndConfirm(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByTestId("auth-switch").click();
  await page.getByTestId("auth-name").fill("Eva Teste");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toContainText(email);
  const link = await page.getByTestId("dev-verify-link").getAttribute("href");
  await page.goto(link ?? "");
  await expect(page.getByTestId("nav-user")).toHaveText("Eva Teste");
}

test("conta por e-mail: confirmação obrigatória, depois entra", async ({ page }) => {
  const email = `eva.${Date.now()}@exemplo.com`;
  const password = `senha-${randomUUID()}`;
  await page.goto("/entrar");
  await page.getByTestId("auth-switch").click();
  await page.getByTestId("auth-name").fill("Eva Teste");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-enviado")).toBeVisible();
  await page.getByRole("button", { name: "Já tem conta? Entrar" }).click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-error")).toHaveText("Confirme seu e-mail antes de entrar.");
});

test("passkey num autenticador virtual e 2FA pedido no login seguinte", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  const email = `eva.${Date.now()}@exemplo.com`;
  const password = `senha-${randomUUID()}`;
  await signUpAndConfirm(page, email, password);

  await page.goto("/seguranca");
  await page.getByTestId("seg-passkey-nome").fill("Notebook");
  await page.getByTestId("seg-passkey-adicionar").click();
  await expect(page.getByTestId("seg-passkey")).toContainText("Notebook");
  await page.getByTestId("nav-sair").click();
  await page.getByTestId("auth-passkey").click();
  await expect(page.getByTestId("nav-user")).toHaveText("Eva Teste");

  await page.goto("/seguranca");
  await page.getByTestId("seg-2fa-senha").fill(password);
  await page.getByTestId("seg-2fa-acao").click();
  const uri = (await page.getByTestId("seg-2fa-uri").textContent())?.trim() ?? "";
  const secret = new URL(uri).searchParams.get("secret") ?? "";
  await expect(page.getByTestId("seg-2fa-recuperacao").locator("li")).not.toHaveCount(0);
  await page.getByTestId("seg-2fa-codigo").fill(totp(secret));
  await page.getByTestId("seg-2fa-confirmar").click();
  await expect(page.getByTestId("seg-2fa-estado")).toHaveText("Ligada");

  await page.getByTestId("nav-sair").click();
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-submit").click();
  await expect(page.locator("h1")).toHaveText("Verificação em duas etapas");
  await page.getByTestId("auth-code").fill("000000");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-error")).toHaveText("Código inválido.");
  await page.getByTestId("auth-code").fill(totp(secret));
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("nav-user")).toHaveText("Eva Teste");
});

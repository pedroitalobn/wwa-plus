import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 007 ponta a ponta: chave wwa_test criada pela tela, leitura pela API pública, escrita recusada pelo escopo, idempotência e
 * revogação. Precisa do banco migrado e semeado.
 */
const API = "http://localhost:4311";

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function createKey(page: Page, name: string, extraScope?: string) {
  await page.getByTestId("chave-nome").fill(name);
  if (extraScope) await page.getByLabel(extraScope).check();
  await page.getByTestId("chave-criar").click();
  // O segredo novo aparece junto com a chave na lista; antes disso a tela ainda mostra o da chave anterior.
  await expect(page.getByTestId("chave").filter({ hasText: name })).toHaveCount(1);
  const secret = (await page.getByTestId("chave-segredo").textContent()) ?? "";
  expect(secret).toMatch(/^wwa_test_[0-9A-Za-z]{43}$/);
  return secret;
}

test("chave wwa_test de leitura lê pela API, escrita é recusada, Idempotency-Key dá um só efeito, revogar desliga", async ({
  page,
}) => {
  const stamp = Date.now();
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-api").click();
  await expect(page.getByTestId("chaves")).toContainText("Estas chaves só alcançam o ambiente Teste deste workspace.");

  // Passo 1 e 2: chave só de leitura; ler funciona, escrever não.
  const reader = await createKey(page, `Leitura ${stamp}`);
  const auth = (secret: string) => ({ authorization: `Bearer ${secret}` });
  const list = await page.request.get(`${API}/v1/notes`, { headers: auth(reader) });
  expect(list.status()).toBe(200);
  expect(list.headers()["wwa-version"]).toBe("2026-12-01");
  const denied = await page.request.post(`${API}/v1/notes`, { headers: auth(reader), data: { title: `Não ${stamp}` } });
  expect(denied.status()).toBe(403);

  // Passo 3: com escrita, a mesma Idempotency-Key duas vezes cria uma anotação só.
  const writer = await createKey(page, `Escrita ${stamp}`, "Criar e apagar anotações");
  const title = `Pela API ${stamp}`;
  const post = () =>
    page.request.post(`${API}/v1/notes`, {
      headers: { ...auth(writer), "idempotency-key": `pedido-${stamp}` },
      data: { title },
    });
  const first = await post();
  const second = await post();
  expect(first.status()).toBe(201);
  expect(second.status()).toBe(201);
  expect(second.headers()["idempotent-replayed"]).toBe("true");
  expect((await second.json()).id).toBe((await first.json()).id);
  await page.getByTestId("nav-workspace").click();
  await expect(page.getByTestId("note").filter({ hasText: title })).toHaveCount(1);

  // Revogar a chave de leitura: o próximo pedido é recusado.
  await page.getByTestId("nav-api").click();
  await page
    .getByTestId("chave")
    .filter({ hasText: `Leitura ${stamp}` })
    .getByRole("button")
    .click();
  await expect(page.getByTestId("chave").filter({ hasText: `Leitura ${stamp}` })).toContainText("Revogada");
  expect((await page.request.get(`${API}/v1/notes`, { headers: auth(reader) })).status()).toBe(401);
});

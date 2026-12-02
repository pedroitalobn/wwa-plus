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

test("webhook assinado: a anotação criada chega ao receptor com WWA-Signature que confere", async ({ page }) => {
  const { createServer } = await import("node:http");
  const { createHmac } = await import("node:crypto");
  const received: { body: string; signature: string; event: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
    });
    req.on("end", () => {
      received.push({ body, signature: String(req.headers["wwa-signature"]), event: String(req.headers["wwa-event"]) });
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const stamp = Date.now();
    await page.goto("/");
    await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
    await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · E-commerce" });
    await page.getByTestId("env-test").click();
    await page.getByTestId("nav-api").click();
    const url = `http://127.0.0.1:${port}/hook-${stamp}`;
    await page.getByTestId("webhook-url").fill(url);
    await page.getByTestId("webhook-criar").click();
    await expect(page.getByTestId("webhook").filter({ hasText: url })).toHaveCount(1);
    const secret = (await page.getByTestId("webhook-segredo").textContent()) ?? "";
    expect(secret).toMatch(/^whsec_/);

    const title = `Com webhook ${stamp}`;
    await page.getByTestId("nav-workspace").click();
    await page.getByTestId("note-title").fill(title);
    await page.getByTestId("note-create").click();
    await expect.poll(() => received.filter((r) => r.body.includes(title)).length, { timeout: 15_000 }).toBe(1);
    const hit = received.find((r) => r.body.includes(title));
    const [t, v1] = (hit?.signature ?? "").split(",").map((p) => p.split("=")[1]);
    expect(v1).toBe(createHmac("sha256", secret).update(`${t}.${hit?.body}`).digest("hex"));
    expect(hit?.event).toBe("note.created");

    await page.getByTestId("nav-api").click();
    await expect(page.getByTestId("webhook-entrega").first()).toContainText("Anotação criada · Entregue · HTTP 204");
    await page.getByTestId("webhook").filter({ hasText: url }).getByRole("button").click();
    await expect(page.getByTestId("webhook").filter({ hasText: url })).toHaveCount(0);
  } finally {
    server.close();
  }
});

import { expect, test } from "@playwright/test";

/**
 * Spec 137 ponta a ponta (E5-003): procurar um agente por área, experimentar sem instalar (execuções gravadas, nada criado) e replicar,
 * vendo o recibo de instalação e o agente novo. Precisa do banco migrado e semeado (o catálogo oficial vem na migração 0018).
 */
const API = "http://localhost:4311";

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

test("procurar por área, experimentar sem instalar e replicar com recibo", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  const agentOptions = page.getByTestId("agente-escolha").locator("option", { hasText: "Conciliador bancário" });
  const before = (await page.getByTestId("agente-escolha").count()) === 0 ? 0 : await agentOptions.count();

  await page.getByTestId("nav-galeria").click();
  // A versão oferecida é a aprovada mais recente (a 1.2.0 ainda está em revisão).
  await page.getByTestId("galeria-area").selectOption("atendimento");
  await expect(page.getByTestId("galeria-item")).toHaveCount(1);
  await expect(page.getByTestId("galeria-versao")).toContainText("Versão 1.1.0 · revisada por Equipe de revisão WWA");

  await page.getByTestId("galeria-area").selectOption("financas");
  const item = page.getByTestId("galeria-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Conciliador bancário");
  await expect(item.getByTestId("galeria-item-area")).toHaveText("Finanças");

  // Experimentar: execuções gravadas, sem instalar nada.
  await item.getByTestId("galeria-experimentar").click();
  await expect(item.getByTestId("galeria-execucoes")).toContainText("Confira a conciliação de novembro");
  await expect(item.getByTestId("galeria-resposta")).toContainText("Fechou, menos uma tarifa");

  // Replicar: recibo com a versão, a impressão e as ferramentas aprovadas.
  await item.getByTestId("galeria-replicar").click();
  const receipt = item.getByTestId("galeria-recibo");
  await expect(receipt).toContainText("Agente Conciliador bancário criado a partir da versão 1.0.0");
  await expect(receipt.getByTestId("galeria-recibo-impressao")).toHaveText(/Impressão do pacote: [0-9a-f]{64}/);
  await expect(receipt).toContainText("Ferramentas aprovadas: check (Desfaz com um clique)");
  await receipt.getByTestId("galeria-ver-agente").click();
  await expect(agentOptions).toHaveCount(before + 1);
});

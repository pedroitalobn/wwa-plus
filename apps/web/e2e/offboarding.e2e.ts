import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 129 ponta a ponta (E4-007): ver o estado de cada conexão e desligar uma pessoa, vendo a conexão pessoal dela cair. A pessoa é
 * descartável (`dev.addMember`, só fora de produção). Precisa do banco migrado e semeado e do servidor MCP de teste na porta 4331.
 */
const API = "http://localhost:4311";
const ALFA_VAREJO = "00000000-0000-4000-8000-0000000000a1";

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function enter(page: Page, user: string, workspace: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: user });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await page.getByTestId("env-test").click();
}

test("ver o estado das conexões e desligar uma pessoa derruba a conexão pessoal dela", async ({ page }) => {
  const stamp = Date.now();
  const eva = `Eva ${stamp}`;
  const added = await page.request.post(`${API}/rpc/dev/addMember`, {
    data: { json: { organizationId: ALFA_VAREJO, name: eva, email: `eva-${stamp}@alfa.example` } },
  });
  expect(added.status()).toBe(200);

  // A Eva conecta a conta pessoal dela (só pode a pessoal: não tem agents.manage).
  await enter(page, eva, "Atendimento");
  await page.getByTestId("nav-conexoes").click();
  await expect(page.getByTestId("mcp-escopo").locator("option")).toHaveText(["Pessoal (minha conta)"]);
  await page.getByTestId("mcp-nome").fill(`CRM da ${eva}`);
  await page.getByTestId("mcp-url").fill("http://127.0.0.1:4331/mcp");
  await page.getByTestId("mcp-conectar").click();
  const hers = page.getByTestId("mcp-conexao").filter({ hasText: `CRM da ${eva}` });
  await expect(hers.getByTestId("mcp-estado")).toHaveText("Conectada");
  await expect(hers.getByTestId("mcp-saude")).toContainText("Pessoal, sua");

  // A Ana vê o estado de cada conexão, inclusive a pessoal da Eva.
  await enter(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-conexoes").click();
  await expect(hers.getByTestId("mcp-estado")).toHaveText("Conectada");
  await expect(hers.getByTestId("mcp-saude")).toContainText("Pessoal, de outra pessoa");
  await expect(hers.getByTestId("mcp-saude")).toContainText("última verificação boa");

  // Desligar a Eva na tela "Acessos".
  await page.getByTestId("nav-acessos").click();
  const person = page.getByTestId("acessos-pessoa").filter({ hasText: eva });
  await person.getByTestId("desligar-pessoa").click();
  await person.getByTestId("confirmar-desligamento").click();
  await expect(page.getByTestId("desligamento-feito")).toHaveText(
    `${eva} saiu da organização; 1 conexão(ões) pessoal(is) revogada(s).`,
  );
  await expect(page.getByTestId("acessos-pessoa").filter({ hasText: eva })).toHaveCount(0);

  // A conexão pessoal dela caiu e o alerta aparece.
  await page.getByTestId("nav-conexoes").click();
  await expect(hers.getByTestId("mcp-estado")).toHaveText("Revogada");
  await expect(hers).toContainText("a pessoa saiu da organização");
  await expect(hers.getByTestId("mcp-atualizar")).toHaveCount(0);
  await expect(page.getByTestId("mcp-alerta")).toBeVisible();
});

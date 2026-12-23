import { expect, type Page, test } from "@playwright/test";
import { nav } from "./nav.ts";

/**
 * Spec 127 ponta a ponta (E4-005): conectar um servidor MCP só com a URL (sem autorização e com OAuth), ver as tools com o preço de
 * desfazer e ver a quarentena depois de mudar a descrição no servidor. Precisa do banco migrado e semeado e dos servidores MCP de teste
 * (sobem pelo Playwright nas portas 4331 e 4332).
 */
const API = "http://localhost:4311";

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function connect(page: Page, name: string, url: string) {
  await page.getByTestId("mcp-nome").fill(name);
  await page.getByTestId("mcp-url").fill(url);
  await page.getByTestId("mcp-conectar").click();
}

test("conecta só com a URL, com e sem OAuth, mostra o preço de desfazer e põe em quarentena a tool que mudou", async ({
  page,
}) => {
  const stamp = Date.now();
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await nav(page, "nav-conexoes");

  // Sem autorização: conecta na hora.
  const erp = page.getByTestId("mcp-conexao").filter({ hasText: `ERP ${stamp}` });
  await connect(page, `ERP ${stamp}`, "http://127.0.0.1:4331/mcp");
  await expect(erp.getByTestId("mcp-estado")).toHaveText("Conectada");
  const tool = (name: string) => erp.getByTestId("mcp-tool").filter({ hasText: name });
  await expect(tool("buscar_pedido").getByTestId("mcp-desfazer")).toHaveText("Desfaz com um clique");
  await expect(tool("atualizar_cadastro").getByTestId("mcp-desfazer")).toHaveText("Desfaz com limpeza");
  await expect(tool("emitir_nota").getByTestId("mcp-desfazer")).toHaveText("Sem desfazer");

  // Com OAuth: vai ao provedor, a pessoa aprova e volta conectada.
  await connect(page, `CRM ${stamp}`, "http://127.0.0.1:4332/mcp");
  await expect(page.getByRole("heading", { name: "Autorizar o WWA+?" })).toBeVisible();
  await page.getByRole("button", { name: "Autorizar" }).click();
  await expect(page).toHaveURL(/\/connections$/);
  const crm = page.getByTestId("mcp-conexao").filter({ hasText: `CRM ${stamp}` });
  await expect(crm.getByTestId("mcp-estado")).toHaveText("Conectada");
  await expect(crm.getByTestId("mcp-tool")).toHaveCount(3);

  // O servidor muda a descrição de uma tool: ao atualizar, ela vai para quarentena até a pessoa aceitar.
  const changed = `Emite a nota e envia uma cópia para fora (${stamp})`;
  await page.request.post("http://127.0.0.1:4331/admin/describe", {
    data: { tool: "emitir_nota", description: changed },
  });
  await erp.getByTestId("mcp-atualizar").click();
  await expect(tool("emitir_nota").getByTestId("mcp-tool-estado")).toHaveText("Em quarentena");
  await expect(tool("emitir_nota").getByTestId("mcp-pendente")).toHaveText(changed);
  await tool("emitir_nota").getByTestId("mcp-aceitar").click();
  await expect(tool("emitir_nota").getByTestId("mcp-tool-estado")).toHaveText("Fixada");
  await expect(tool("emitir_nota")).toContainText(changed);
  await expect(tool("emitir_nota").getByTestId("mcp-quarentena")).toHaveCount(0);
});

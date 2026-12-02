import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 004 ponta a ponta: a dona cria o papel "Ler auditoria" e a função Supervisor e atribui ao Caio só no Atendimento. Tela e API
 * concordam (SC-003): o que aparece funciona, e o que a API recusa não aparece. Precisa do banco migrado e semeado.
 */
test.beforeEach(async ({ request }) => {
  const response = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function enterAs(page: Page, name: string, workspace?: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: name });
  if (workspace !== undefined) await page.getByTestId("workspace").selectOption({ label: workspace });
  await expect(page.getByTestId("workspace-name")).toBeVisible();
}

/** O mesmo pedido que a tela faria, com a identidade e o workspace do Caio. */
async function auditStatus(page: Page, userId: string, workspaceId: string) {
  const response = await page.request.post("http://localhost:4311/rpc/audit/list", {
    data: { json: { limit: 5 } },
    headers: { "x-wwa-dev-user": userId, "x-wwa-workspace": workspaceId, "x-wwa-environment": "live" },
  });
  return response.status();
}

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const ATENDIMENTO = "00000000-0000-4000-8000-00000000a101";
const ECOMMERCE = "00000000-0000-4000-8000-00000000a102";

test("Supervisor no Atendimento vê a auditoria lá e não no E-commerce; membro comum não vê Acessos", async ({
  page,
}) => {
  const stamp = Date.now();
  const roleName = `Ler auditoria ${stamp}`;
  const functionName = `Supervisor ${stamp}`;

  // Membro comum, sem função: papel padrão (Operador). Sem Acessos e sem auditoria, na tela e na API.
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await expect(page.getByTestId("tab-notes")).toBeVisible();
  await expect(page.getByTestId("tab-audit")).toHaveCount(0);
  await expect(page.getByTestId("nav-acessos")).toHaveCount(0);
  expect(await auditStatus(page, CAIO, ATENDIMENTO)).toBe(403);
  await page.goto("/acessos");
  await expect(page.getByTestId("acessos").getByRole("status")).toHaveText("Você não tem permissão para isso.");

  // A dona monta o papel, a função e a atribuição pela tela.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  await page.getByTestId("papel-nome").fill(roleName);
  await page.getByLabel("Ver a auditoria").check();
  await page.getByTestId("papel-criar").click();
  await expect(page.getByTestId("acessos-papel").filter({ hasText: roleName })).toContainText("Ver a auditoria");

  await page.getByTestId("funcao-nome").fill(functionName);
  await page.getByLabel("Operador", { exact: true }).check();
  await page.getByLabel(roleName).check();
  await page.getByTestId("funcao-criar").click();
  await expect(page.getByTestId("acessos-funcao").filter({ hasText: functionName })).toContainText(
    `Operador, ${roleName}`,
  );

  await page.getByTestId("atribuir-pessoa").selectOption({ label: "Caio Colaborador" });
  await page.getByTestId("atribuir-funcao").selectOption({ label: functionName });
  await page.getByTestId("atribuir-escopo").selectOption({ label: "Só em Atendimento" });
  await page.getByTestId("atribuir-botao").click();
  const caioRow = page.getByTestId("acessos-pessoa").filter({ hasText: "Caio Colaborador" });
  await expect(caioRow.getByTestId("acessos-atribuicao")).toHaveText(new RegExp(`${functionName} · Só em Atendimento`));

  // Caio: auditoria no Atendimento (tela e API); no E-commerce, nada aparece e a API recusa.
  await enterAs(page, "Caio Colaborador", "Atendimento");
  // Como Supervisor (Operador + Ler auditoria), cria uma anotação e a vê na auditoria (não depende do que o banco já tem).
  await page.getByTestId("note-title").fill(`Do Supervisor ${stamp}`);
  await page.getByTestId("note-create").click();
  await expect(page.getByTestId("note").filter({ hasText: `Do Supervisor ${stamp}` })).toHaveCount(1);
  await page.getByTestId("tab-audit").click();
  await expect(page.getByTestId("audit-entry").first()).toContainText("Criou uma anotação");
  expect(await auditStatus(page, CAIO, ATENDIMENTO)).toBe(200);
  // Só uma organização: o seletor mostra o nome do workspace sem a organização.
  await page.getByTestId("workspace").selectOption({ label: "E-commerce" });
  await expect(page.getByTestId("workspace-name")).toHaveText("Alfa Varejo · E-commerce");
  await expect(page.getByTestId("tab-audit")).toHaveCount(0);
  expect(await auditStatus(page, CAIO, ECOMMERCE)).toBe(403);
  await expect(page.getByTestId("nav-acessos")).toHaveCount(0);

  // A dona remove a atribuição: a próxima requisição já é recusada.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  await caioRow.getByTestId("acessos-atribuicao").getByRole("button").click();
  await expect(caioRow.getByTestId("acessos-atribuicao")).toHaveCount(0);
  expect(await auditStatus(page, CAIO, ATENDIMENTO)).toBe(403);
  await page.getByTestId("acessos-funcao").filter({ hasText: functionName }).getByRole("button").click();
  // O papel só sai depois que nenhuma função o usa (o servidor recusa papel em uso): espera a função sumir antes.
  await expect(page.getByTestId("acessos-funcao").filter({ hasText: functionName })).toHaveCount(0);
  await page.getByTestId("acessos-papel").filter({ hasText: roleName }).getByRole("button").click();
  await expect(page.getByTestId("acessos-papel").filter({ hasText: roleName })).toHaveCount(0);
});

test("Admin só num workspace não abre a gestão; gerir acessos sem ver membros mostra papéis e funções", async ({
  page,
}) => {
  const stamp = Date.now();
  const local = `Admin local ${stamp}`;
  const roleName = `Só gerir acessos ${stamp}`;
  const manager = `Gestor ${stamp}`;

  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  const createFunction = async (name: string, label: string) => {
    await page.getByTestId("funcao-nome").fill(name);
    await page.getByLabel(label, { exact: true }).check();
    await page.getByTestId("funcao-criar").click();
    await expect(page.getByTestId("acessos-funcao").filter({ hasText: name })).toHaveCount(1);
  };
  const assign = async (name: string, where: string) => {
    await page.getByTestId("atribuir-pessoa").selectOption({ label: "Caio Colaborador" });
    await page.getByTestId("atribuir-funcao").selectOption({ label: name });
    await page.getByTestId("atribuir-escopo").selectOption({ label: where });
    await page.getByTestId("atribuir-botao").click();
    await expect(page.getByTestId("acessos-atribuicao").filter({ hasText: name })).toHaveCount(1);
  };
  await createFunction(local, "Admin");
  await assign(local, "Só em Atendimento");

  // Admin no Atendimento: a gestão é da organização inteira, então nem o link nem a tela aparecem (e a API recusaria).
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await expect(page.getByTestId("tab-audit")).toBeVisible();
  await expect(page.getByTestId("nav-acessos")).toHaveCount(0);
  await page.goto("/acessos");
  await expect(page.getByTestId("acessos").getByRole("status")).toHaveText("Você não tem permissão para isso.");

  // Papel com access.manage e sem members.read na organização inteira: gere papéis e funções, sem a lista de pessoas.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  await page.getByTestId("papel-nome").fill(roleName);
  await page.getByLabel("Gerir funções e acessos").check();
  await page.getByTestId("papel-criar").click();
  await expect(page.getByTestId("acessos-papel").filter({ hasText: roleName })).toHaveCount(1);
  await createFunction(manager, roleName);
  await assign(manager, "Toda a organização");

  await enterAs(page, "Caio Colaborador", "Atendimento");
  await page.getByTestId("nav-acessos").click();
  await expect(page.getByTestId("acessos-funcao").filter({ hasText: manager })).toHaveCount(1);
  await expect(page.getByTestId("papel-nome")).toBeVisible();
  await expect(page.getByTestId("acessos-pessoa")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  // Limpeza pela dona: apagar a função leva as atribuições junto; depois o papel.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  for (const name of [local, manager]) {
    await page.getByTestId("acessos-funcao").filter({ hasText: name }).getByRole("button").click();
    await expect(page.getByTestId("acessos-funcao").filter({ hasText: name })).toHaveCount(0);
  }
  await page.getByTestId("acessos-papel").filter({ hasText: roleName }).getByRole("button").click();
  await expect(page.getByTestId("acessos-atribuicao")).toHaveCount(0);
});

import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 133 ponta a ponta: a dona monta departamento e time pela tela e coloca pessoas; a régua de visibilidade muda o que cada um vê na
 * requisição seguinte. Precisa do banco migrado e semeado.
 */
test.beforeEach(async ({ request }) => {
  const response = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function enterAs(page: Page, name: string, workspace: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: name });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await expect(page.getByTestId("workspace-name")).toBeVisible();
}

const titles = (page: Page) => page.getByTestId("note").locator("span.font-medium");

test("Duda só vê a anotação do Caio enquanto os dois estão no mesmo time", async ({ page }) => {
  const stamp = Date.now();
  const noteTitle = `Do Caio ${stamp}`;
  const deptName = `Atendimento ${stamp}`;
  const teamName = `Turno ${stamp}`;

  // Caio escreve; Duda (mesmo workspace, sem time em comum) não vê.
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await page.getByTestId("note-title").fill(noteTitle);
  await page.getByTestId("note-create").click();
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(1);
  await enterAs(page, "Duda Atendente", "Atendimento");
  await expect(page.getByTestId("tab-notes")).toBeVisible();
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(0);
  await expect(page.getByTestId("nav-acessos")).toHaveCount(0);

  // A dona monta departamento e time e coloca os dois.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(1); // dona vê tudo
  await page.getByTestId("nav-acessos").click();
  await page.getByTestId("dept-nome").fill(deptName);
  await page.getByTestId("dept-criar").click();
  await expect(page.getByTestId("diretorio-dept").filter({ hasText: deptName })).toHaveCount(1);
  await page.getByTestId("time-nome").fill(teamName);
  await page.getByTestId("time-dept").selectOption({ label: deptName });
  await page.getByTestId("time-criar").click();
  const teamBox = page.getByTestId("diretorio-time").filter({ hasText: teamName });
  await expect(teamBox).toHaveCount(1);
  for (const [person, role] of [
    ["Caio Colaborador", "Membro"],
    ["Duda Atendente", "Líder do time"],
  ] as const) {
    await page.getByTestId("colocar-pessoa").selectOption({ label: person });
    await page.getByTestId("colocar-time").selectOption({ label: `${deptName} › ${teamName}` });
    await page.getByTestId("colocar-papel").selectOption({ label: role });
    await page.getByTestId("colocar-botao").click();
    await expect(teamBox.getByTestId("diretorio-participacao").filter({ hasText: person })).toContainText(role);
  }

  // No mesmo time, Duda vê.
  await enterAs(page, "Duda Atendente", "Atendimento");
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(1);

  // Fora do time, some na requisição seguinte.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  await teamBox.getByTestId("diretorio-participacao").filter({ hasText: "Duda Atendente" }).getByRole("button").click();
  await expect(teamBox.getByTestId("diretorio-participacao")).toHaveCount(1);
  await enterAs(page, "Duda Atendente", "Atendimento");
  await expect(page.getByTestId("tab-notes")).toBeVisible();
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(0);

  // Limpeza: time e departamento pela dona; a anotação pelo Caio.
  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-acessos").click();
  await teamBox.getByRole("button", { name: "Remover" }).last().click();
  await expect(teamBox).toHaveCount(0);
  await page.getByTestId("diretorio-dept").filter({ hasText: deptName }).getByRole("button").click();
  await expect(page.getByTestId("diretorio-dept").filter({ hasText: deptName })).toHaveCount(0);
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await page.getByTestId("note").filter({ hasText: noteTitle }).getByRole("button").click();
  await expect(titles(page).filter({ hasText: noteTitle })).toHaveCount(0);
});

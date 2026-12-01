import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 008 ponta a ponta: staff vê as organizações no backoffice (app separado), impersona com motivo em modo leitura, o cliente vê
 * o aviso e o super admin vê o registro na auditoria do staff. Precisa do banco migrado e semeado.
 */
const ADMIN = "http://localhost:5321";

test.beforeEach(async ({ request }) => {
  const response = await request.post("http://localhost:4311/rpc/dev/identities", { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
});

async function enterAdmin(page: Page, name: string) {
  await page.goto(ADMIN);
  await page.getByTestId("admin-dev-user").selectOption({ label: name });
}

test("staff vê as organizações e impersona com motivo; o cliente vê o aviso e a auditoria do staff registra", async ({
  page,
}) => {
  const reason = `Chamado ${Date.now()}: cliente não vê os workspaces`;

  // Dona de organização não é staff.
  await enterAdmin(page, "Ana Alfa");
  await expect(page.getByTestId("admin-recusado")).toHaveText("Esta área é só para o time da WWA.");

  // Suporte: lista de todas as organizações e impersonação somente leitura.
  await enterAdmin(page, "Sofia Suporte");
  await expect(page.getByTestId("admin-papel")).toHaveText("Você entrou como suporte.");
  // Todas as organizações, não só as do suporte: as três semeadas (o onboarding da spec 105 pode ter criado outras).
  for (const name of ["Alfa Logística", "Alfa Varejo", "Beta Serviços"])
    await expect(page.getByTestId("admin-org").filter({ hasText: name })).toHaveCount(1);
  await page.getByTestId("admin-busca").fill("Beta");
  await expect(page.getByTestId("admin-org")).toHaveCount(1);
  await page.getByTestId("admin-org").getByRole("button", { name: "Ver como cliente" }).click();
  await page.getByTestId("admin-motivo").fill(reason);
  await page.getByTestId("admin-abrir").click();
  await expect(page.getByTestId("admin-somente-leitura")).toContainText(reason);
  await expect(page.getByTestId("admin-pessoa")).toHaveText(["Bruno Beta · bruno@beta.example"]);

  // O cliente vê o aviso no app.
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Bruno Beta" });
  await expect(page.getByTestId("aviso-suporte")).toContainText("Suporte WWA com acesso de leitura a Beta Serviços");
  await expect(page.getByTestId("aviso-suporte")).toContainText(reason);

  // Super admin vê o registro na auditoria do staff.
  await enterAdmin(page, "Sérgio Super Admin");
  await expect(page.getByTestId("admin-auditoria-item").filter({ hasText: reason })).toContainText(
    "Sofia Suporte · support.impersonation_started",
  );
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 147 ponta a ponta (E6-007): Ajustes por hierarquia (membro e admin veem seções diferentes), padrões dos agentes que um agente
 * novo segue e a tela de memória com o que o agente guardou. Usa o workspace E-commerce para não mexer nos padrões dos outros testes.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "200", WWA_WORKER_CONCURRENCY: "2" },
    stdio: "ignore",
  });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

async function enterAs(page: Page, user: string, workspace: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: user });
  await page.getByTestId("workspace").selectOption({ label: workspace });
  await page.getByTestId("env-test").click();
}

const SECTIONS = ["pessoal", "workspace", "organizacao", "cobranca", "desenvolvedores"];

test("membro e admin veem seções diferentes nos Ajustes", async ({ page }) => {
  await enterAs(page, "Caio Colaborador", "Atendimento");
  await page.getByTestId("nav-ajustes").click();
  await expect(page.getByTestId("ajustes-secao-workspace")).toBeVisible();
  const visible = async () => {
    const seen: string[] = [];
    for (const s of SECTIONS) if ((await page.getByTestId(`ajustes-secao-${s}`).count()) > 0) seen.push(s);
    return seen;
  };
  expect(await visible()).toEqual(["pessoal", "workspace"]);
  // O membro lê os padrões, mas não muda.
  await page.getByTestId("ajustes-item-padroes").click();
  await expect(page.getByTestId("padroes-so-leitura")).toBeVisible();
  await expect(page.getByTestId("padrao-area")).toBeDisabled();

  await enterAs(page, "Ana Alfa", "Alfa Varejo · Atendimento");
  await page.getByTestId("nav-ajustes").click();
  await expect(page.getByTestId("ajustes-secao-organizacao")).toBeVisible();
  expect(await visible()).toEqual(SECTIONS);
  await expect(page.getByTestId("ajustes-secao-organizacao")).toContainText("Membros, funções e times");
});

test("o agente novo segue os padrões; orçamento próprio difere; a memória mostra o que ele guardou", async ({
  page,
}) => {
  const stamp = Date.now();
  const name = `Seguidor ${stamp}`;
  await enterAs(page, "Ana Alfa", "Alfa Varejo · E-commerce");

  // Mudar os padrões: Finanças e US$ 0,50 por tarefa.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-padroes").click();
  await page.getByTestId("padrao-area").selectOption("financas");
  await page.getByTestId("padrao-orcamento").fill("0.5");
  await page.getByTestId("padrao-salvar").click();
  await expect(page.getByTestId("padroes-form")).toContainText("Atualizado em");

  // Um agente novo, sem escolher área, segue o padrão; a tarefa sem teto usa o orçamento padrão.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("time-agente").filter({ hasText: name })).toContainText("Finanças");
  await page.getByTestId("agente-escolha").selectOption({ label: name });
  await page.getByTestId("agente-tarefa").fill(`Lembre que o cliente ${stamp} paga por Pix`);
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: name }).first();
  await expect(run.getByTestId("execucao-gasto")).toContainText("0,50");
  await expect(run.getByTestId("execucao-saida")).toHaveText(`Guardei na memória: o cliente ${stamp} paga por Pix`, {
    timeout: 20_000,
  });

  // Nos padrões, o agente aparece "No padrão"; com orçamento próprio, mostra o que difere.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-padroes").click();
  const row = page.getByTestId("padrao-agente").filter({ hasText: name });
  await expect(row.getByTestId("padrao-agente-estado")).toHaveText("No padrão");
  await row.getByTestId("padrao-proprio").fill("0.2");
  await row.getByTestId("padrao-proprio-salvar").click();
  await expect(row.getByTestId("padrao-agente-estado")).toContainText("Orçamento próprio");
  await row.getByTestId("padrao-voltar").click();
  await expect(row.getByTestId("padrao-agente-estado")).toHaveText("No padrão");

  // Memória: o que o agente guardou, corrigir, buscar e esquecer.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-memoria").click();
  await page.getByTestId("memoria-busca").fill(`cliente ${stamp}`);
  const item = page.getByTestId("memoria-item").filter({ hasText: String(stamp) });
  await expect(item).toHaveCount(1);
  await expect(item.getByTestId("memoria-origem")).toHaveText("Guardada pelo agente");
  await expect(item).toContainText(name);
  await item.getByTestId("memoria-corrigir").click();
  await item.getByTestId("memoria-corrigir-texto").fill(`o cliente ${stamp} paga por boleto`);
  await item.getByTestId("memoria-corrigir-salvar").click();
  await expect(item.getByTestId("memoria-texto")).toHaveText(`o cliente ${stamp} paga por boleto`);
  await page.getByTestId("memoria-esquecer-termo").fill(`cliente ${stamp}`);
  await page.getByTestId("memoria-esquecer").click();
  await expect(page.getByTestId("memoria-esquecidas")).toHaveText("1 memória(s) esquecida(s).");
  await expect(item).toHaveCount(0);

  // Volta os padrões do E-commerce.
  await page.getByTestId("nav-ajustes").click();
  await page.getByTestId("ajustes-item-padroes").click();
  await page.getByTestId("padrao-area").selectOption("atendimento");
  await page.getByTestId("padrao-orcamento").fill("");
  await page.getByTestId("padrao-salvar").click();
  await expect(page.getByTestId("padrao-area")).toHaveValue("atendimento");
});

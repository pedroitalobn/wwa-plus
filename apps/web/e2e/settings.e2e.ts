import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav, startConversation } from "./nav.ts";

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
  await nav(page, "nav-ajustes");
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
  await nav(page, "nav-ajustes");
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
  await nav(page, "nav-ajustes");
  await page.getByTestId("ajustes-item-padroes").click();
  await page.getByTestId("padrao-area").selectOption("financas");
  await page.getByTestId("padrao-orcamento").fill("0.5");
  await page.getByTestId("padrao-salvar").click();
  await expect(page.getByTestId("padroes-form")).toContainText("Atualizado em");

  // Um agente novo, sem escolher área, segue o padrão; a tarefa sem teto usa o orçamento padrão.
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, name);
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
  await nav(page, "nav-ajustes");
  await page.getByTestId("ajustes-item-padroes").click();
  const row = page.getByTestId("padrao-agente").filter({ hasText: name });
  await expect(row.getByTestId("padrao-agente-estado")).toHaveText("No padrão");
  await row.getByTestId("padrao-proprio").fill("0.2");
  await row.getByTestId("padrao-proprio-salvar").click();
  await expect(row.getByTestId("padrao-agente-estado")).toContainText("Orçamento próprio");
  await row.getByTestId("padrao-voltar").click();
  await expect(row.getByTestId("padrao-agente-estado")).toHaveText("No padrão");

  // Memória: o que o agente guardou, corrigir, buscar e esquecer.
  await nav(page, "nav-ajustes");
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
  await nav(page, "nav-ajustes");
  await page.getByTestId("ajustes-item-padroes").click();
  await page.getByTestId("padrao-area").selectOption("atendimento");
  await page.getByTestId("padrao-orcamento").fill("");
  await page.getByTestId("padrao-salvar").click();
  await expect(page.getByTestId("padrao-area")).toHaveValue("atendimento");
});

test("dito numa conversa, sabido na outra; a pessoa marca o que não pode faltar (spec 170)", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Memorioso ${stamp}`;
  const fact = `a Loja ${stamp} paga por boleto`;
  await enterAs(page, "Ana Alfa", "Alfa Varejo · E-commerce");
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent);

  await startConversation(page, agent, `Primeira ${stamp}`, `Lembre que ${fact}`);
  const chat = page.getByTestId("conversa");
  await expect(chat).toContainText(`Guardei na memória: ${fact}`, { timeout: 20_000 });
  await chat.getByTestId("turno-passos").first().click();
  await expect(chat.getByTestId("turno-diario")).toContainText("Guardou uma anotação");

  // Outra conversa, sem passar por nenhum ajuste.
  await startConversation(page, agent, `Segunda ${stamp}`, "Do que você se lembra?");
  await expect(chat).toContainText(`Lembro disto: ${fact}.`, { timeout: 20_000 });
  await chat.getByTestId("turno-passos").first().click();
  const remembered = chat.getByTestId("passo-lembrou");
  await expect(remembered).toHaveText("Lembrou de 1 anotação");
  await remembered.click();
  await expect(chat.getByTestId("turno-diario").locator("details li")).toHaveText(fact);

  // Marcar "sempre lembrar" fica gravado; esquecida, ela não volta nem no diário.
  await nav(page, "nav-ajustes");
  await page.getByTestId("ajustes-item-memoria").click();
  await page.getByTestId("memoria-busca").fill(`Loja ${stamp}`);
  const item = page.getByTestId("memoria-item");
  await expect(item).toHaveCount(1);
  await item.getByTestId("memoria-sempre").click();
  await expect(item.getByTestId("memoria-sempre")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.getByTestId("memoria-busca").fill(`Loja ${stamp}`);
  await expect(item.getByTestId("memoria-sempre")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("memoria-esquecer-termo").fill(`Loja ${stamp}`);
  await page.getByTestId("memoria-esquecer").click();
  await expect(item).toHaveCount(0);
  await startConversation(page, agent, `Terceira ${stamp}`, "Do que você se lembra?");
  await expect(chat).toContainText("Ainda não guardei nada.", { timeout: 20_000 });
});

test("o agente lê o arquivo que salvou em outra conversa (spec 170)", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Leitor ${stamp}`;
  await enterAs(page, "Ana Alfa", "Alfa Varejo · E-commerce");
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, agent);
  const chat = page.getByTestId("conversa");
  await startConversation(page, agent, `Salvar ${stamp}`, `Salve o arquivo resumo-${stamp}.md com: Total de ${stamp}`);
  await expect(chat).toContainText(`Arquivo resumo-${stamp}.md salvo na biblioteca.`, { timeout: 20_000 });
  await startConversation(page, agent, `Ler ${stamp}`, `Leia o arquivo resumo-${stamp}.md`);
  await expect(chat).toContainText(`Total de ${stamp}`, { timeout: 20_000 });
  await chat.getByTestId("turno-passos").first().click();
  await expect(chat.getByTestId("turno-diario")).toContainText("Consultou a biblioteca");
});

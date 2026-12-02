import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Specs 148 e 149 ponta a ponta (E5-004): colar o link de uma skill e ver o cartão com licença e custo de contexto; ativar num agente em
 * menos de 30 segundos e experimentar; pedir ao Batedor e ver candidatos não verificados. O registro de skills de teste roda na porta
 * 4333 (playwright.config.ts). Com o trabalhador real. Precisa do banco migrado e semeado.
 */
const API = "http://localhost:4311";
const REGISTRY = "http://127.0.0.1:4333";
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

test("colar o link, ver o cartão, ativar em menos de 30 s, experimentar e pedir ao Batedor", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Hábil ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: agent })).toHaveCount(1);

  // Do link até a skill ativa no agente: menos de 30 segundos.
  await page.getByTestId("nav-skills").click();
  const started = Date.now();
  await page.getByTestId("skill-link").fill(`${REGISTRY}/skills/boleto-asaas/SKILL.md`);
  await page.getByTestId("skill-importar").click();
  const card = page.getByTestId("skill-cartao").filter({ hasText: "Emitir boleto" }).first();
  await expect(card.getByTestId("skill-licenca")).toHaveText("Apache-2.0 · compatível");
  await expect(card.getByTestId("skill-custo")).toContainText("tokens");
  await expect(card.getByTestId("skill-ferramentas")).toContainText("send_email · Sem desfazer");
  await expect(card.getByTestId("skill-ferramentas")).toContainText("check · Desfaz com um clique");
  await expect(card.getByTestId("skill-origem")).toContainText("por Time de Cobrança");
  await expect(card.getByTestId("skill-selo")).toHaveText("Comunidade");
  await expect(card.getByTestId("skill-nao-verificada")).toBeVisible();
  await expect(card.getByTestId("skill-seguranca")).toHaveText("Nada encontrado na varredura");
  await card.getByTestId("skill-agente").selectOption({ label: agent });
  await card.getByTestId("skill-ativar").click();
  await expect(card.getByTestId("skill-agentes")).toContainText(agent);
  expect(Date.now() - started).toBeLessThan(30_000);

  // Experimentar numa conversa: o agente tem a skill nas instruções.
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill("Quais skills você tem?");
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(run.getByTestId("execucao-saida")).toHaveText("Tenho estas skills: Emitir boleto.", { timeout: 20_000 });

  // Batedor: candidatos convertidos e não verificados; o que tem injeção vem bloqueado.
  await page.getByTestId("nav-skills").click();
  await page.getByTestId("batedor-pedido").fill("emitir NF-e de serviço em Curitiba");
  await page.getByTestId("batedor-buscar").click();
  await expect(page.getByTestId("batedor-resultado")).toBeVisible({ timeout: 20_000 });
  const candidate = page.getByTestId("skill-cartao").filter({ hasText: "Emitir NF-e de serviço" }).first();
  await expect(candidate.getByTestId("skill-selo")).toHaveText("Descoberto pelo Batedor");
  await expect(candidate.getByTestId("skill-nao-verificada")).toBeVisible();
  await expect(candidate.getByTestId("skill-ativar")).toHaveText("Adicionar ao agente");
  const injected = page.getByTestId("skill-cartao").filter({ hasText: "NF-e turbo" }).first();
  await expect(injected.getByTestId("skill-bloqueada")).toBeVisible();
  await expect(injected.getByTestId("skill-seguranca")).toContainText("Tenta mudar as instruções do agente");
  await expect(injected.getByTestId("skill-ativar")).toHaveCount(0);
  const noLicense = page.getByTestId("skill-cartao").filter({ hasText: "NF-e rápida" }).first();
  await expect(noLicense.getByTestId("skill-licenca")).toHaveText("Sem licença · não pode ser usada");

  // Uma busca só: empresa e mercado separados.
  await page.getByTestId("busca-unica").fill("emitir boleto cliente");
  await page.getByTestId("busca-enviar").click();
  await expect(page.getByTestId("busca-company")).toContainText("Emitir boleto");
  await page.getByTestId("busca-unica").fill("NF-e de serviço");
  await page.getByTestId("busca-enviar").click();
  await expect(page.getByTestId("busca-market")).toContainText("Emitir NF-e de serviço");
});

import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * Spec 119 ponta a ponta (E5-008): na tela de controle, o agente aparece com a forma e a cor da área e a expressão do estado real. Quando
 * ele começa a trabalhar fica "Trabalhando"; quando pede aprovação passa para "Aguardando você" (Atento); aprovado, termina e entrega.
 * Com o trabalhador real. Precisa do banco migrado e semeado.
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

test("a expressão muda de Trabalhando para Aguardando você quando o agente pede aprovação", async ({ page }) => {
  const stamp = Date.now();
  const name = `Caixa ${stamp}`;
  const to = `avatar-${stamp}@exemplo.com`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();

  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-area").selectOption("financas");
  await page.getByTestId("agente-criar").click();
  const member = page.getByTestId("time-agente").filter({ hasText: name });
  await expect(member).toHaveCount(1);
  const avatar = member.getByTestId("agente-avatar");
  const state = member.getByTestId("time-agente-estado");
  // Sem tarefas: Em pausa, com a forma da área escolhida.
  await expect(state).toHaveText("Em pausa");
  await expect(avatar).toHaveAttribute("data-area", "financas");
  await expect(avatar).toHaveAttribute("data-expression", "em_pausa");
  await expect(avatar).toHaveAttribute("aria-label", `${name}, Em pausa`);
  await expect(member).toContainText("Finanças");

  await page.getByTestId("agente-escolha").selectOption({ label: name });
  await page.getByTestId("agente-tarefa").fill("Faça 6 passos de 2 segundos");
  await page.getByTestId("agente-executar").click();
  await expect(state).toHaveText("Trabalhando", { timeout: 20_000 });
  await expect(avatar).toHaveAttribute("data-expression", "trabalhando");

  await page.getByTestId("agente-tarefa").fill(`Envie o e-mail de fechamento para ${to}`);
  await page.getByTestId("agente-executar").click();
  await expect(state).toHaveText("Aguardando você", { timeout: 20_000 });
  await expect(avatar).toHaveAttribute("data-expression", "atento");
  await expect(avatar).toHaveAttribute("aria-label", `${name}, Aguardando você`);
  const drawn = await avatar.evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext("2d")?.getImageData(0, 0, c.width, c.height).data ?? new Uint8ClampedArray();
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) lit += 1;
    return lit / (c.width * c.height);
  });
  expect(drawn).toBeGreaterThan(0.15);

  // Aprovado e sem critério de conclusão: termina como "Precisa conferir" (Focado).
  await page.getByTestId("aprovacao").filter({ hasText: to }).getByTestId("aprovar").click();
  await expect(state).toHaveText("Precisa conferir", { timeout: 40_000 });
  await expect(avatar).toHaveAttribute("data-expression", "focado");

  // Com critério cumprido: entrega com evidência (Feliz).
  await page.getByTestId("agente-tarefa").fill("Confira o caixa conciliado em 1 tentativa");
  await page.getByTestId("criterio-ferramenta").selectOption("check");
  await page.getByTestId("criterio-texto").fill("OK");
  await page.getByTestId("agente-executar").click();
  await expect(state).toHaveText("Entregou", { timeout: 20_000 });
  await expect(avatar).toHaveAttribute("data-expression", "feliz");
});

test("com movimento reduzido o avatar desenha um quadro só", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  const name = `Parado ${Date.now()}`;
  await page.getByTestId("agente-nome").fill(name);
  await page.getByTestId("agente-criar").click();
  const avatar = page.getByTestId("time-agente").filter({ hasText: name }).getByTestId("agente-avatar");
  await expect(avatar).toHaveCount(1);
  const frame = () => avatar.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const first = await frame();
  await page.waitForTimeout(700);
  expect(await frame()).toBe(first);
  await context.close();
});

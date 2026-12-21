import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav } from "./nav.ts";

/**
 * Spec 117 ponta a ponta (E3-006): um agente sinaliza um prazo errado, o Curador corrige com a frase do documento, a página mostra o antes e a
 * pessoa volta atrás; e um sinal sem fonte só muda a página quando a pessoa aceita. Com o trabalhador real e o modelo de demonstração.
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

async function sendText(page: Page, name: string, text: string) {
  await page
    .getByTestId("cerebro-arquivo")
    .setInputFiles({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
  await expect(page.getByTestId("cerebro-fonte").filter({ hasText: name })).toHaveAttribute("data-state", "lida", {
    timeout: 30_000,
  });
}

test("do sinal do agente à página corrigida, e a pessoa volta atrás", async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const loja = `Loja Rosa ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await nav(page, "nav-cerebro");
  await sendText(
    page,
    `contrato-${stamp}.md`,
    `## Cliente: ${loja}\n- Prazo de entrega: 5 dias úteis\n- Paga por boleto\n`,
  );
  await sendText(page, `aditivo-${stamp}.md`, `Aditivo ${stamp}\n- Prazo de entrega: 10 dias úteis\n`);

  // O agente sinaliza na conversa; a página não muda.
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, `Fiscal ${stamp}`, "atendimento");
  await page.getByTestId("nav-inicio").click();
  await page.getByTestId("conversa-agente").selectOption({ label: `Fiscal ${stamp}` });
  await page
    .getByTestId("inicio-mensagem")
    .fill(`Sinalize a página ${loja}: o prazo mudou. Deveria ser: Prazo de entrega: 10 dias úteis`);
  await page.getByTestId("inicio-enviar").click();
  await expect(page.getByTestId("turno-resposta")).toBeVisible({ timeout: 20_000 });
  await nav(page, "nav-cerebro");
  const signals = page.getByTestId("sinais");
  const row = signals.getByTestId("sinal").filter({ hasText: loja });
  await expect(row).toHaveAttribute("data-status", "open");
  await expect(row).toContainText(`Fiscal ${stamp}`);

  // O Curador corrige sozinho, porque o aditivo diz isso com todas as letras.
  await page.getByTestId("sinais-curar").click();
  await expect(row).toHaveAttribute("data-status", "applied", { timeout: 30_000 });
  await page.getByTestId("sinais-resolvidos").click();
  await expect(row.getByTestId("sinal-mudanca")).toContainText("Prazo de entrega: 5 dias úteis");
  await expect(row.getByTestId("sinal-mudanca")).toContainText(`aditivo-${stamp}.md`);
  await row.getByRole("link", { name: loja }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(loja);
  const facts = page.getByTestId("cerebro-fato");
  const prazo = facts.filter({ hasText: "Prazo de entrega" });
  await expect(prazo).toHaveCount(1);
  await expect(prazo).toContainText("Prazo de entrega: 10 dias úteis");
  await expect(prazo.getByTestId("cerebro-recibo")).toContainText(`aditivo-${stamp}.md`);
  await expect(prazo.getByTestId("cerebro-corrigido")).toContainText("Antes: Prazo de entrega: 5 dias úteis");

  // Voltar atrás devolve o texto e o recibo de antes.
  await prazo.getByTestId("cerebro-desfazer").click();
  await expect(prazo).toContainText("Prazo de entrega: 5 dias úteis");
  await expect(prazo.getByTestId("cerebro-recibo")).toContainText(`contrato-${stamp}.md`);
  await expect(prazo.getByTestId("cerebro-corrigido")).toHaveCount(0);

  // Sem fonte, a mudança espera a pessoa. O fato já certo de "boleto" vira pix só quando ela aceita.
  const paga = facts.filter({ hasText: "Paga por" });
  await paga.getByTestId("cerebro-errado").click();
  await page.getByTestId("sinal-detalhe").fill("Agora é por pix.");
  await page.getByTestId("sinal-sugestao").fill("Paga por pix");
  await page.getByTestId("sinal-enviar").click();
  const waiting = page.getByTestId("cerebro-sinais").getByTestId("sinal");
  await expect(waiting).toHaveAttribute("data-status", "open");
  await page.getByTestId("cerebro-voltar").click();
  await page.getByTestId("sinais-curar").click();
  await expect(row.filter({ hasText: "pix" })).toHaveAttribute("data-status", "proposed", { timeout: 30_000 });
  await row.filter({ hasText: "pix" }).getByRole("link", { name: loja }).click();
  await expect(waiting.getByTestId("sinal-espera")).toHaveText("Nenhuma fonte prova. Você confirma?");
  await expect(facts.filter({ hasText: "Paga por boleto" })).toHaveCount(1);
  await waiting.getByTestId("sinal-aceitar").click();
  await expect(facts.filter({ hasText: "Paga por pix" }).getByTestId("cerebro-corrigido")).toContainText(
    "Antes: Paga por boleto",
  );
  await expect(facts).toHaveCount(2);
});

test("a passada noturna liga, aparece na agenda sem 'rodar agora' e desliga", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await nav(page, "nav-cerebro");
  await sendText(page, `noite-${Date.now()}.md`, `## Cliente: Noite ${Date.now()}\n- Paga por boleto\n`);
  await page.getByTestId("sinais-noite").click();
  await expect(page.getByTestId("sinais-noite")).toBeChecked();
  await expect(page.getByTestId("sinais")).toContainText("Resolve toda noite. Próxima:");
  await page.goto("/agenda");
  const routine = page.getByTestId("agenda-rotina").filter({ hasText: "03:00" });
  await expect(routine).toHaveCount(1);
  await expect(routine.getByTestId("agenda-rodar")).toHaveCount(0);
  await nav(page, "nav-cerebro");
  await page.getByTestId("sinais-noite").click();
  await expect(page.getByTestId("sinais-noite")).not.toBeChecked();
});

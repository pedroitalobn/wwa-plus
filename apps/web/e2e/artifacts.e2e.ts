import { type ChildProcess, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Spec 121 ponta a ponta (E5-005): pedir um relatório ao agente, comentar um trecho (selecionando o texto) e ver a nova versão, exportar
 * em PDF e PPTX. Com o trabalhador real. Precisa do banco migrado e semeado.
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

async function download(page: Page, testId: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path()) ?? "") };
}

test("pedir um relatório, comentar um trecho, ver a nova versão e exportar em PDF e PPTX", async ({ page }) => {
  const stamp = Date.now();
  const agent = `Relator ${stamp}`;
  const title = `Relatório: entregas ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("agente-nome").fill(agent);
  await page.getByTestId("agente-criar").click();
  await page.getByTestId("agente-escolha").selectOption({ label: agent });
  await page.getByTestId("agente-tarefa").fill(`Faça um relatório sobre entregas ${stamp}`);
  await page.getByTestId("agente-executar").click();
  const run = page.getByTestId("execucao").filter({ hasText: agent }).first();
  await expect(run.getByTestId("execucao-saida")).toHaveText(`Artefato criado: ${title}.`, { timeout: 20_000 });

  // Abrir o artefato e selecionar um trecho do texto: o campo do comentário é preenchido.
  await page.getByTestId("nav-artefatos").click();
  await page.getByTestId("artefato-item").filter({ hasText: title }).click();
  const opened = page.getByTestId("artefato-aberto");
  await expect(opened.getByTestId("artefato-conteudo")).toContainText("42 pedidos, 3 atrasos");
  await opened.getByTestId("artefato-conteudo").evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = node.textContent?.indexOf("3 atrasos") ?? -1;
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + "3 atrasos".length);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      node.parentElement?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      return;
    }
  });
  await expect(page.getByTestId("comentario-trecho")).toHaveValue("3 atrasos");
  await page.getByTestId("comentario-texto").fill('troque por "2 atrasos"');
  await page.getByTestId("comentario-enviar").click();

  // O agente grava a versão 2 com o trecho ajustado; o que mudou fica marcado.
  const note = page.getByTestId("comentario").filter({ hasText: "3 atrasos" });
  await expect(note.getByTestId("comentario-estado")).toHaveText("Aplicado na versão 2", { timeout: 20_000 });
  await expect(opened.getByTestId("artefato-versao")).toHaveText(["v1", "v2"]);
  await expect(opened.getByTestId("artefato-conteudo")).toContainText("42 pedidos, 2 atrasos");
  await expect(opened.getByTestId("artefato-mudou")).toContainText("2 atrasos");
  await expect(opened.getByTestId("artefato-autoria")).toContainText('Ajuste pedido: troque por "2 atrasos"');
  await opened.getByTestId("artefato-versao").filter({ hasText: "v1" }).click();
  await expect(opened.getByTestId("artefato-conteudo")).toContainText("42 pedidos, 3 atrasos");
  await opened.getByTestId("artefato-versao").filter({ hasText: "v2" }).click();

  // Exportar em PDF e PPTX.
  const pdf = await download(page, "exportar-pdf");
  expect(pdf.name).toBe(`relatorio-entregas-${stamp}-v2.pdf`);
  expect(pdf.bytes.subarray(0, 4).toString()).toBe("%PDF");
  const pptx = await download(page, "exportar-pptx");
  expect(pptx.name).toBe(`relatorio-entregas-${stamp}-v2.pptx`);
  expect(pptx.bytes.subarray(0, 2).toString()).toBe("PK");
  expect(pptx.bytes.length).toBeGreaterThan(10_000);
});

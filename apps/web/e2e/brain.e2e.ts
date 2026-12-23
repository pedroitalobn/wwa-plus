import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createAgent, nav } from "./nav.ts";

/**
 * Spec 097 ponta a ponta (E3-005): enviar documentos, ver as páginas com a frase de cada fato, perguntar e abrir a página citada, um agente
 * responder com o link, e retirar um documento. Com o trabalhador real e o modelo de demonstração. Precisa do banco semeado.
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

/** PDF mínimo, uma linha de texto por entrada. */
function pdf(lines: readonly string[]) {
  const text = lines.map((l) => `(${l}) Tj T*`).join("\n");
  const stream = `BT /F1 12 Tf 14 TL 40 700 Td\n${text}\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const start = Buffer.byteLength(out, "latin1");
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
const source = (page: Page, name: string) => page.getByTestId("cerebro-fonte").filter({ hasText: name });

test("do documento à resposta com a página citada, e a retirada leva os fatos que só ele provava", async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const loja = `Loja Azul ${stamp}`;
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await nav(page, "nav-cerebro");

  // Dois arquivos bons e um que não dá para ler: cada um com o próprio resultado.
  await page.getByTestId("cerebro-arquivo").setInputFiles([
    {
      name: `contrato-${stamp}.pdf`,
      mimeType: "application/pdf",
      buffer: pdf([`Cliente: ${loja}`, "Prazo de entrega: 5 dias úteis", "Paga por boleto"]),
    },
    {
      name: `cadastro-${stamp}.md`,
      mimeType: "text/markdown",
      buffer: Buffer.from(`## Cliente: ${loja}\n- Paga por boleto\n- é atendida por -> pessoa Bia ${stamp}\n`),
    },
    { name: "foto.png", mimeType: "image/png", buffer: Buffer.from("não é documento") },
  ]);
  await expect(page.getByTestId("cerebro-arquivo-erro")).toHaveText("foto.png: Este tipo de arquivo não é aceito.");
  for (const name of [`contrato-${stamp}.pdf`, `cadastro-${stamp}.md`])
    await expect(source(page, name)).toHaveAttribute("data-state", "lida", { timeout: 30_000 });

  // O mesmo arquivo de novo não entra.
  await page.getByTestId("cerebro-arquivo").setInputFiles({
    name: "outra-copia.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(`## Cliente: ${loja}\n- Paga por boleto\n- é atendida por -> pessoa Bia ${stamp}\n`),
  });
  await expect(page.getByTestId("cerebro-arquivo-erro")).toHaveText("outra-copia.md: Esta fonte já está no Cérebro.");

  // Perguntar e abrir a página citada.
  await page.getByTestId("cerebro-pergunta").fill(`Qual o prazo de entrega da ${loja}?`);
  await page.getByTestId("cerebro-perguntar").click();
  const answer = page.getByTestId("cerebro-resposta-pagina").filter({ hasText: loja });
  await expect(answer).toContainText("Prazo de entrega: 5 dias úteis");
  await expect(answer).toContainText(`contrato-${stamp}.pdf`);
  await answer.getByRole("link", { name: loja }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(loja);
  const paga = page.getByTestId("cerebro-fato").filter({ hasText: "Paga por boleto" });
  await expect(paga.getByTestId("cerebro-recibo")).toHaveCount(2);
  await expect(page.getByTestId("cerebro-ligacao")).toContainText(`é atendida por Bia ${stamp}`);

  // Um agente responde com o link da página, e o link abre.
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, `Atendente ${stamp}`, "atendimento");
  await page.getByTestId("nav-inicio").click();
  await page.getByTestId("conversa-agente").selectOption({ label: `Atendente ${stamp}` });
  await page.getByTestId("inicio-mensagem").fill(`Qual o prazo de entrega da ${loja}?`);
  await page.getByTestId("inicio-enviar").click();
  const reply = page.getByTestId("turno-resposta");
  await expect(reply).toContainText("Prazo de entrega: 5 dias úteis", { timeout: 20_000 });
  await reply.getByRole("link", { name: loja }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(loja);

  // Retirar o contrato: o prazo some, o boleto fica com um recibo.
  await page.getByTestId("cerebro-voltar").click();
  const contract = source(page, `contrato-${stamp}.pdf`);
  await contract.getByTestId("cerebro-retirar").click();
  await contract.getByTestId("cerebro-retirar-confirmar").click();
  await expect(contract).toHaveCount(0);
  await page.getByTestId("cerebro-filtro").fill(loja);
  await page.getByTestId("cerebro-pagina-item").getByRole("link", { name: loja }).click();
  await expect(paga.getByTestId("cerebro-recibo")).toHaveCount(1);
  await expect(page.getByTestId("cerebro-fato")).toHaveCount(1);
});

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, type Page, test } from "@playwright/test";
import { runConformance } from "@wwa/conformance";
import { createAgent, nav } from "./nav.ts";

/**
 * Spec 107 ponta a ponta (E2-005): com a API, o banco e o trabalhador de verdade, uma tarefa por curl com stream, a continuação com
 * `previous_response_id`, a suíte de conformidade, o SDK oficial da OpenAI e a aprovação de uma pessoa no meio. Precisa do banco semeado.
 */
const API = "http://localhost:4311";
const WORKER = fileURLToPath(new URL("../../worker/src/main.ts", import.meta.url));
const SDK_CHECK = fileURLToPath(
  new URL("../../../packages/adapters/src/providers/models/openai/tasks-check.ts", import.meta.url),
);
const run = promisify(execFile);
let worker: ChildProcess | undefined;

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API}/rpc/dev/identities`, { data: {} }).catch(() => null);
  const ready = response?.status() === 200;
  if (process.env.CI) expect(ready, "a API precisa responder dev.identities com o banco no CI").toBe(true);
  test.skip(!ready, "sem banco: rode pnpm db:migrate && pnpm db:seed para este teste");
  worker ??= spawn(process.execPath, [WORKER], {
    env: { ...process.env, WWA_WORKER_LEASE_SECONDS: "5", WWA_WORKER_POLL_MS: "50", WWA_WORKER_CONCURRENCY: "2" },
    stdio: "ignore",
  });
});

test.afterAll(() => {
  worker?.kill("SIGKILL");
});

/** Cria pela tela um agente e uma chave só com tarefas; devolve o segredo e o comando que a tela mostra. */
async function prepare(page: Page, name: string) {
  await page.goto("/");
  await page.getByTestId("dev-user").selectOption({ label: "Ana Alfa" });
  await page.getByTestId("workspace").selectOption({ label: "Alfa Varejo · Atendimento" });
  await page.getByTestId("env-test").click();
  await page.getByTestId("nav-agentes").click();
  await createAgent(page, name);
  await nav(page, "nav-api");
  await page.getByTestId("chave-nome").fill(name);
  await page.getByLabel("Ler anotações").uncheck();
  await page.getByLabel("Executar tarefas com agentes").check();
  await page.getByTestId("chave-criar").click();
  await expect(page.getByTestId("chave").filter({ hasText: name })).toHaveCount(1);
  const key = (await page.getByTestId("chave-segredo").textContent()) ?? "";
  await page.getByTestId("tarefas-api-agente").selectOption({ label: name });
  const command = (await page.getByTestId("tarefas-api-comando").textContent()) ?? "";
  const agentId = /"agent_id":"([0-9a-f-]{36})"/.exec(command)?.[1] ?? "";
  expect(agentId).not.toBe("");
  return { key, command, agentId };
}

test("o comando da tela manda a tarefa por curl com stream; a continuação leva o histórico; suíte e SDK passam", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { key, command, agentId } = await prepare(page, `Tarefas ${Date.now()}`);

  // Passo 1: o comando copiado da tela, rodado como uma pessoa rodaria.
  const { stdout } = await run("bash", ["-c", `${command} --silent`], { env: { ...process.env, WWA_API_KEY: key } });
  const types = [...stdout.matchAll(/^event: (.+)$/gm)].map((m) => m[1]);
  expect(types.slice(0, 2)).toEqual(["response.created", "response.in_progress"]);
  expect(types).toContain("response.output_text.delta");
  expect(types.at(-1)).toBe("response.completed");
  const id = /"id":"(resp_[0-9a-f-]{36})"/.exec(stdout)?.[1];

  // Passo 2: continuar pelo id da resposta.
  const next = await page.request.post(`${API}/v1/responses`, {
    headers: { authorization: `Bearer ${key}` },
    data: { input: "Resuma a conversa", previous_response_id: id },
  });
  expect(next.status()).toBe(200);
  const answer = await next.json();
  expect(answer).toMatchObject({ status: "completed", previous_response_id: id });
  expect(JSON.stringify(answer.output)).toContain("Retomei a conversa: 1 mensagens antes");

  // Passo 3: a suíte de conformidade contra o servidor de verdade.
  const results = await runConformance({
    baseUrl: `${API}/v1`,
    key,
    agentId,
    prompt: "Faça 1 passo de 0 segundos",
    longPrompt: "Faça 20 passos de 1 segundo",
  });
  expect(results.filter((r) => !r.ok)).toEqual([]);

  const sdk = await run(process.execPath, [SDK_CHECK], {
    env: {
      ...process.env,
      WWA_API_URL: `${API}/v1`,
      WWA_API_KEY: key,
      WWA_AGENT_ID: agentId,
      WWA_PROMPT: "Faça 1 passo de 0 segundos",
    },
  });
  expect(JSON.parse(sdk.stdout)).toMatchObject({
    streamed: true,
    first: "completed",
    next: { status: "completed", previous: true },
    read: true,
    cancelled: true,
    refused: { status: 400, code: "unsupported_parameter" },
  });
});

test("ação sem desfazer pedida pela API espera a pessoa; depois de aprovada a mesma resposta termina", async ({
  page,
}) => {
  const { key, agentId } = await prepare(page, `Aprovação ${Date.now()}`);
  const to = `api-${Date.now()}@exemplo.com`;
  const headers = { authorization: `Bearer ${key}` };
  const asked = await page.request.post(`${API}/v1/responses`, {
    headers,
    data: { input: `Envie o e-mail de cobrança para ${to}`, metadata: { agent_id: agentId } },
  });
  const waiting = await asked.json();
  expect(waiting).toMatchObject({ status: "incomplete", incomplete_details: { reason: "approval_required" } });

  await page.getByTestId("nav-agentes").click();
  await page.getByTestId("aprovacao").filter({ hasText: to }).getByTestId("aprovar").click();
  await expect
    .poll(
      async () => (await (await page.request.get(`${API}/v1/responses/${waiting.id}`, { headers })).json()).status,
      {
        timeout: 20_000,
      },
    )
    .toBe("completed");
});

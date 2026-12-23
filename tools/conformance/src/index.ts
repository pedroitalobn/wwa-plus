/**
 * Suíte de conformidade da API de tarefas (spec 107). Só usa `fetch`: roda contra o servidor em memória dos testes, contra a API de
 * verdade no e2e e contra qualquer endereço pela linha de comando. Confere o formato da Responses API e o que o doc 05 registra do UHP;
 * **não é** a suíte oficial do UHP (docs/99).
 */
export interface ConformanceOptions {
  /** Endereço até `/v1`, sem barra no fim. */
  readonly baseUrl: string;
  readonly key: string;
  readonly agentId: string;
  readonly fetch?: typeof globalThis.fetch;
  /** Pedido que o agente termina sozinho. */
  readonly prompt?: string;
  /** Pedido demorado, para cancelar no meio. */
  readonly longPrompt?: string;
}
export interface ConformanceResult {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string | null;
}

type Json = Record<string, unknown>;
interface Event extends Json {
  readonly type: string;
  readonly sequence_number: number;
}
const TERMINAL = ["response.completed", "response.failed", "response.incomplete"];

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
/** Compara sem depender da ordem das chaves. */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same((a as Json)[k], (b as Json)[k]));
};

export function parseEvents(text: string): Event[] {
  return text
    .split("\n\n")
    .map((block) => block.split("\n"))
    .filter((lines) => lines.some((l) => l.startsWith("data:")))
    .map((lines) => {
      const data = lines.filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart());
      const event = JSON.parse(data.join("\n")) as Event;
      const name = lines
        .find((l) => l.startsWith("event:"))
        ?.slice(6)
        .trim();
      check(name === event.type, `o campo event (${name}) difere do tipo ${event.type}`);
      return event;
    });
}

export async function runConformance(options: ConformanceOptions): Promise<ConformanceResult[]> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const prompt = options.prompt ?? "Responda só com a palavra pronto.";
  const longPrompt = options.longPrompt ?? "Escreva um texto longo, em muitas etapas, sobre a história da imprensa.";
  const metadata = { agent_id: options.agentId, suite: "conformance" };
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    doFetch(`${options.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${options.key}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const json = async (response: Response, status = 200) => {
    const text = await response.text();
    check(response.status === status, `esperado ${status}, veio ${response.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as Json;
  };
  const refused = async (response: Response, status: number, code: string) => {
    const error = (await json(response, status)).error as Json;
    check(error.code === code, `esperado o código ${code}, veio ${String(error.code)}`);
    check(typeof error.message === "string" && typeof error.type === "string" && "param" in error, "erro incompleto");
  };
  const create = (body: Json, headers?: Record<string, string>) =>
    call("POST", "/responses", { metadata, ...body }, headers);
  const stream = async (response: Response) => {
    check(response.status === 200, `stream respondeu ${response.status}`);
    check(response.headers.get("content-type")?.startsWith("text/event-stream"), "não é text/event-stream");
    return parseEvents(await response.text());
  };

  let events: Event[] = [];
  let finished: Json = {};
  const cases: readonly (readonly [string, () => Promise<void>])[] = [
    [
      "descoberta de agentes e harnesses",
      async () => {
        const agents = (await json(await call("GET", "/agents"))).data as Json[];
        check(
          agents.some((a) => a.id === options.agentId),
          "o agente não aparece em /agents",
        );
        const harnesses = (await json(await call("GET", "/harnesses"))).data as Json[];
        check(harnesses.length > 0 && harnesses.every((h) => typeof h.id === "string"), "nenhum harness");
      },
    ],
    [
      "stream: eventos em ordem, sem buracos, com um só fim",
      async () => {
        events = await stream(await create({ input: prompt, stream: true }));
        check(events[0]?.type === "response.created", "não começa com response.created");
        check(events[1]?.type === "response.in_progress", "não segue com response.in_progress");
        events.forEach((e, i) => {
          check(e.sequence_number === i, `evento ${i} com número ${e.sequence_number}`);
        });
        check(events.filter((e) => TERMINAL.includes(e.type)).length === 1, "precisa de um fim só");
        const last = events.at(-1);
        check(last?.type === "response.completed", `terminou com ${last?.type}`);
        finished = last.response as Json;
      },
    ],
    [
      "stream: itens abertos fecham e o texto dos pedaços é o texto final",
      async () => {
        const output = finished.output as Json[];
        const done = events.filter((e) => e.type === "response.output_item.done");
        const added = events.filter((e) => e.type === "response.output_item.added");
        check(added.length === output.length && done.length === output.length, "item sem abertura ou fechamento");
        for (const e of done) check(same(e.item, output[e.output_index as number]), "item final diferente");
        for (const [index, item] of output.entries()) {
          if (item.type !== "message") continue;
          const deltas = events.filter((e) => e.type === "response.output_text.delta" && e.output_index === index);
          const text = (item.content as Json[]).map((c) => c.text).join("");
          check(deltas.map((e) => e.delta).join("") === text, "os pedaços não formam o texto");
        }
        check(
          output.some((i) => i.type === "message"),
          "nenhuma mensagem do agente",
        );
      },
    ],
    [
      "a leitura devolve o mesmo que o último evento",
      async () => {
        check(
          same(await json(await call("GET", `/responses/${String(finished.id)}`)), finished),
          "respostas diferentes",
        );
        check((finished.metadata as Json).suite === "conformance", "os metadados não voltaram");
        check(finished.object === "response" && finished.error === null, "formato da resposta");
      },
    ],
    [
      "retomar o stream devolve só o que falta, igual",
      async () => {
        const path = `/responses/${String(finished.id)}?stream=true`;
        check(same(await stream(await call("GET", path)), events), "o stream inteiro mudou");
        const rest = await stream(await call("GET", `${path}&starting_after=2`));
        check(same(rest, events.slice(3)), "a retomada não continua do ponto");
      },
    ],
    [
      "sem stream, a chamada espera e devolve a resposta pronta",
      async () => {
        const response = await json(await create({ input: [{ role: "user", content: prompt }] }));
        check(response.status === "completed", `status ${String(response.status)}`);
        check((response.output as Json[]).length > 0, "sem saída");
      },
    ],
    [
      "continuar com previous_response_id, uma vez só",
      async () => {
        const previous = String(finished.id);
        const next = await json(await create({ input: prompt, previous_response_id: previous }));
        check(next.previous_response_id === previous, "não aponta para a anterior");
        check(next.id !== previous && next.status === "completed", "a continuação não terminou");
        const again = await create({ input: prompt, previous_response_id: previous });
        await refused(again, 409, "previous_response_already_continued");
      },
    ],
    [
      "Idempotency-Key: repetir devolve a mesma tarefa",
      async () => {
        const key = { "idempotency-key": `conformance-${crypto.randomUUID()}` };
        const first = await json(await create({ input: prompt, background: true }, key));
        const second = await create({ input: prompt }, key);
        check(second.headers.get("idempotent-replayed") === "true", "sem o aviso de repetição");
        check((await json(second)).id === first.id, "nasceu outra tarefa");
        check((await create({ input: `${prompt} ` }, key)).status === 409, "corpo diferente precisa dar 409");
      },
    ],
    [
      "segundo plano e cancelamento, seguro de repetir",
      async () => {
        const started = await json(await create({ input: longPrompt, background: true }));
        check(started.status === "queued" || started.status === "in_progress", `status ${String(started.status)}`);
        check(started.background === true, "background não voltou");
        const path = `/responses/${String(started.id)}`;
        await json(await call("POST", `${path}/cancel`));
        await json(await call("POST", `${path}/cancel`));
        const last = (await stream(await call("GET", `${path}?stream=true`))).at(-1);
        check((last?.response as Json | undefined)?.status === "cancelled", "não terminou como cancelled");
      },
    ],
    [
      "arquivo de texto na entrada; binário é recusado",
      async () => {
        const file = (data: string) => [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              { type: "input_file", filename: "nota.txt", file_data: data },
            ],
          },
        ];
        const response = await json(await create({ input: file(`data:text/plain;base64,${btoa("ola")}`) }));
        check(response.status === "completed", `status ${String(response.status)}`);
        const binary = await create({ input: file("data:application/pdf;base64,/////w==") });
        await refused(binary, 400, "unsupported_file");
      },
    ],
    [
      "erros com código estável",
      async () => {
        const none = "00000000-0000-4000-8000-000000000000";
        await refused(await call("POST", "/responses", { input: prompt }), 400, "missing_required_parameter");
        const unknown = { input: prompt, metadata: { agent_id: none } };
        await refused(await call("POST", "/responses", unknown), 404, "agent_not_found");
        await refused(await create({ input: prompt, tools: [] }), 400, "unsupported_parameter");
        await refused(await create({ input: "  " }), 400, "input_empty");
        const missing = await create({ input: prompt, previous_response_id: `resp_${none}` });
        await refused(missing, 404, "previous_response_not_found");
        await refused(await call("GET", `/responses/resp_${none}`), 404, "NOT_FOUND");
        const invalid = { authorization: "Bearer wwa_test_invalida0000000000000000" };
        await refused(await call("GET", "/agents", undefined, invalid), 401, "UNAUTHORIZED");
      },
    ],
  ];

  const results: ConformanceResult[] = [];
  for (const [name, run] of cases) {
    try {
      await run();
      results.push({ name, ok: true, detail: null });
    } catch (error) {
      results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}

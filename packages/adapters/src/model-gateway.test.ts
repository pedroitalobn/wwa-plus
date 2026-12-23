import type { ModelMessage, ToolSpec } from "@wwa/core";
import { describe, expect, it } from "vitest";
import { createModelGateway, parseEndpoints } from "./model-gateway.ts";
import { startModelServer, TEST_MODEL_KEY } from "./providers/models/compatible/test-server.ts";

const KEY = "sk-segredo-muito-longo";
type Handler = (request: { url: string; headers: Headers; body: Record<string, unknown> }) => Response;

function gatewayWith(handler: Handler, extra: Parameters<typeof createModelGateway>[0] = {}) {
  const requests: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const text = init?.body === undefined || init.body === null ? "{}" : String(init.body);
    const request = {
      url: input instanceof Request ? input.url : String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(text) as Record<string, unknown>,
    };
    requests.push(request);
    return handler(request);
  }) as typeof fetch;
  return { requests, gateway: createModelGateway({ ...extra, fetch: fetchFn }) };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "x-should-retry": "false" },
  });
const fail = (status: number) => json({ error: { message: `chave ${KEY} inválida`, type: "x" } }, status);

/** Resposta do Claude em fluxo, com os blocos dados. */
function claudeStream(blocks: Record<string, unknown>[], stopReason: string, model = "claude-haiku-5-5") {
  const events: Record<string, unknown>[] = [
    {
      type: "message_start",
      message: {
        id: "m",
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 8 },
      },
    },
  ];
  blocks.forEach((block, index) => {
    if (block.type === "text") {
      events.push({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      events.push({ type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } });
    } else if (block.type === "thinking") {
      events.push({
        type: "content_block_start",
        index,
        content_block: { type: "thinking", thinking: "", signature: "" },
      });
      events.push({
        type: "content_block_delta",
        index,
        delta: { type: "signature_delta", signature: block.signature },
      });
    } else {
      events.push({ type: "content_block_start", index, content_block: { ...block, input: {} } });
      events.push({
        type: "content_block_delta",
        index,
        delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) },
      });
    }
    events.push({ type: "content_block_stop", index });
  });
  events.push({
    type: "message_delta",
    delta: { stop_reason: stopReason, stop_sequence: null },
    usage: { output_tokens: 20 },
  });
  events.push({ type: "message_stop" });
  return new Response(events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

const tools: ToolSpec[] = [
  { name: "buscar", description: "Busca", parameters: { type: "object", properties: { q: { type: "string" } } } },
];
const messages: ModelMessage[] = [
  { role: "system", content: "Seja breve." },
  { role: "user", content: "Onde está o pedido 42?" },
];
const provider = (g: ReturnType<typeof gatewayWith>["gateway"], vendor: string, id: string, slug: string) => {
  const p = g.providers([{ vendor, key: KEY, models: [{ id, slug }] }])[0];
  if (p === undefined) throw new Error("sem provedor");
  return p;
};
/** Mensagens de um pedido feito. */
const sent = (request: { body: Record<string, unknown> } | undefined) => (request?.body.messages ?? []) as unknown[];
/** Segundo turno, depois de uma ferramenta, com o conteúdo original do primeiro. */
const second = (model: string, content: unknown): ModelMessage[] => [
  ...messages,
  {
    role: "assistant",
    content: "Vou ver.",
    calls: [{ id: "c1", name: "buscar", arguments: { q: "42" } }],
    replay: { model, content },
  },
  { role: "tool", callId: "c1", name: "buscar", content: "saiu para entrega" },
];

describe("catálogo curado (spec 131)", () => {
  const { catalog, vendors } = createModelGateway();
  it("tem mais de 20 modelos, com preço, fonte https e trabalho indicado; ids únicos", () => {
    expect(catalog.length).toBeGreaterThan(20);
    expect(new Set(catalog.map((e) => e.id)).size).toBe(catalog.length);
    for (const e of catalog) {
      expect(e.price.input, e.id).toBeGreaterThan(0);
      expect(e.price.output, e.id).toBeGreaterThan(e.price.input);
      expect(e.source, e.id).toMatch(/^https:\/\//);
      expect(e.fits.length, e.id).toBeGreaterThan(0);
      expect(vendors.map((v) => v.id)).toContain(e.vendor);
    }
  });
  it("não expõe endereço de API nem variável de ambiente, e chave da instalação só vale quando ligada", () => {
    expect(Object.keys(vendors[0] ?? {}).sort()).toEqual(["country", "id", "keyUrl", "name"]);
    const env = { ANTHROPIC_API_KEY: "k1", OPENROUTER_API_KEY: "k2" };
    expect(createModelGateway({ env }).shared).toEqual([]);
    expect(createModelGateway({ env, shareKeys: true }).shared.map((s) => [s.vendor, s.models.length])).toEqual([
      ["anthropic", 5],
    ]);
  });
});

describe("conferir a chave", () => {
  it("só os modelos que a chave lista entram; recusada e fora do ar são coisas diferentes", async () => {
    const listed = gatewayWith(() => json({ data: [{ id: "gpt-6-luna" }, { id: "outro" }], has_more: false }));
    expect(await listed.gateway.checkKey("openai", KEY)).toEqual({
      status: "ok",
      models: [{ id: "openai/gpt-6-luna", slug: "gpt-6-luna" }],
    });
    expect(listed.requests[0]?.url).toBe("https://api.openai.com/v1/models");
    expect(listed.requests[0]?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(await gatewayWith(() => fail(401)).gateway.checkKey("anthropic", KEY)).toEqual({ status: "refused" });
    expect(await gatewayWith(() => fail(400)).gateway.checkKey("google", KEY)).toEqual({ status: "refused" });
    expect(await gatewayWith(() => fail(503)).gateway.checkKey("xai", KEY)).toEqual({ status: "unreachable" });
  });

  it("sem lista, pergunta a cada modelo com um pedido mínimo", async () => {
    const { gateway, requests } = gatewayWith(({ url, body }) =>
      url.endsWith("/models")
        ? json({}, 404)
        : body.model === "MiniMax-M3"
          ? json({ model: "MiniMax-M3", choices: [{ finish_reason: "length", message: { content: "" } }] })
          : fail(400),
    );
    expect(await gateway.checkKey("minimax", KEY)).toEqual({
      status: "ok",
      models: [{ id: "minimax/MiniMax-M3", slug: "MiniMax-M3" }],
    });
    expect(requests.filter((r) => r.url.endsWith("/chat/completions")).every((r) => r.body.max_tokens === 16)).toBe(
      true,
    );
  });

  it("gateway: confere a chave à parte e casa os nomes dele com o catálogo", async () => {
    const slugs = ["anthropic/claude-opus-5.6", "x-ai/grok-4.7", "z-ai/glm-5.3:free", "alguem/qualquer"];
    const good = gatewayWith(({ url }) =>
      url.endsWith("/key") ? json({ data: {} }) : json({ data: slugs.map((id) => ({ id })) }),
    );
    expect(await good.gateway.checkKey("openrouter", KEY)).toEqual({
      status: "ok",
      models: [
        { id: "anthropic/claude-opus-5-6", slug: "anthropic/claude-opus-5.6" },
        { id: "xai/grok-4.7", slug: "x-ai/grok-4.7" },
      ],
    });
    const bad = gatewayWith(({ url }) => (url.endsWith("/key") ? fail(401) : json({ data: [] })));
    expect(await bad.gateway.checkKey("openrouter", KEY)).toEqual({ status: "refused" });
  });
});

describe("Claude", () => {
  const id = "anthropic/claude-opus-5-6";
  it("pede em fluxo com esforço e ferramentas, devolve o conteúdo original no turno seguinte e soma o cache no uso", async () => {
    const blocks = [
      { type: "thinking", signature: "ass" },
      { type: "text", text: "Vou ver." },
      { type: "tool_use", id: "c1", name: "buscar", input: { q: "42" } },
    ];
    let turn = 0;
    const { gateway, requests } = gatewayWith(() => {
      turn += 1;
      return turn === 1
        ? claudeStream(blocks, "tool_use", "claude-opus-5-6")
        : claudeStream([{ type: "text", text: "Saiu." }], "end_turn", "claude-opus-4-8");
    });
    const p = provider(gateway, "anthropic", id, "claude-opus-5-6");
    const first = await p.complete({ model: id, messages, tools, effort: "high" });
    expect(first).toMatchObject({
      model: "claude-opus-5-6",
      usage: { inputTokens: 120, outputTokens: 20 },
      turn: { type: "tools", text: "Vou ver.", calls: [{ id: "c1", name: "buscar", arguments: { q: "42" } }] },
    });
    expect(requests[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(requests[0]?.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(requests[0]?.body).toMatchObject({
      model: "claude-opus-5-6",
      stream: true,
      system: "Seja breve.",
      output_config: { effort: "high" },
      fallbacks: "default",
      tools: [{ name: "buscar", input_schema: { type: "object" } }],
    });
    expect(requests[0]?.body).not.toHaveProperty("thinking");

    const answer = await p.complete({ model: id, messages: second(id, first.replay), tools, effort: "high" });
    expect(answer).toMatchObject({ model: "claude-opus-4-8", turn: { type: "final", text: "Saiu." } });
    const sent = requests[1]?.body.messages as { role: string; content: Record<string, unknown>[] }[];
    expect(sent[1]?.content[0]).toMatchObject({ type: "thinking", signature: "ass" });
    expect(sent[2]).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "c1" }] });
  });

  it("conteúdo original recusado: tenta uma vez sem ele; o leve não pede troca de modelo", async () => {
    let turn = 0;
    const { gateway, requests } = gatewayWith(() => {
      turn += 1;
      return turn === 1 ? fail(400) : claudeStream([{ type: "text", text: "ok" }], "end_turn");
    });
    const light = "anthropic/claude-haiku-5-5";
    const p = provider(gateway, "anthropic", light, "claude-haiku-5-5");
    await p.complete({ model: light, messages: second(light, [{ type: "thinking", signature: "velha" }]), tools });
    const sent = requests[1]?.body.messages as { content: Record<string, unknown>[] }[];
    expect(sent[1]?.content.map((b) => b.type)).toEqual(["text", "tool_use"]);
    expect(requests[1]?.body).not.toHaveProperty("fallbacks");
  });

  it("recusa, corte no meio de uma ferramenta e erro da API viram falhas com texto nosso, sem a chave", async () => {
    const run = (response: () => Response) =>
      provider(gatewayWith(response).gateway, "anthropic", id, "claude-opus-5-6").complete({
        model: id,
        messages,
        tools,
      });
    await expect(run(() => claudeStream([{ type: "text", text: "" }], "refusal"))).rejects.toThrow(
      /recusou este pedido/,
    );
    await expect(
      run(() => claudeStream([{ type: "tool_use", id: "c", name: "buscar", input: {} }], "max_tokens")),
    ).rejects.toThrow(/tamanho máximo/);
    const error = await run(() => fail(401)).then(
      () => null,
      (e: Error) => e,
    );
    expect(error?.message).toMatch(/recusou a chave/);
    expect(`${error?.message}${error?.stack}`).not.toContain(KEY);
  });
});

describe("GPT pela Responses API", () => {
  const id = "openai/gpt-6.1-terra";
  it("não guarda nada no fornecedor, devolve os itens originais e lê as ferramentas", async () => {
    const output = [
      { type: "reasoning", id: "r1", summary: [], encrypted_content: "xyz" },
      { type: "function_call", id: "f1", call_id: "c1", name: "buscar", arguments: '{"q":"42"}' },
    ];
    const { gateway, requests } = gatewayWith(() =>
      json({
        id: "r",
        model: "gpt-6.1-terra-2026",
        status: "completed",
        output,
        usage: { input_tokens: 5, output_tokens: 7 },
      }),
    );
    const p = provider(gateway, "openai", id, "gpt-6.1-terra");
    const first = await p.complete({ model: id, messages, tools, effort: "medium" });
    expect(first).toMatchObject({
      model: "gpt-6.1-terra-2026",
      usage: { inputTokens: 5, outputTokens: 7 },
      turn: { type: "tools", calls: [{ id: "c1", arguments: { q: "42" } }] },
    });
    expect(requests[0]?.body).toMatchObject({
      store: false,
      instructions: "Seja breve.",
      reasoning: { effort: "medium" },
      include: ["reasoning.encrypted_content"],
    });
    await p.complete({ model: id, messages: second(id, first.replay), tools, effort: "medium" });
    expect(requests[1]?.body.input).toEqual([
      { role: "user", content: "Onde está o pedido 42?" },
      ...output,
      { type: "function_call_output", call_id: "c1", output: "saiu para entrega" },
    ]);
  });
});

describe("fornecedores no formato Chat Completions", () => {
  const id = "deepseek/deepseek-v4-pro";
  it("manda a mensagem crua de volta só para o mesmo modelo e tira o raciocínio do texto", async () => {
    const raw = {
      role: "assistant",
      content: "<think>pensando</think>Vou ver.",
      reasoning_content: "x",
      tool_calls: [{ id: "c1", type: "function", function: { name: "buscar", arguments: '{"q":"42"}' } }],
    };
    const { gateway, requests } = gatewayWith(() =>
      json({
        model: "ds",
        choices: [{ finish_reason: "tool_calls", message: raw }],
        usage: { prompt_tokens: 3, completion_tokens: 4 },
      }),
    );
    const p = provider(gateway, "deepseek", id, "deepseek-v4-pro");
    const first = await p.complete({ model: id, messages, tools, effort: null });
    expect(first.turn).toEqual({
      type: "tools",
      text: "Vou ver.",
      calls: [{ id: "c1", name: "buscar", arguments: { q: "42" } }],
    });
    expect(requests[0]?.url).toBe("https://api.deepseek.com/v1/chat/completions");
    await p.complete({ model: id, messages: second(id, first.replay), tools, effort: null });
    expect(sent(requests[1])[2]).toEqual(raw);
    await p.complete({ model: id, messages: second("outro/modelo", raw), tools, effort: null });
    expect(sent(requests[2])[2]).not.toHaveProperty("reasoning_content");
  });

  it("esforço no campo de cada um; pedido recusado por formato volta uma vez sem os extras", async () => {
    let turn = 0;
    const done = () => json({ model: "m", choices: [{ finish_reason: "stop", message: { content: "ok" } }] });
    const direct = gatewayWith(() => {
      turn += 1;
      return turn === 1 ? fail(400) : done();
    });
    const glm = "zai/glm-5.3";
    await provider(direct.gateway, "zai", glm, "glm-5.3").complete({ model: glm, messages, tools: [], effort: "high" });
    expect(direct.requests[0]?.body).toMatchObject({ reasoning_effort: "high" });
    expect(direct.requests[1]?.body).not.toHaveProperty("reasoning_effort");
    const via = gatewayWith(done);
    await provider(via.gateway, "openrouter", glm, "z-ai/glm-5.3").complete({
      model: glm,
      messages,
      tools: [],
      effort: "high",
    });
    expect(via.requests[0]?.body).toMatchObject({ model: "z-ai/glm-5.3", reasoning: { effort: "high" } });
  });

  it("direto vem antes do gateway; fornecedor fora do catálogo não derruba os outros", () => {
    const { gateway } = gatewayWith(() => json({}));
    const models = [{ id: "zai/glm-5.3", slug: "x" }];
    expect(
      gateway
        .providers([
          { vendor: "openrouter", key: KEY, models },
          { vendor: "sumiu", key: KEY, models },
          { vendor: "zai", key: KEY, models },
        ])
        .map((p) => p.id),
    ).toEqual(["zai", "openrouter"]);
  });

  it("endereço alternativo por fornecedor: a chave é conferida e o modelo responde por ele", async () => {
    const { server, url } = await startModelServer();
    try {
      const gateway = createModelGateway({ endpoints: parseEndpoints(` deepseek=${url}/v1 , =x, sem-igual`) });
      expect(await gateway.checkKey("deepseek", "sk-outra-chave-qualquer")).toEqual({ status: "refused" });
      const checked = await gateway.checkKey("deepseek", TEST_MODEL_KEY);
      expect(checked).toMatchObject({
        status: "ok",
        models: [{ slug: "deepseek-v4-flash" }, { slug: "deepseek-v4-pro" }],
      });
      if (checked.status !== "ok") return;
      const [p] = gateway.providers([{ vendor: "deepseek", key: TEST_MODEL_KEY, models: checked.models }]);
      const answer = await p?.complete({ model: "deepseek/deepseek-v4-flash", messages, tools: [], effort: null });
      expect(answer?.turn).toMatchObject({ type: "final" });
      expect(answer?.usage).toEqual({ inputTokens: 1000, outputTokens: 200 });
    } finally {
      server.close();
    }
  });
});

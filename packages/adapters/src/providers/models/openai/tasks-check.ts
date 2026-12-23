import OpenAI from "openai";

/**
 * Prova de que o SDK oficial da OpenAI dirige um agente do WWA+ trocando só o endereço e a chave (spec 107): envia com stream, continua,
 * lê de volta e cancela. Roda no e2e como processo à parte: `node tasks-check.ts`, com WWA_API_URL, WWA_API_KEY e WWA_AGENT_ID.
 */
const { WWA_API_URL: baseURL, WWA_API_KEY: apiKey, WWA_AGENT_ID: agentId, WWA_PROMPT: prompt = "Olá" } = process.env;
if (baseURL === undefined || apiKey === undefined || agentId === undefined)
  throw new Error("faltam WWA_API_URL, KEY e AGENT_ID");

const client = new OpenAI({ baseURL, apiKey, maxRetries: 0 });
const metadata = { agent_id: agentId };

const stream = client.responses.stream({ model: "agent", input: prompt, metadata });
let streamed = "";
stream.on("response.output_text.delta", (event) => {
  streamed += event.delta;
});
const first = await stream.finalResponse();
const next = await client.responses.create({ input: "Resuma a conversa", previous_response_id: first.id });
const read = await client.responses.retrieve(next.id);
const background = await client.responses.create({ input: prompt, metadata, background: true });
const cancelled = await client.responses.cancel(background.id);
const refused = await client.responses.create({ input: prompt, metadata, tools: [] }).then(
  () => null,
  (error: unknown) => (error instanceof OpenAI.APIError ? { status: error.status, code: error.code } : String(error)),
);

console.log(
  JSON.stringify({
    streamed: streamed !== "" && first.output_text === streamed,
    first: first.status,
    next: { status: next.status, text: next.output_text, previous: next.previous_response_id === first.id },
    read: read.id === next.id,
    background: background.status,
    cancelled: cancelled.id === background.id,
    refused,
  }),
);

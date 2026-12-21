import { createServer, type IncomingMessage, type Server } from "node:http";
import { fileURLToPath } from "node:url";

/**
 * Fornecedor de modelos de teste no formato Chat Completions (spec 131): confere a chave, lista modelos, escreve a proposta de um agente
 * e responde a conversa. Sem rede de fora e sem inteligência; usado pelos testes e pelo e2e (`node test-server.ts <porta>`).
 */
export const TEST_MODEL_KEY = "sk-teste-de-modelo-0001";

/** Modelos de dois fornecedores do catálogo: a curadoria só mostra em cada um os que são dele. */
const SERVED = ["deepseek-v4-flash", "deepseek-v4-pro", "mistral-medium-latest"];

const DRAFT = {
  name: "Cobrança Gentil",
  area: "financas",
  work: "operations",
  does: ["Lista os boletos vencidos do dia", "Prepara a mensagem de cada cliente", "Mostra tudo antes de enviar"],
  rules: ["Nunca prometer desconto"],
  firstTasks: ["Liste os boletos vencidos", "Prepare a mensagem do cliente 42", "Resuma os atrasos da semana"],
};

async function bodyOf(req: IncomingMessage) {
  let text = "";
  for await (const chunk of req) text += String(chunk);
  return JSON.parse(text || "{}") as {
    model?: string;
    messages?: { role: string; content?: string | null }[];
    tools?: { function: { name: string } }[];
  };
}

export function startModelServer(port = 0): Promise<{ server: Server; url: string }> {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
        res.end(JSON.stringify(body));
      };
      if (req.url === "/health") return send(200, { ok: true });
      if (req.headers.authorization !== `Bearer ${TEST_MODEL_KEY}`)
        return send(401, { error: { message: "chave inválida", type: "authentication_error" } });
      if (req.url === "/v1/models") return send(200, { object: "list", data: [...SERVED].map((id) => ({ id })) });
      if (req.url !== "/v1/chat/completions" || req.method !== "POST") return send(404, {});

      const { model = "", messages = [], tools = [] } = await bodyOf(req);
      const answer = (message: Record<string, unknown>, reason = "stop") =>
        send(200, {
          id: "teste",
          object: "chat.completion",
          model,
          choices: [{ index: 0, finish_reason: reason, message: { role: "assistant", ...message } }],
          usage: { prompt_tokens: 1000, completion_tokens: 200 },
        });
      const last = messages.at(-1);
      if (messages[0]?.content?.includes("responda só com um objeto JSON") === true)
        return answer({ content: JSON.stringify(DRAFT) });
      if (last?.role === "tool") return answer({ content: `Resultado do app: ${last.content ?? ""}` });
      // "Use <ferramenta> com {json}": o modelo de teste chama a ferramenta pelo nome, com ou sem o prefixo do app.
      const asked = last?.content?.match(/^Use (\S+) com (\{.*\})$/);
      const tool = tools.find((t) => t.function.name.endsWith(asked?.[1] ?? "\n"));
      if (asked !== null && asked !== undefined && tool !== undefined)
        return answer(
          {
            content: null,
            tool_calls: [
              { id: "c1", type: "function", function: { name: tool.function.name, arguments: asked[2] ?? "{}" } },
            ],
          },
          "tool_calls",
        );
      return answer({ content: `**${model}** recebeu: ${last?.content ?? ""}` });
    });
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const actual = typeof address === "object" && address !== null ? address.port : port;
      resolve({ server, url: `http://127.0.0.1:${actual}` });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4335);
  void startModelServer(port).then(({ url }) => console.log(`modelos de teste em ${url}`));
}

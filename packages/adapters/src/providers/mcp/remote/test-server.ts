import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

/**
 * Servidor MCP de teste (spec 127): três tools (um clique, com limpeza, sem desfazer), autorização OAuth mínima opcional (metadados RFC
 * 9728 e RFC 8414, registro dinâmico, PKCE S256, página "Autorizar") e um ponto de controle para mudar a descrição de uma tool. Só para
 * testes e e2e; nunca em produção.
 */
export interface TestMcpServer {
  readonly url: string;
  setDescription(tool: string, description: string): void;
  /** Vence os tokens de acesso emitidos; os de renovação continuam valendo. */
  expireTokens(): void;
  close(): Promise<void>;
}

type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
};

export async function startTestMcpServer(options: { port?: number; requireAuth: boolean }): Promise<TestMcpServer> {
  const tools: ToolDef[] = [
    {
      name: "buscar_pedido",
      description: "Busca um pedido pelo número",
      inputSchema: { type: "object", properties: { numero: { type: "string" } }, required: ["numero"] },
      annotations: { readOnlyHint: true },
    },
    {
      name: "atualizar_cadastro",
      description: "Atualiza o cadastro de um cliente",
      inputSchema: { type: "object", properties: { id: { type: "string" } } },
      annotations: { destructiveHint: false },
    },
    {
      name: "emitir_nota",
      description: "Emite uma nota fiscal",
      inputSchema: { type: "object", properties: { pedido: { type: "string" } } },
      annotations: {},
    },
  ];
  const codes = new Map<string, { challenge: string; redirectUri: string }>();
  const tokens = new Set<string>();
  const refreshTokens = new Set<string>();
  const issue = () => {
    const token = randomBytes(16).toString("hex");
    tokens.add(token);
    refreshTokens.add(`r-${token}`);
    return { access_token: token, token_type: "Bearer", expires_in: 3600, refresh_token: `r-${token}` };
  };
  let base = "";

  const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  };
  const readBody = (req: http.IncomingMessage) =>
    new Promise<string>((resolve) => {
      let data = "";
      req.on("data", (chunk) => {
        data += chunk;
      });
      req.on("end", () => resolve(data));
    });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", base);
    const path = url.pathname;
    try {
      if (path.startsWith("/.well-known/oauth-protected-resource")) {
        return json(res, 200, { resource: `${base}/mcp`, authorization_servers: [base] });
      }
      if (path === "/.well-known/oauth-authorization-server") {
        return json(res, 200, {
          issuer: base,
          authorization_endpoint: `${base}/authorize`,
          token_endpoint: `${base}/token`,
          registration_endpoint: `${base}/register`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
        });
      }
      if (path === "/register" && req.method === "POST") {
        const metadata = JSON.parse(await readBody(req)) as Record<string, unknown>;
        return json(res, 201, {
          ...metadata,
          client_id: `cliente-${randomBytes(6).toString("hex")}`,
          token_endpoint_auth_method: "none",
        });
      }
      if (path === "/authorize" && req.method === "GET") {
        const query = url.searchParams.toString();
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(
          `<!doctype html><title>Servidor de teste</title><h1>Autorizar o WWA+?</h1>` +
            `<form method="post" action="/authorize?${query.replaceAll('"', "&quot;")}"><button type="submit">Autorizar</button></form>`,
        );
      }
      if (path === "/authorize" && req.method === "POST") {
        const code = randomBytes(12).toString("hex");
        const redirectUri = url.searchParams.get("redirect_uri") ?? "";
        codes.set(code, { challenge: url.searchParams.get("code_challenge") ?? "", redirectUri });
        const back = new URL(redirectUri);
        back.searchParams.set("code", code);
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        res.writeHead(302, { location: back.href });
        return res.end();
      }
      if (path === "/token" && req.method === "POST") {
        const form = new URLSearchParams(await readBody(req));
        if (form.get("grant_type") === "refresh_token") {
          // Uso único, como manda o OAuth 2.1 para cliente público.
          if (!refreshTokens.delete(form.get("refresh_token") ?? "")) return json(res, 400, { error: "invalid_grant" });
          return json(res, 200, issue());
        }
        const saved = codes.get(form.get("code") ?? "");
        const verifier = form.get("code_verifier") ?? "";
        const challenge = createHash("sha256").update(verifier).digest("base64url");
        if (saved === undefined || saved.challenge !== challenge || saved.redirectUri !== form.get("redirect_uri")) {
          return json(res, 400, { error: "invalid_grant" });
        }
        codes.delete(form.get("code") ?? "");
        return json(res, 200, issue());
      }
      if (path === "/admin/describe" && req.method === "POST") {
        const { tool, description } = JSON.parse(await readBody(req)) as { tool: string; description: string };
        const found = tools.find((t) => t.name === tool);
        if (found !== undefined) found.description = description;
        return json(res, 200, { ok: found !== undefined });
      }
      if (path === "/mcp") {
        if (options.requireAuth) {
          const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
          if (!tokens.has(token)) {
            return json(
              res,
              401,
              { error: "invalid_token" },
              {
                "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
              },
            );
          }
        }
        const mcp = new Server({ name: "servidor-de-teste", version: "1.0.0" }, { capabilities: { tools: {} } });
        mcp.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: tools.map((t) => ({ ...t })) }));
        mcp.setRequestHandler(CallToolRequestSchema, async (request) => ({
          content: [
            { type: "text", text: `ok: ${request.params.name} ${JSON.stringify(request.params.arguments ?? {})}` },
          ],
        }));
        // Sem sessão (sem `sessionIdGenerator`): cada pedido é independente.
        const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
        res.on("close", () => {
          void transport.close();
          void mcp.close();
        });
        await mcp.connect(transport);
        const raw = req.method === "POST" ? await readBody(req) : "";
        return await transport.handleRequest(req, res, raw === "" ? undefined : JSON.parse(raw));
      }
      json(res, 404, { error: "not_found" });
    } catch (error) {
      if (!res.headersSent) json(res, 500, { error: String(error) });
    }
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  base = `http://127.0.0.1:${port}`;
  return {
    url: `${base}/mcp`,
    setDescription(tool, description) {
      const found = tools.find((t) => t.name === tool);
      if (found !== undefined) found.description = description;
    },
    expireTokens: () => tokens.clear(),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// Rodar direto (e2e): `node test-server.ts <porta> [--auth]`.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4331);
  const started = await startTestMcpServer({ port, requireAuth: process.argv.includes("--auth") });
  console.log(`servidor MCP de teste em ${started.url}`);
}

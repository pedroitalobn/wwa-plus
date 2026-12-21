import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { McpServerProtocol } from "@wwa/core";

/**
 * Protocolo do servidor MCP (spec 116) com o SDK oficial (MIT): Streamable HTTP sem sessão, uma instância por pedido e resposta em JSON.
 * Quem é a pessoa, o que ela pode e o que cada ferramenta faz chega pronto na sessão; nenhum tipo do SDK sai daqui.
 */
export function createMcpServerProtocol(options: { version: string; maxBodyBytes?: number }): McpServerProtocol {
  return async (request, session) => {
    // Sem sessão não há o que acompanhar por GET nem o que encerrar por DELETE.
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
    const server = new Server(
      { name: "wwa-plus", title: "WWA+", version: options.version },
      { capabilities: { tools: {} }, instructions: session.instructions },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: session.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as { type: "object" },
        annotations: { readOnlyHint: t.readOnly, destructiveHint: t.destructive, openWorldHint: false },
      })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      const result = await session.call(params.name, params.arguments ?? {});
      return { content: result.texts.map((text) => ({ type: "text" as const, text })), isError: result.failed };
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      maxRequestBodySize: options.maxBodyBytes ?? 1_000_000,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request);
    } finally {
      await server.close();
    }
  };
}

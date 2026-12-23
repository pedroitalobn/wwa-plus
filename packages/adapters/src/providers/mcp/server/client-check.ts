import http from "node:http";
import { createInterface } from "node:readline";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";

/**
 * Cliente MCP de verdade para o ponta a ponta da spec 116: o SDK oficial, como um assistente faria. Descobre a autorização pelo endereço,
 * registra-se, escreve o link que a pessoa abre e, conectado, chama as ferramentas que chegam na entrada padrão.
 *
 * Uso: `WWA_MCP_URL=… node client-check.ts` ou `WWA_MCP_COMMAND='["wwa","mcp"]' node client-check.ts` (stdio).
 * Saída: uma linha JSON por passo (`authorize`, `connected`, `result`, `error`).
 */
const say = (event: Record<string, unknown>) => console.log(JSON.stringify(event));
const client = new Client({ name: "Assistente de teste", version: "1.0.0" });

async function connectHttp(url: URL) {
  let codeArrived: (code: string) => void = () => {};
  const code = new Promise<string>((resolve) => {
    codeArrived = resolve;
  });
  const callback = http.createServer((req, res) => {
    const query = new URL(req.url ?? "/", "http://127.0.0.1").searchParams;
    res.end("ok");
    if (query.get("error") !== null) say({ event: "error", error: query.get("error") });
    else if (query.get("code") !== null) codeArrived(query.get("code") ?? "");
  });
  await new Promise<void>((resolve) => callback.listen(0, "127.0.0.1", resolve));
  const address = callback.address();
  const redirectUrl = `http://127.0.0.1:${typeof address === "object" ? address?.port : 0}/callback`;
  let information: OAuthClientInformationMixed | undefined;
  let tokens: OAuthTokens | undefined;
  let verifier = "";
  const authProvider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: {
      client_name: "Assistente de teste",
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none",
    },
    clientInformation: () => information,
    saveClientInformation: (value) => {
      information = value;
    },
    tokens: () => tokens,
    saveTokens: (value) => {
      tokens = value;
    },
    redirectToAuthorization: (to) => say({ event: "authorize", url: to.href }),
    saveCodeVerifier: (value) => {
      verifier = value;
    },
    codeVerifier: () => verifier,
  };
  const first = new StreamableHTTPClientTransport(url, { authProvider });
  try {
    await client.connect(first);
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error;
    await first.finishAuth(await code);
    await client.connect(new StreamableHTTPClientTransport(url, { authProvider }));
  }
  callback.close();
}

const command = process.env.WWA_MCP_COMMAND;
if (command !== undefined) {
  const [bin = "", ...args] = JSON.parse(command) as string[];
  const env = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined));
  await client.connect(new StdioClientTransport({ command: bin, args, env, stderr: "inherit" }));
} else await connectHttp(new URL(process.env.WWA_MCP_URL ?? ""));

const { tools } = await client.listTools();
say({ event: "connected", server: client.getServerVersion()?.name, tools: tools.map((t) => t.name) });
for await (const line of createInterface({ input: process.stdin })) {
  const { name, arguments: args } = JSON.parse(line) as { name: string; arguments: Record<string, unknown> };
  try {
    const r = await client.callTool({ name, arguments: args });
    const content = r.content as { text: string }[];
    say({ event: "result", failed: r.isError === true, text: content.at(-1)?.text ?? "" });
  } catch (error) {
    say({ event: "error", error: String(error) });
  }
}
await client.close();

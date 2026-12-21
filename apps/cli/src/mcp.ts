import type { MessageKey } from "@wwa/i18n";
import { EXIT } from "./exit.ts";

/** Credencial de uma conexão, por endereço do WWA+. */
export interface McpCredential {
  readonly accessToken: string;
  readonly refreshToken: string;
}
export type McpCredentials = Readonly<Record<string, McpCredential>>;

export interface McpIo {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly fetch: typeof fetch;
  /** Linhas da entrada padrão, uma mensagem JSON-RPC em cada. */
  readonly lines: () => AsyncIterable<string>;
  readonly credentials: {
    /** Onde fica, para a pessoa saber. */
    readonly path: string;
    load(): Promise<McpCredentials>;
    save(all: McpCredentials): Promise<void>;
  };
  readonly sleep?: (ms: number) => Promise<void>;
}
type Translate = (key: MessageKey, vars?: Record<string, string>) => string;
type Json = Record<string, unknown>;

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

async function post(io: McpIo, url: string, body: Record<string, string>) {
  const r = await io.fetch(url, { method: "POST", body: new URLSearchParams(body) });
  return { ok: r.ok, status: r.status, body: (await r.json().catch(() => ({}))) as Json };
}
const credentialOf = (body: Json): McpCredential | null =>
  typeof body.access_token === "string" && typeof body.refresh_token === "string"
    ? { accessToken: body.access_token, refreshToken: body.refresh_token }
    : null;

/** `wwa mcp` liga um cliente que só fala stdio ao servidor MCP; `login` e `logout` cuidam da credencial (spec 116). */
export async function mcp(action: string | undefined, api: string, io: McpIo, t: Translate): Promise<number> {
  const base = api.replace(/\/+$/, "");
  try {
    if (action === "login") return await login(base, io, t);
    if (action === "logout") return await logout(base, io, t);
    if (action === undefined) return await bridge(base, io, t);
  } catch {
    io.err(t("cli.erro.semApi", { url: base }));
    return EXIT.semApi;
  }
  io.err(t("cli.erro.comandoDesconhecido", { comando: `mcp ${action}` }));
  return EXIT.uso;
}

async function login(base: string, io: McpIo, t: Translate): Promise<number> {
  const started = await post(io, `${base}/oauth/device`, { client_name: "wwa mcp" });
  if (!started.ok) {
    io.err(t("cli.erro.semApi", { url: base }));
    return EXIT.semApi;
  }
  const { device_code, user_code, verification_uri_complete, interval, expires_in } = started.body;
  io.err(t("cli.mcp.codigo", { url: String(verification_uri_complete), codigo: String(user_code) }));
  const sleep = io.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let wait = Number(interval) || 5;
  for (let waited = 0; waited < (Number(expires_in) || 600); waited += wait) {
    await sleep(wait * 1000);
    const r = await post(io, `${base}/oauth/token`, { grant_type: DEVICE_GRANT, device_code: String(device_code) });
    const credential = credentialOf(r.body);
    if (r.ok && credential !== null) {
      await io.credentials.save({ ...(await io.credentials.load()), [base]: credential });
      io.err(t("cli.mcp.conectado", { arquivo: io.credentials.path }));
      return EXIT.ok;
    }
    if (r.body.error === "authorization_pending" || r.status >= 500) continue;
    if (r.body.error === "slow_down") {
      wait += 5;
      continue;
    }
    if (r.body.error === "access_denied") {
      io.err(t("cli.mcp.recusado"));
      return EXIT.recusado;
    }
    break;
  }
  io.err(t("cli.mcp.vencido"));
  return EXIT.recusado;
}

async function logout(base: string, io: McpIo, t: Translate): Promise<number> {
  const { [base]: credential, ...others } = await io.credentials.load();
  if (credential !== undefined) {
    // Apaga daqui mesmo se a API não responder: a conexão também pode ser revogada na tela.
    await io.credentials.save(others);
    await post(io, `${base}/oauth/revoke`, { token: credential.refreshToken });
  }
  io.err(t("cli.mcp.saiu"));
  return EXIT.ok;
}

async function bridge(base: string, io: McpIo, t: Translate): Promise<number> {
  const key = io.env.WWA_API_KEY;
  let credential = key === undefined ? (await io.credentials.load())[base] : undefined;
  if (key === undefined && credential === undefined) {
    io.err(t("cli.mcp.semCredencial", { url: base }));
    return EXIT.semIdentidade;
  }
  let version: string | undefined;
  let renewing: Promise<void> | null = null;

  /** Troca a credencial uma vez só, mesmo com vários pedidos recusados juntos ou outro `wwa mcp` aberto. */
  const renew = (stale: string) => {
    renewing ??= (async () => {
      const all = await io.credentials.load();
      const saved = all[base];
      if (saved !== undefined && saved.accessToken !== stale) {
        credential = saved;
        return;
      }
      if (saved === undefined) return;
      const r = await post(io, `${base}/oauth/token`, {
        grant_type: "refresh_token",
        refresh_token: saved.refreshToken,
      });
      const next = credentialOf(r.body);
      if (!r.ok || next === null) return;
      credential = next;
      await io.credentials.save({ ...all, [base]: next });
    })().finally(() => {
      renewing = null;
    });
    return renewing;
  };
  const send = (body: string, token: string) =>
    io.fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        ...(version === undefined ? {} : { "mcp-protocol-version": version }),
      },
      body,
    });

  async function forward(line: string): Promise<void> {
    let message: Json;
    try {
      message = JSON.parse(line) as Json;
    } catch {
      io.out(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
      return;
    }
    const fail = (text: string) => {
      if (message.id !== undefined)
        io.out(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: text } }));
    };
    try {
      const token = key ?? credential?.accessToken ?? "";
      let response = await send(line, token);
      if (response.status === 401 && key === undefined) {
        await renew(token);
        if (credential !== undefined && credential.accessToken !== token)
          response = await send(line, credential.accessToken);
      }
      if (response.status === 401) return fail(t("cli.mcp.semCredencial", { url: base }));
      const text = (await response.text()).trim();
      if (response.status === 202 || text === "") return;
      const answer = JSON.parse(text) as Json;
      if (answer.jsonrpc !== "2.0") return fail(t("mcpErro.indisponivel"));
      if (message.method === "initialize") {
        const agreed = (answer.result as Json | undefined)?.protocolVersion;
        if (typeof agreed === "string") version = agreed;
      }
      io.out(JSON.stringify(answer));
    } catch {
      fail(t("cli.erro.semApi", { url: base }));
    }
  }

  // Uma tarefa que espera 25 segundos não pode segurar a próxima mensagem, como a de parar um agente.
  const running = new Set<Promise<void>>();
  for await (const line of io.lines()) {
    if (line.trim() === "") continue;
    const work = forward(line).finally(() => running.delete(work));
    running.add(work);
    // A versão combinada em `initialize` vale para tudo que vem depois.
    if (version === undefined && line.includes('"initialize"')) await work;
  }
  await Promise.all(running);
  return EXIT.ok;
}

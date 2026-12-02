import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { internalIpv4, internalIpv6 } from "@wwa/core";

/**
 * `fetch` com a guarda de destino interno na própria resolução de nome (como o envio de webhooks da spec 007): o endereço conferido é o
 * usado para conectar. Conexão nova por pedido (`agent: false`), sem seguir redirecionamento. A resposta sai como `Response` com o corpo
 * em fluxo (o MCP usa SSE). `allowInternal` só fora de produção (servidor local de teste).
 */
export function createGuardedFetch(options: { allowInternal: boolean; timeoutMs?: number }): typeof fetch {
  const timeout = options.timeoutMs ?? 30_000;
  const guardedLookup: LookupFunction = (hostname, lookupOptions, callback) => {
    dnsLookup(hostname, { ...lookupOptions, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const list = addresses as unknown as LookupAddress[];
      const blocked = !options.allowInternal && list.some((a) => internalIpv4(a.address) || internalIpv6(a.address));
      if (blocked || list.length === 0) {
        return callback(Object.assign(new Error("destino interno recusado"), { code: "EBLOCKED" }), "", 0);
      }
      const first = list[0] as LookupAddress;
      if (lookupOptions.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
      return callback(null, first.address, first.family);
    });
  };

  return (async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input));
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("protocolo não suportado");
    // Endereço IP escrito na URL não passa pela resolução de nome: confere aqui (vale para cada pedido, inclusive aos endpoints de
    // autorização descobertos).
    const literal = url.hostname.replace(/^\[|\]$/g, "");
    if (!options.allowInternal && isIP(literal) !== 0 && (internalIpv4(literal) || internalIpv6(literal))) {
      throw Object.assign(new Error("destino interno recusado"), { code: "EBLOCKED" });
    }
    const method = init?.method ?? request?.method ?? "GET";
    const headers = new Headers(init?.headers ?? request?.headers);
    let body: Buffer | undefined;
    const raw = init?.body ?? (request === null ? undefined : await request.arrayBuffer());
    if (typeof raw === "string") body = Buffer.from(raw);
    else if (raw instanceof URLSearchParams) {
      body = Buffer.from(raw.toString());
      if (!headers.has("content-type")) headers.set("content-type", "application/x-www-form-urlencoded");
    } else if (raw instanceof ArrayBuffer) body = Buffer.from(raw);
    else if (ArrayBuffer.isView(raw)) body = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    else if (raw !== undefined && raw !== null) throw new Error("corpo de pedido não suportado");
    if (body !== undefined) headers.set("content-length", String(body.length));
    const client = url.protocol === "https:" ? https : http;
    const signal = init?.signal ?? request?.signal ?? null;

    return await new Promise<Response>((resolve, reject) => {
      const req = client.request(
        url,
        { method, headers: Object.fromEntries(headers.entries()), lookup: guardedLookup, agent: false, timeout },
        (res) => {
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (Array.isArray(value)) for (const v of value) responseHeaders.append(key, v);
            else if (value !== undefined) responseHeaders.set(key, value);
          }
          const status = res.statusCode ?? 0;
          const empty = status === 204 || status === 304 || method === "HEAD";
          resolve(
            new Response(empty ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>), {
              status,
              statusText: res.statusMessage ?? "",
              headers: responseHeaders,
            }),
          );
        },
      );
      req.on("timeout", () => req.destroy(new Error("tempo esgotado")));
      req.on("error", reject);
      signal?.addEventListener("abort", () => req.destroy(new Error("cancelado")), { once: true });
      req.end(body);
    });
  }) as typeof fetch;
}

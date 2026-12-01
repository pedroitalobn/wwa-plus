import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { internalIpv4, internalIpv6, type WebhookSender } from "@wwa/core";

/**
 * Envio de webhooks por HTTP (spec 007). A guarda de destino interno roda na própria resolução de nome da conexão (`lookup`): o
 * endereço conferido é o mesmo usado para conectar, sem janela para trocar o DNS entre a conferência e a conexão. Não segue
 * redirecionamento e corta em 10 s. `allowInternal` só fora de produção (receptor local de teste).
 */
export function createHttpWebhookSender(options: { allowInternal: boolean; timeoutMs?: number }): WebhookSender {
  const timeout = options.timeoutMs ?? 10_000;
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
  return {
    send({ url, body, headers }) {
      const target = new URL(url);
      const client = target.protocol === "https:" ? https : http;
      return new Promise((resolve, reject) => {
        const request = client.request(
          target,
          {
            method: "POST",
            headers: { ...headers, "content-length": Buffer.byteLength(body) },
            lookup: guardedLookup,
            // Conexão nova por entrega: um socket reaproveitado pularia a resolução de nome (e a guarda).
            agent: false,
            timeout,
          },
          (response) => {
            response.resume();
            resolve({ status: response.statusCode ?? 0 });
          },
        );
        request.on("timeout", () => request.destroy(new Error("tempo esgotado")));
        request.on("error", reject);
        request.end(body);
      });
    },
  };
}

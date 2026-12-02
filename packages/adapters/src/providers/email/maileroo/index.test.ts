import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMailerooSender, parseSender } from "./index.ts";

/**
 * Servidor de teste no formato da API v2 da Maileroo (`POST /api/v2/emails`, `X-API-Key`, resposta `{ success, message, data }`). Sem rede
 * de fora. `failures` devolve 503 nas primeiras chamadas para conferir a nova tentativa.
 */
let server: Server;
let base = "";
const KEY = "chave-de-teste";
const received: { headers: Record<string, string | string[] | undefined>; body: Record<string, unknown> }[] = [];
let failures = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
    });
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method !== "POST" || req.url !== "/api/v2/emails") {
        res.writeHead(404).end(JSON.stringify({ success: false, message: "Not found" }));
        return;
      }
      if (req.headers["x-api-key"] !== KEY) {
        res.writeHead(401).end(JSON.stringify({ success: false, message: "Invalid API key." }));
        return;
      }
      if (failures > 0) {
        failures -= 1;
        res.writeHead(503).end(JSON.stringify({ success: false, message: "Try again later." }));
        return;
      }
      const body = JSON.parse(raw) as Record<string, unknown>;
      received.push({ headers: req.headers, body });
      res.writeHead(200).end(
        JSON.stringify({
          success: true,
          message: "The email has been queued for delivery.",
          data: { reference_id: body.reference_id },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/api/v2`;
});
afterAll(() => server.close());

describe("e-mail pela API da Maileroo (spec 003)", () => {
  it("envia no formato da v2: remetente com nome, destinatário, assunto, texto, HTML e sem rastreio", async () => {
    const sender = createMailerooSender({ apiKey: KEY, from: "WWA+ <nao-responda@wwa.plus>", baseUrl: base });
    await sender.send({
      to: "ana@alfa.example",
      subject: "Confirme seu e-mail",
      text: "Abra o link para confirmar.",
      html: "<p>Abra o link para confirmar.</p>",
    });
    const sent = received.at(-1);
    expect(sent?.headers["content-type"]).toBe("application/json");
    expect(sent?.body).toEqual({
      from: { address: "nao-responda@wwa.plus", display_name: "WWA+" },
      to: { address: "ana@alfa.example" },
      subject: "Confirme seu e-mail",
      plain: "Abra o link para confirmar.",
      html: "<p>Abra o link para confirmar.</p>",
      tracking: false,
      reference_id: expect.stringMatching(/^[0-9a-f]{24}$/),
    });
  });

  it("tenta de novo quando a Maileroo está indisponível", async () => {
    failures = 2;
    const sender = createMailerooSender({ apiKey: KEY, from: "nao-responda@wwa.plus", baseUrl: base, retryDelayMs: 1 });
    const before = received.length;
    await sender.send({ to: "b@b.example", subject: "s", text: "t" });
    expect(received.length).toBe(before + 1);
    expect(received.at(-1)?.body.from).toEqual({ address: "nao-responda@wwa.plus" });
  });

  it("chave errada falha com a mensagem da Maileroo, sem repetir e sem vazar a chave", async () => {
    const sender = createMailerooSender({ apiKey: "chave-errada", from: "x@wwa.plus", baseUrl: base, retryDelayMs: 1 });
    const error = await sender.send({ to: "a@b.example", subject: "s", text: "t" }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Maileroo recusou o e-mail: Invalid API key.");
    expect((error as Error).message).not.toContain("chave-errada");
  });

  it("lê o remetente com e sem nome e recusa o que não é endereço", () => {
    expect(parseSender('"Time WWA+" <oi@wwa.plus>')).toEqual({ address: "oi@wwa.plus", display_name: "Time WWA+" });
    expect(parseSender("oi@wwa.plus")).toEqual({ address: "oi@wwa.plus" });
    expect(() => parseSender("WWA+")).toThrow();
  });
});

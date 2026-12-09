import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authenticationTemplate, createUniqWhatsAppSender, pickTemplateLanguage, UniqWhatsAppError } from "./index.ts";

/**
 * Servidor de teste no formato da API pública da Uniq (`POST /v1/channels/{canal}/waba/messages`, chave no cabeçalho `apikey`, erro em
 * `{ error, code }`). Sem rede de fora. `failures` devolve 503 nas primeiras chamadas para conferir a nova tentativa.
 */
let server: Server;
let base = "";
const KEY = "chave-de-teste";
const CHANNEL = "0b7c3a52-1f7e-4a8b-9d55-3f6f1d0e2a10";
const received: { url: string | undefined; headers: Record<string, string | string[] | undefined>; body: unknown }[] =
  [];
let failures = 0;
let refuse: { status: number; body: unknown } | null = null;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
    });
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method !== "POST" || req.url !== `/v1/channels/${CHANNEL}/waba/messages`) {
        res.writeHead(404).end(JSON.stringify({ error: "WABA instance not found" }));
        return;
      }
      if (req.headers.apikey !== KEY) {
        res.writeHead(401).end(JSON.stringify({ error: "API key inválida" }));
        return;
      }
      if (failures > 0) {
        failures -= 1;
        res.writeHead(503).end(JSON.stringify({ error: "indisponível" }));
        return;
      }
      if (refuse !== null) {
        res.writeHead(refuse.status).end(JSON.stringify(refuse.body));
        return;
      }
      received.push({ url: req.url, headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(200).end(JSON.stringify({ message_id: "wamid.teste" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = typeof address === "object" && address !== null ? `http://127.0.0.1:${address.port}` : "";
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  received.length = 0;
  failures = 0;
  refuse = null;
});

const sender = (extra: Partial<Parameters<typeof createUniqWhatsAppSender>[0]> = {}) =>
  createUniqWhatsAppSender({
    apiKey: KEY,
    channelId: CHANNEL,
    template: "wwa_codigo",
    languages: ["pt_BR", "en_US", "es"],
    baseUrl: base,
    retryDelayMs: 1,
    ...extra,
  });

describe("código de entrada pelo WhatsApp da Uniq", () => {
  it("manda o modelo de autenticação com o código no corpo e no botão, para o número sem +, no idioma da pessoa", async () => {
    await sender({ workspaceId: "ws-1" }).send({
      to: "+5511999990001",
      code: "482913",
      locale: "en",
      text: "Your WWA+ code: 482913",
    });
    expect(received).toHaveLength(1);
    expect(received[0]?.headers["x-workspace-id"]).toBe("ws-1");
    expect(received[0]?.body).toEqual({
      to: "5511999990001",
      type: "template",
      template: {
        name: "wwa_codigo",
        language: { code: "en_US" },
        components: [
          { type: "body", parameters: [{ type: "text", text: "482913" }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "482913" }] },
        ],
      },
    });
  });

  it("mensagem sem código (aviso de 2FA) não sai: o modelo de autenticação só leva código", async () => {
    await sender().send({ to: "+5511999990001", text: "Entre com senha e código" });
    expect(received).toHaveLength(0);
  });

  it("tenta de novo quando a Uniq está fora (503) e entrega", async () => {
    failures = 2;
    await sender().send({ to: "+5511999990001", code: "111222", text: "x" });
    expect(received).toHaveLength(1);
  });

  it("recusa da Uniq vira erro com status e código, sem nova tentativa e sem o código na mensagem", async () => {
    refuse = { status: 422, body: { error: "país bloqueado pela Meta para esta conta", code: "country_restricted" } };
    const error = await sender()
      .send({ to: "+5511999990001", code: "333444", text: "x" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UniqWhatsAppError);
    expect(error).toMatchObject({ status: 422, code: "country_restricted" });
    expect((error as Error).message).not.toContain("333444");
  });

  it("chave errada é 401 e não repete", async () => {
    const error = await sender({ apiKey: "outra" })
      .send({ to: "+5511999990001", code: "555666", text: "x" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 401 });
  });

  it("configuração vazia é recusada na partida", () => {
    expect(() => sender({ template: " " })).toThrow("WWA_UNIQ_OTP_TEMPLATE vazio");
    expect(() => sender({ languages: [] })).toThrow("WWA_UNIQ_OTP_LANGUAGES vazio");
  });
});

describe("idioma do modelo", () => {
  it("usa o aprovado igual, depois o da mesma língua, senão o primeiro", () => {
    expect(pickTemplateLanguage(["pt_BR", "en_US", "es"], "pt-BR")).toBe("pt_BR");
    expect(pickTemplateLanguage(["pt_BR", "en_US", "es"], "en")).toBe("en_US");
    expect(pickTemplateLanguage(["pt_BR", "en_US", "es"], "es-MX")).toBe("es");
    expect(pickTemplateLanguage(["pt_BR"], "en")).toBe("pt_BR");
    expect(pickTemplateLanguage(["pt_BR"], undefined)).toBe("pt_BR");
  });

  it("o código vai duas vezes no modelo", () => {
    expect(authenticationTemplate("t", "pt_BR", "9").components.map((c) => c.parameters[0]?.text)).toEqual(["9", "9"]);
  });
});

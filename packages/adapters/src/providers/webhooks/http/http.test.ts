import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHttpWebhookSender } from "./index.ts";

describe("envio de webhooks por HTTP", () => {
  const received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
  let server: http.Server;
  let url = "";
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => {
        body += c;
      });
      req.on("end", () => {
        received.push({ headers: req.headers, body });
        if (req.url === "/redirect") {
          res.writeHead(302, { location: "http://example.com/" }).end();
          return;
        }
        res.writeHead(req.url === "/erro" ? 500 : 204).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("fora de produção entrega no receptor local com os cabeçalhos e o corpo", async () => {
    const sender = createHttpWebhookSender({ allowInternal: true });
    expect(await sender.send({ url: `${url}/ok`, body: '{"a":1}', headers: { "wwa-signature": "t=1,v1=ab" } })).toEqual(
      { status: 204 },
    );
    expect(received.at(-1)).toMatchObject({ body: '{"a":1}', headers: { "wwa-signature": "t=1,v1=ab" } });
    expect(await sender.send({ url: `${url}/erro`, body: "{}", headers: {} })).toEqual({ status: 500 });
    expect(await sender.send({ url: `${url}/redirect`, body: "{}", headers: {} })).toEqual({ status: 302 }); // não segue
  });

  it("em produção recusa destino que resolve para endereço interno, antes de conectar", async () => {
    const before = received.length;
    const sender = createHttpWebhookSender({ allowInternal: false });
    await expect(sender.send({ url: `${url}/ok`, body: "{}", headers: {} })).rejects.toThrow(
      /destino interno recusado/,
    );
    expect(received.length).toBe(before);
  });
});

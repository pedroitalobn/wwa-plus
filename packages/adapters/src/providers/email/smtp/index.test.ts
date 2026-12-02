import { createServer, type Server } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSmtpSender } from "./index.ts";

/** Servidor SMTP mínimo de teste: aceita a conversa e guarda o que chegou em DATA. Sem rede de fora. */
let server: Server;
let port = 0;
const received: { from: string; to: string[]; data: string }[] = [];

beforeAll(async () => {
  server = createServer((socket) => {
    let from = "";
    const to: string[] = [];
    let inData = false;
    let data = "";
    let buffer = "";
    socket.write("220 teste ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          data += buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          received.push({ from, to: [...to], data });
          socket.write("250 ok\r\n");
          continue;
        }
        const nl = buffer.indexOf("\r\n");
        if (nl < 0) return;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === "EHLO") socket.write("250-teste\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (verb === "HELO") socket.write("250 teste\r\n");
        else if (verb === "AUTH") socket.write("235 ok\r\n");
        else if (verb === "MAIL") {
          from = line;
          socket.write("250 ok\r\n");
        } else if (verb === "RCPT") {
          to.push(line);
          socket.write("250 ok\r\n");
        } else if (verb === "DATA") {
          inData = true;
          socket.write("354 manda\r\n");
        } else if (verb === "QUIT") socket.end("221 tchau\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  port = typeof address === "object" && address !== null ? address.port : 0;
});
afterAll(() => server.close());

describe("e-mail por SMTP (spec 003)", () => {
  it("entrega remetente, destinatário, assunto, texto e HTML", async () => {
    const sender = createSmtpSender({
      url: `smtp://usuario:senha@127.0.0.1:${port}?ignoreTLS=true`,
      from: "WWA+ <nao-responda@wwa.example>",
    });
    await sender.send({
      to: "ana@alfa.example",
      subject: "Confirme seu e-mail",
      text: "Abra o link para confirmar.",
      html: "<p>Abra o link para confirmar.</p>",
    });
    expect(received).toHaveLength(1);
    const mail = received[0];
    expect(mail?.from).toContain("nao-responda@wwa.example");
    expect(mail?.to).toEqual([expect.stringContaining("ana@alfa.example")]);
    expect(mail?.data).toContain("Subject: Confirme seu e-mail");
    expect(mail?.data).toContain("Abra o link para confirmar.");
    expect(mail?.data).toContain("<p>Abra o link para confirmar.</p>");
  });

  it("falha quando o servidor não responde, sem engolir o erro", async () => {
    const sender = createSmtpSender({ url: "smtp://127.0.0.1:1", from: "x@wwa.example", timeoutMs: 1000 });
    await expect(sender.send({ to: "a@b.example", subject: "s", text: "t" })).rejects.toThrow();
  });
});

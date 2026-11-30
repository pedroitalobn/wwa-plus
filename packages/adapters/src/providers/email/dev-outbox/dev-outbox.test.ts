import { describe, expect, it } from "vitest";
import { createDevOutbox } from "./index.ts";

describe("createDevOutbox", () => {
  it("guarda os últimos e-mails, filtra por destinatário e não loga o corpo", async () => {
    const logs: Record<string, unknown>[] = [];
    const outbox = createDevOutbox({ limit: 2, log: (e) => logs.push(e) });
    await outbox.sender.send({ to: "a@x.com", subject: "1", text: "link-secreto-1" });
    await outbox.sender.send({ to: "b@x.com", subject: "2", text: "t" });
    await outbox.sender.send({ to: "a@x.com", subject: "3", text: "t" });
    expect(outbox.list().map((e) => e.subject)).toEqual(["3", "2"]);
    expect(outbox.list("A@x.com").map((e) => e.subject)).toEqual(["3"]);
    expect(JSON.stringify(logs)).not.toContain("link-secreto");
  });
});

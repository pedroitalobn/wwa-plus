import { runSystemStatus } from "@wwa/core";
import { describe, expect, it } from "vitest";
import { createNatsHealth } from "./index.ts";

describe("createNatsHealth (conformidade offline)", () => {
  it("rejeita quando a mensageria não existe, e o status mostra indisponível sem lançar exceção", async () => {
    const port = createNatsHealth("nats://127.0.0.1:1", 300);
    expect(port.kind).toBe("messaging");
    await expect(port.check()).rejects.toBeDefined();
    const status = await runSystemStatus([port], { version: "0", environment: "test" });
    expect(status.dependencies[0]?.state).toBe("unavailable");
  });
});

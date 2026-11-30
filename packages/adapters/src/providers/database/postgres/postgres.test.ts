import { runSystemStatus } from "@wwa/core";
import { describe, expect, it } from "vitest";
import { createPostgresHealth } from "./index.ts";

describe("createPostgresHealth (conformidade offline)", () => {
  it("rejeita quando o banco não existe, e o status mostra indisponível sem lançar exceção", async () => {
    const port = createPostgresHealth("postgres://wwa:wwa@127.0.0.1:1/wwa", 300);
    expect(port.kind).toBe("database");
    await expect(port.check()).rejects.toBeDefined();
    const status = await runSystemStatus([port], { version: "0", environment: "test" });
    expect(status.dependencies[0]?.state).toBe("unavailable");
  });
});

import { describe, expect, it, vi } from "vitest";

const exposed: Record<string, unknown> = {};
vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: (key: string, value: unknown) => (exposed[key] = value) },
  ipcRenderer: { invoke: vi.fn(async () => ({ platform: "linux", appVersion: "0.1.0", locale: "pt-BR" })) },
}));

describe("preload", () => {
  it("expõe só a DesktopBridge em window.wwa", async () => {
    await import("./index.ts");
    expect(Object.keys(exposed)).toEqual(["wwa"]);
    expect(Object.keys(exposed.wwa as object)).toEqual(["getRuntimeInfo"]);
    await expect((exposed.wwa as { getRuntimeInfo: () => Promise<unknown> }).getRuntimeInfo()).resolves.toEqual({
      platform: "linux",
      appVersion: "0.1.0",
      locale: "pt-BR",
    });
  });
});

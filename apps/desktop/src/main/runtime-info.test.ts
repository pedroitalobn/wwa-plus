import { describe, expect, it } from "vitest";
import { buildRuntimeInfo } from "./runtime-info.ts";

describe("buildRuntimeInfo", () => {
  it("aceita informações válidas do host", () => {
    expect(buildRuntimeInfo({ platform: "linux", appVersion: "0.1.0", locale: "pt-BR" })).toEqual({
      platform: "linux",
      appVersion: "0.1.0",
      locale: "pt-BR",
    });
  });
  it("recusa plataforma desconhecida", () => {
    expect(() => buildRuntimeInfo({ platform: "aix", appVersion: "0.1.0", locale: "pt-BR" })).toThrow();
  });
});

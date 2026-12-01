import { describe, expect, it } from "vitest";
import { isTimezone, nextRun } from "./schedule.ts";

const at = (iso: string) => new Date(iso);

describe("próxima vez de uma rotina (spec 141)", () => {
  it("diária no horário de parede do fuso", () => {
    const s = {
      kind: "daily" as const,
      atTime: "08:00",
      weekday: null,
      everyHours: null,
      timezone: "America/Sao_Paulo",
    };
    // 09:00 em São Paulo (UTC-3): a próxima é amanhã às 08:00 = 11:00 UTC.
    expect(nextRun(s, at("2026-12-01T12:00:00Z")).toISOString()).toBe("2026-12-02T11:00:00.000Z");
    // 07:00 em São Paulo: ainda hoje.
    expect(nextRun(s, at("2026-12-01T10:00:00Z")).toISOString()).toBe("2026-12-01T11:00:00.000Z");
  });
  it("acompanha o horário de verão do fuso", () => {
    const s = {
      kind: "daily" as const,
      atTime: "09:30",
      weekday: null,
      everyHours: null,
      timezone: "America/New_York",
    };
    expect(nextRun(s, at("2026-07-01T00:00:00Z")).toISOString()).toBe("2026-07-01T13:30:00.000Z");
    expect(nextRun(s, at("2026-12-01T00:00:00Z")).toISOString()).toBe("2026-12-01T14:30:00.000Z");
  });
  it("semanal no dia certo (0 = domingo)", () => {
    const s = { kind: "weekly" as const, atTime: "08:00", weekday: 1, everyHours: null, timezone: "UTC" };
    // 2026-12-01 é terça; a próxima segunda é 7 de dezembro.
    expect(nextRun(s, at("2026-12-01T12:00:00Z")).toISOString()).toBe("2026-12-07T08:00:00.000Z");
  });
  it("a cada N horas a partir da vez anterior, pulando as perdidas", () => {
    const s = { kind: "hourly" as const, atTime: null, weekday: null, everyHours: 6, timezone: "UTC" };
    expect(nextRun(s, at("2026-12-01T13:00:00Z"), at("2026-12-01T00:00:00Z")).toISOString()).toBe(
      "2026-12-01T18:00:00.000Z",
    );
  });
  it("fuso inválido é recusado", () => {
    expect(isTimezone("America/Sao_Paulo")).toBe(true);
    expect(isTimezone("Lugar/Nenhum")).toBe(false);
  });
});

import type { RoutineSchedule } from "./types.ts";

/** Diferença (ms) entre o relógio do fuso e o UTC num instante. */
function offsetMs(at: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (
    Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(at / 1000) * 1000
  );
}

/** Instante UTC de uma data e hora de parede no fuso. */
function zoned(year: number, month: number, day: number, hour: number, minute: number, timezone: string): number {
  const wall = Date.UTC(year, month, day, hour, minute);
  let guess = wall - offsetMs(wall, timezone);
  guess = wall - offsetMs(guess, timezone);
  return guess;
}

/** Data de parede (ano, mês, dia, dia da semana) de um instante no fuso. */
function wallDate(at: number, timezone: string) {
  const local = new Date(at + offsetMs(at, timezone));
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth(),
    day: local.getUTCDate(),
    weekday: local.getUTCDay(),
  };
}

export function isTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Próxima vez da rotina depois de `after` (agenda, spec 141). Diária e semanal no horário de parede do fuso (acompanha o horário de verão);
 * a cada N horas, a partir de `anchor` (a vez anterior), pulando as perdidas: a execução perdida roda uma vez ao voltar.
 */
export function nextRun(s: RoutineSchedule, after: Date, anchor?: Date): Date {
  const t = after.getTime();
  if (s.kind === "hourly") {
    const step = (s.everyHours ?? 1) * 3_600_000;
    let next = (anchor ?? after).getTime() + step;
    while (next <= t) next += step;
    return new Date(next);
  }
  const [hh, mm] = (s.atTime ?? "08:00").split(":").map(Number);
  const today = wallDate(t, s.timezone);
  for (let i = 0; i < 9; i++) {
    const day = new Date(Date.UTC(today.year, today.month, today.day + i));
    if (s.kind === "weekly" && day.getUTCDay() !== s.weekday) continue;
    const at = zoned(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hh ?? 8, mm ?? 0, s.timezone);
    if (at > t) return new Date(at);
  }
  throw new Error("agenda sem próxima vez");
}

/** O campo que está errado numa agenda; `null` se ela vale. */
export function scheduleProblem(s: RoutineSchedule): "timezone" | "atTime" | "weekday" | "everyHours" | null {
  if (!isTimezone(s.timezone)) return "timezone";
  if (s.kind === "hourly")
    return s.everyHours === null || !Number.isInteger(s.everyHours) || s.everyHours < 1 || s.everyHours > 168
      ? "everyHours"
      : null;
  if (s.atTime === null || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.atTime)) return "atTime";
  if (s.kind === "weekly" && (s.weekday === null || s.weekday < 0 || s.weekday > 6)) return "weekday";
  return null;
}

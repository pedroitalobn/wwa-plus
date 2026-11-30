import type { DependencyHealth, DependencyKind, Environment, SystemStatus } from "@wwa/contracts";
import { Duration, Effect } from "effect";

/** Porta de saúde de uma dependência: resolve quando está saudável, rejeita quando não está. */
export interface HealthPort {
  readonly kind: DependencyKind;
  check(): Promise<void>;
}
export type DatabaseHealth = HealthPort & { readonly kind: "database" };
export type MessagingHealth = HealthPort & { readonly kind: "messaging" };

export interface StatusConfig {
  readonly version: string;
  readonly environment: Environment;
  /** Tempo limite por dependência; padrão de 2 segundos (data-model.md DependencyHealth.state). */
  readonly timeoutMs?: number;
  readonly now?: () => Date;
}

export const DEFAULT_TIMEOUT_MS = 2000;

const checkOne = (port: HealthPort, timeoutMs: number) =>
  Effect.gen(function* () {
    const start = performance.now();
    yield* Effect.tryPromise(() => port.check()).pipe(Effect.timeout(Duration.millis(timeoutMs)));
    const latencyMs = Math.round(performance.now() - start);
    return { kind: port.kind, state: "ok", latencyMs } satisfies DependencyHealth;
  }).pipe(Effect.catch(() => Effect.succeed({ kind: port.kind, state: "unavailable" } satisfies DependencyHealth)));

export function overallOf(dependencies: readonly DependencyHealth[]): SystemStatus["overall"] {
  const ok = dependencies.filter((d) => d.state === "ok").length;
  if (ok === dependencies.length) return "ok";
  if (ok === 0) return "down";
  return "degraded";
}

/** Verifica todas as dependências em paralelo e monta o status do sistema. Nunca falha: dependência com erro vira `unavailable`. */
export const checkSystemStatus = (ports: readonly HealthPort[], config: StatusConfig) =>
  Effect.gen(function* () {
    const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const dependencies = yield* Effect.all(
      ports.map((port) => checkOne(port, timeoutMs)),
      { concurrency: "unbounded" },
    );
    return {
      name: "wwa-plus",
      version: config.version,
      environment: config.environment,
      checkedAt: (config.now ?? (() => new Date()))().toISOString(),
      dependencies,
      overall: overallOf(dependencies),
    } satisfies SystemStatus;
  });

export const runSystemStatus = (ports: readonly HealthPort[], config: StatusConfig): Promise<SystemStatus> =>
  Effect.runPromise(checkSystemStatus(ports, config));

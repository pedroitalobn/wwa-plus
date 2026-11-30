import { oc } from "@orpc/contract";
import { z } from "zod";

/** Dependências verificadas pelo status, com nomes neutros (nunca o fornecedor, constitution art. IV). */
export const dependencyKind = z.enum(["database", "messaging"]);

export const dependencyHealth = z.object({
  kind: dependencyKind,
  state: z.enum(["ok", "unavailable"]),
  latencyMs: z.number().int().nonnegative().optional(),
});

export const environment = z.enum(["development", "test", "production"]);

export const systemStatus = z.object({
  name: z.literal("wwa-plus"),
  version: z.string().min(1),
  environment,
  checkedAt: z.iso.datetime({ offset: true }),
  dependencies: z.array(dependencyHealth),
  overall: z.enum(["ok", "degraded", "down"]),
});

export type DependencyKind = z.infer<typeof dependencyKind>;
export type DependencyHealth = z.infer<typeof dependencyHealth>;
export type Environment = z.infer<typeof environment>;
export type SystemStatus = z.infer<typeof systemStatus>;

/** Eco de exemplo para provar a validação de entrada no servidor (FR-005). */
export const echoInput = z.object({
  message: z.string().min(1).max(200),
});

export const echoOutput = z.object({
  message: z.string(),
  receivedAt: z.iso.datetime({ offset: true }),
});

export type EchoInput = z.infer<typeof echoInput>;
export type EchoOutput = z.infer<typeof echoOutput>;

export const systemContract = {
  status: oc.output(systemStatus),
  echo: oc.input(echoInput).output(echoOutput),
};

import { type RuntimeInfo, runtimeInfo } from "@wwa/contracts";

/** Monta e valida as informações do host antes de entregá-las à interface. */
export function buildRuntimeInfo(input: { platform: string; appVersion: string; locale: string }): RuntimeInfo {
  return runtimeInfo.parse(input);
}

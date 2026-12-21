import type { RunAccess } from "../harness/runner.ts";
import type { ClaimedRun, RunQueue } from "../harness/types.ts";
import { appTools } from "../mcp/tools.ts";
import type { McpGateway } from "../mcp/types.ts";
import type { SecretBox } from "../web/types.ts";
import type { ModelCredential, ModelGateway } from "./types.ts";

/**
 * O que cada execução pode usar (specs 131 e 138): os fornecedores com chave no workspace dela, as chaves da instalação quando valem para
 * todos e os apps liberados para o agente. As chaves são abertas só aqui, no trabalhador com o aluguel.
 */
export const createRunAccess =
  (deps: {
    readonly queue: Pick<RunQueue, "resources" | "saveConnectionAuth">;
    readonly gateway: ModelGateway;
    readonly mcp: McpGateway;
    readonly box: SecretBox;
  }) =>
  async (claim: ClaimedRun): Promise<RunAccess> => {
    const resources = await deps.queue.resources(claim.runId, claim.token);
    const own: ModelCredential[] = await Promise.all(
      resources.models.map(async (m) => ({
        vendor: m.vendor,
        key: await deps.box.open(m.keySealed),
        models: m.models,
      })),
    );
    return {
      models: deps.gateway.providers(withShared(own, deps.gateway.shared)),
      tools: appTools(resources.apps, {
        gateway: deps.mcp,
        box: deps.box,
        saveAuth: (connectionId, sealed) =>
          deps.queue.saveConnectionAuth(claim.runId, claim.token, connectionId, sealed),
      }),
    };
  };

/** A chave do workspace vale antes da chave da instalação do mesmo fornecedor. */
export const withShared = (own: readonly ModelCredential[], shared: readonly ModelCredential[]) => [
  ...own,
  ...shared.filter((s) => !own.some((o) => o.vendor === s.vendor)),
];

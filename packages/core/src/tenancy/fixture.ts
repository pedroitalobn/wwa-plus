import type { MemorySeed } from "./memory.ts";

/** Identificadores da semente de desenvolvimento (packages/db/seed/dev.sql), para testes e e2e. */
export const DEV_IDS = {
  partner: "00000000-0000-4000-8000-000000000001",
  grupoAlfa: "00000000-0000-4000-8000-0000000000a0",
  beta: "00000000-0000-4000-8000-0000000000b0",
  alfaVarejo: "00000000-0000-4000-8000-0000000000a1",
  alfaLogistica: "00000000-0000-4000-8000-0000000000a2",
  betaServicos: "00000000-0000-4000-8000-0000000000b1",
  atendimento: "00000000-0000-4000-8000-00000000a101",
  ecommerce: "00000000-0000-4000-8000-00000000a102",
  operacoes: "00000000-0000-4000-8000-00000000a201",
  suporte: "00000000-0000-4000-8000-00000000b101",
  ana: "00000000-0000-4000-8000-00000000aaaa",
  bruno: "00000000-0000-4000-8000-00000000bbbb",
} as const;

/** A mesma semente, para o armazenamento em memória. */
export const DEV_SEED: MemorySeed = {
  users: [
    { id: DEV_IDS.ana, name: "Ana Alfa", email: "ana@alfa.example" },
    { id: DEV_IDS.bruno, name: "Bruno Beta", email: "bruno@beta.example" },
  ],
  enterprises: [
    { id: DEV_IDS.grupoAlfa, partnerId: DEV_IDS.partner, name: "Grupo Alfa" },
    { id: DEV_IDS.beta, partnerId: DEV_IDS.partner, name: "Beta" },
  ],
  organizations: [
    {
      id: DEV_IDS.alfaVarejo,
      enterpriseId: DEV_IDS.grupoAlfa,
      name: "Alfa Varejo",
      members: [DEV_IDS.ana],
      owners: [DEV_IDS.ana],
    },
    {
      id: DEV_IDS.alfaLogistica,
      enterpriseId: DEV_IDS.grupoAlfa,
      name: "Alfa Logística",
      members: [DEV_IDS.ana],
      owners: [DEV_IDS.ana],
    },
    {
      id: DEV_IDS.betaServicos,
      enterpriseId: DEV_IDS.beta,
      name: "Beta Serviços",
      members: [DEV_IDS.bruno],
      owners: [DEV_IDS.bruno],
    },
  ],
  workspaces: [
    { id: DEV_IDS.atendimento, organizationId: DEV_IDS.alfaVarejo, name: "Atendimento", slug: "atendimento" },
    { id: DEV_IDS.ecommerce, organizationId: DEV_IDS.alfaVarejo, name: "E-commerce", slug: "e-commerce" },
    { id: DEV_IDS.operacoes, organizationId: DEV_IDS.alfaLogistica, name: "Operações", slug: "operacoes" },
    { id: DEV_IDS.suporte, organizationId: DEV_IDS.betaServicos, name: "Suporte", slug: "suporte" },
  ],
};

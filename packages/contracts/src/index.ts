import { systemContract } from "./system.ts";
import { auditContract, devContract, notesContract, tenancyContract } from "./tenancy.ts";

export * from "./desktop.ts";
export * from "./system.ts";
export * from "./tenancy.ts";

/** Contrato completo da API. Toda superfície usa este objeto; nenhuma redeclara formatos (FR-004, FR-006). */
export const contract = {
  system: systemContract,
  tenancy: tenancyContract,
  notes: notesContract,
  audit: auditContract,
  dev: devContract,
};

export type Contract = typeof contract;

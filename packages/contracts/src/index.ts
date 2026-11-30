import { authContract } from "./auth.ts";
import { systemContract } from "./system.ts";
import { auditContract, devContract, notesContract, organizationsContract, tenancyContract } from "./tenancy.ts";
import { proxiesContract, webContract } from "./web.ts";

export * from "./auth.ts";
export * from "./desktop.ts";
export * from "./system.ts";
export * from "./tenancy.ts";
export * from "./web.ts";

/** Contrato completo da API. Toda superfície usa este objeto; nenhuma redeclara formatos (FR-004, FR-006). */
export const contract = {
  system: systemContract,
  auth: authContract,
  tenancy: tenancyContract,
  organizations: organizationsContract,
  notes: notesContract,
  audit: auditContract,
  dev: devContract,
  web: webContract,
  proxies: proxiesContract,
};

export type Contract = typeof contract;

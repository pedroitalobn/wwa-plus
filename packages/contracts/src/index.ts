import { systemContract } from "./system.ts";

export * from "./desktop.ts";
export * from "./system.ts";

/** Contrato completo da API. Toda superfície usa este objeto; nenhuma redeclara formatos (FR-004, FR-006). */
export const contract = {
  system: systemContract,
};

export type Contract = typeof contract;

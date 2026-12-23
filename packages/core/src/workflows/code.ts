import type { WorkflowDefinition } from "./types.ts";

const KEY = /^[A-Za-z_$][\w$]*$/;
const write = (value: unknown, indent: string): string => {
  const inner = `${indent}  `;
  if (Array.isArray(value))
    return value.length === 0 ? "[]" : `[\n${value.map((v) => `${inner}${write(v, inner)},\n`).join("")}${indent}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return `{\n${entries
      .map(([k, v]) => `${inner}${KEY.test(k) ? k : JSON.stringify(k)}: ${write(v, inner)},\n`)
      .join("")}${indent}}`;
  }
  return JSON.stringify(value);
};

/** A definição em TypeScript, sem perda: o conteúdo dos parênteses é a própria definição (plano, R1). */
export const workflowCode = (name: string, definition: WorkflowDefinition) =>
  `import { defineWorkflow } from "@wwa/sdk";\n\nexport default defineWorkflow(${write({ name, ...definition }, "")});\n`;

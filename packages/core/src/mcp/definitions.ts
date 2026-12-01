import { canonicalJson } from "../harness/kernel.ts";
import { sha256Base64Url } from "../harness/receipts.ts";
import type { UndoPrice } from "../harness/types.ts";
import type { McpToolDefinition } from "./types.ts";

/**
 * Preço de desfazer pelas anotações MCP (doc 28 §4): só leitura → um clique; não destrutiva → com limpeza; o resto (inclusive sem
 * anotação, porque `destructiveHint` vale verdadeiro por padrão) → sem desfazer.
 */
export function undoFromAnnotations(annotations: Readonly<Record<string, unknown>>): UndoPrice {
  if (annotations.readOnlyHint === true) return "one_click";
  if (annotations.destructiveHint === false) return "cleanup";
  return "none";
}

/** Hash da definição fixada: qualquer mudança no nome, descrição, esquema ou anotações muda o hash. */
export const definitionHash = (definition: McpToolDefinition) =>
  sha256Base64Url(
    canonicalJson({
      name: definition.name,
      description: definition.description,
      inputSchema: definition.inputSchema ?? null,
      annotations: definition.annotations,
    }),
  );

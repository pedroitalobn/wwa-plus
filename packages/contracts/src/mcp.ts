import { oc } from "@orpc/contract";
import { z } from "zod";
import { workKind } from "./agents.ts";

/**
 * Gateway MCP (spec 127). Listar e conectar a sua conexão pessoal exigem `agents.run`; o resto, `agents.manage`. Tokens e estado do OAuth
 * nunca saem da API.
 */
export const mcpConnection = z.object({
  id: z.uuid(),
  name: z.string(),
  url: z.string(),
  status: z.enum(["connecting", "needs_auth", "active", "error", "revoked"]),
  lastError: z.string().nullable(),
  checkedAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  /** Do workspace ou pessoal; a pessoal cai quando a pessoa sai da organização (spec 129). */
  scope: z.enum(["workspace", "personal"]),
  createdBy: z.uuid(),
  /** Saúde: falhas seguidas e a última verificação boa. */
  consecutiveFailures: z.number().int(),
  lastOkAt: z.iso.datetime({ offset: true }).nullable(),
});
export const mcpTool = z.object({
  id: z.uuid(),
  connectionId: z.uuid(),
  name: z.string(),
  description: z.string(),
  /** Preço de desfazer pelas anotações do servidor (desconhecido = sem desfazer). */
  undo: z.enum(["one_click", "cleanup", "none"]),
  status: z.enum(["active", "quarantined", "missing"]),
  /** Descrição nova esperando a pessoa aceitar, quando em quarentena. */
  pendingDescription: z.string().nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type McpConnection = z.infer<typeof mcpConnection>;
export type McpTool = z.infer<typeof mcpTool>;

/** App que se conecta por MCP (spec 138). `url: null`: em breve, ainda depende de uma conta. */
export const mcpApp = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().nullable(),
  works: z.array(workKind),
});
export type McpApp = z.infer<typeof mcpApp>;

const connected = z.object({ connection: mcpConnection, authorizationUrl: z.string().nullable() });
export const mcpContract = {
  catalog: oc.output(z.array(mcpApp)),
  list: oc.output(z.object({ connections: z.array(mcpConnection), tools: z.array(mcpTool) })),
  connect: oc
    .input(z.object({ name: z.string().trim().min(1).max(80), url: z.string().trim().min(8).max(2048) }))
    .output(connected),
  /** Conexão pessoal (a conta da própria pessoa, spec 129). */
  connectPersonal: oc
    .input(z.object({ name: z.string().trim().min(1).max(80), url: z.string().trim().min(8).max(2048) }))
    .output(connected),
  /** Confere a saúde de todas as conexões que não foram revogadas. */
  checkAll: oc.output(z.array(mcpConnection)),
  /** Retorno do OAuth: a página da web recebe `code` e `state` do provedor e chama aqui com a identidade da pessoa. */
  finishAuthorization: oc
    .input(z.object({ state: z.string().min(1).max(200), code: z.string().min(1).max(2048) }))
    .output(mcpConnection),
  refresh: oc.input(z.object({ id: z.string() })).output(connected),
  acceptTool: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};

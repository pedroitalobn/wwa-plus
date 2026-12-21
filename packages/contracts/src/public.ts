import { oc } from "@orpc/contract";
import { z } from "zod";
import { tasksContract } from "./tasks.ts";
import { auditEntry, note, noteBody, noteTitle, tenantEnvironment } from "./tenancy.ts";

/**
 * API pública REST (spec 007), servida em `/v1` a partir deste contrato e descrita em `/v1/openapi.json`. Autenticação por
 * `Authorization: Bearer wwa_<ambiente>_…`; a chave fixa o workspace e o ambiente. Escritas aceitam `Idempotency-Key`; `WWA-Version`
 * escolhe a versão por data.
 */
export const API_VERSIONS = ["2026-12-01"] as const;

/** Recursos servidos direto pelo oRPC; as tarefas (spec 107) têm atendimento próprio por causa do SSE. */
export const resourcesContract = {
  me: oc
    .route({ method: "GET", path: "/me", summary: "Quem a chave representa e o que ela pode", tags: ["Conta"] })
    .output(
      z.object({
        userId: z.uuid(),
        organizationId: z.uuid(),
        workspaceId: z.uuid(),
        environment: tenantEnvironment,
        scopes: z.array(z.string()),
        permissions: z.array(z.string()),
      }),
    ),
  notes: {
    list: oc
      .route({ method: "GET", path: "/notes", summary: "Listar anotações", tags: ["Anotações"] })
      .output(z.object({ data: z.array(note) })),
    create: oc
      .route({ method: "POST", path: "/notes", successStatus: 201, summary: "Criar anotação", tags: ["Anotações"] })
      .input(z.object({ title: noteTitle, body: noteBody.default("") }))
      .output(note),
    update: oc
      .route({ method: "PATCH", path: "/notes/{id}", summary: "Alterar anotação", tags: ["Anotações"] })
      .input(z.object({ id: z.string(), title: noteTitle.optional(), body: noteBody.optional() }))
      .output(note),
    remove: oc
      .route({ method: "DELETE", path: "/notes/{id}", summary: "Apagar anotação", tags: ["Anotações"] })
      .input(z.object({ id: z.string() }))
      .output(z.object({ id: z.string() })),
  },
  audit: {
    list: oc
      .route({ method: "GET", path: "/audit", summary: "Auditoria do ambiente", tags: ["Auditoria"] })
      .input(z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }))
      .output(z.object({ data: z.array(auditEntry) })),
  },
};

export const publicContract = { ...resourcesContract, ...tasksContract };

export type PublicContract = typeof publicContract;

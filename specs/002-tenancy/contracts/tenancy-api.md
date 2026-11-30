# Contrato da API (oRPC, `packages/contracts/src/tenancy.ts`)

Cabeçalhos do pedido (enviados pelo SDK):

| Cabeçalho | Quando | Valor |
|---|---|---|
| `x-wwa-dev-user` | Só fora de produção, até a spec 003 | UUID de uma pessoa |
| `x-wwa-workspace` | Procedimentos com tenant | UUID do workspace |
| `x-wwa-environment` | Procedimentos com tenant | `live` (padrão) ou `test` |

| Procedimento | Entrada | Saída | Erros |
|---|---|---|---|
| `tenancy.context` | — | `Reach` (data-model.md) | `UNAUTHORIZED` sem identidade |
| `notes.list` | — | `Note[]` (mais recentes primeiro, até 100) | `UNAUTHORIZED`; `NOT_FOUND` workspace fora do alcance |
| `notes.create` | `{ title (1–200), body (0–10000) }` | `Note` | + `BAD_REQUEST` |
| `notes.update` | `{ id, title?, body? }` | `Note` | + `NOT_FOUND` para id alheio ou inexistente |
| `notes.remove` | `{ id }` | `{ id }` | idem |
| `audit.list` | `{ limit? (1–100, padrão 50) }` | `AuditEntry[]` (mais recentes primeiro) | como `notes.list` |
| `dev.identities` | — | `[{ id, name, email, organizations: string[] }]` | não existe em produção (`NOT_FOUND`) |

`Note` = `{ id, title, body, environment, createdBy, createdAt, updatedAt }`. `AuditEntry` = `{ id, actorId, actorKind, action,
targetType, targetId, at, environment }`. Momentos em ISO 8601 com fuso.

`SERVICE_UNAVAILABLE` quando o banco não responde. Nenhuma mensagem técnica no corpo.

## CLI (`wwa contexto`)

Mostra a pessoa e as organizações e workspaces que ela alcança (`--json` para scripts). Identidade: `--como <id>` ou `WWA_DEV_USER`.
Códigos de saída: 0 ok, 2 sem API, 3 sem identidade, 4 banco indisponível, 64 uso incorreto.

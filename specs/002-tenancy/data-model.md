# Data model: Tenancy (spec 002)

Todas as tabelas em `public`, chaves `uuid` com `gen_random_uuid()`, momentos em `timestamptz`.

## Partner
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `slug` | text | único, `^[a-z0-9-]{2,40}$`; `wwa` é o padrão |
| `name` | text | 1–120 |

## Enterprise
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK; `(id, partner_id)` único |
| `partner_id` | uuid | FK `partners` |
| `name` | text | 1–120 |

## Organization
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK; `(id, enterprise_id, partner_id)` único |
| `enterprise_id`, `partner_id` | uuid | FK composta `(enterprise_id, partner_id)` → `enterprises` |
| `slug` | text | único por parceiro, `^[a-z0-9-]{2,40}$` |
| `name` | text | 1–120 |
| `country` | char(2) | ISO 3166-1 alfa-2 maiúsculo |
| `data_region` | text | padrão `br` |

## Workspace
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK; `(id, organization_id, enterprise_id, partner_id)` único |
| `organization_id`, `enterprise_id`, `partner_id` | uuid | FK composta → `organizations` |
| `slug` | text | único por organização, `^[a-z0-9-]{2,40}$` |
| `name` | text | 1–120 |
| `archived_at` | timestamptz | nulo = ativo; arquivado some das listas e recusa escrita |

## Environment
Tipo enumerado `environment` = `live` | `test`. Não é tabela; é coluna de toda tabela de negócio.

## Person (`users`)
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `email` | text | único em minúsculas, 3–254 |
| `name` | text | 1–120 |

## OrganizationMember
| Campo | Tipo | Regra |
|---|---|---|
| `organization_id` | uuid | FK `organizations`; PK composta com `user_id` |
| `user_id` | uuid | FK `users` |

## Note (molde de tabela de negócio)
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `partner_id`, `enterprise_id`, `organization_id`, `workspace_id` | uuid | FK composta → `workspaces` |
| `environment` | environment | do contexto |
| `title` | text | 1–200 |
| `body` | text | 0–10000 |
| `created_by` | uuid | FK `users` |
| `created_at`, `updated_at` | timestamptz | `updated_at` muda a cada alteração |

Índice `(workspace_id, environment, created_at desc)`.

## AuditEntry (`audit_log`)
| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| tenant (`partner_id` … `environment`) | | como em Note |
| `actor_id` | uuid | quem fez |
| `actor_kind` | text | `person` ou `agent` |
| `action` | text | `<alvo>.<verbo>`, ex.: `note.created`, `note.updated`, `note.deleted` |
| `target_type` | text | ex.: `note` |
| `target_id` | uuid | |
| `at` | timestamptz | padrão `now()` |
| `data` | jsonb | campos alterados (sem conteúdo sensível) |

Só `INSERT` e `SELECT` para `wwa_app`. Índice `(workspace_id, environment, at desc)`.

## TenantContext (core, não é tabela)
`{ userId, partnerId, enterpriseId, organizationId, workspaceId, environment }`, resolvido no servidor a partir da identidade e do
workspace pedido, depois de conferir a membresia.

## Reach (core)
`{ user: { id, name, email }, organizations: [{ id, name, enterprise: { id, name }, workspaces: [{ id, name, slug }] }] }`.

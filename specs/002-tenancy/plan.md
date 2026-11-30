# Implementation Plan: Tenancy hierárquico com isolamento por RLS

**Branch**: `002-tenancy` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-tenancy/spec.md`

## Summary

Criar a hierarquia Parceiro → Enterprise → Organização → Workspace com ambientes `live`/`test`, isolada em duas camadas: filtro na
aplicação e Postgres RLS com `FORCE`, com a API conectando por um papel sem `BYPASSRLS` que não é dono das tabelas. O contexto de tenant vai
para o banco por transação (`set_config(..., true)`). Migrações em SQL puro versionadas em `packages/db`, aplicadas por um executor no
provedor Postgres; recurso de exemplo (anotações) e auditoria só de inserção na mesma transação. A identidade vem de uma identidade de
desenvolvimento (fora de produção) até a spec 003. Web e desktop ganham a barra de contexto (organização, workspace, ambiente). Ver
[research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0 sobre Node.js ≥ 22.18 (como a spec 001)

**Primary Dependencies**: as da spec 001; banco pelo driver `pg` 8.23 (já no provedor Postgres); nenhuma dependência nova

**Storage**: Postgres 16+ com RLS (`FORCE ROW LEVEL SECURITY`), papéis `wwa_app` (aplicação) e dono das tabelas (migrações)

**Testing**: Vitest (unidade, contrato e testes de banco contra Postgres real quando `WWA_TEST_DATABASE_URL` existe), verificação estática
das migrações (sempre), Playwright ponta a ponta com banco no CI

**Target Platform**: API em Linux; web e desktop como na spec 001

**Project Type**: monorepo (API, web, desktop, CLI)

**Performance Goals**: troca de ambiente com dados na tela em < 1 s (SC-003); listas de anotações com índice por
`(workspace_id, environment, created_at)`

**Constraints**: nenhum dado de outro tenant em nenhum caminho (SC-001); contexto por transação, nunca por sessão de conexão (FR-005);
identidade de desenvolvimento inexistente em produção (FR-012)

**Scale/Scope**: 9 tabelas, 1 migração inicial, ~8 procedimentos de contrato, 2 telas (workspace com anotações e auditoria) e a barra de
contexto

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Artigo | Como o plano cumpre | Situação |
|---|---|---|
| I · Pronto antes de configurável | `pnpm db:migrate` e `pnpm db:seed` com padrões; `pnpm dev` aplica migração e semente quando o banco sobe | ✅ |
| II · Um produto, todas as superfícies | Contrato único `tenancy`, `notes`, `audit`; web e desktop pela mesma SPA; CLI ganha `wwa contexto` | ✅ |
| III · Backend dono da verdade | Membresia e contexto resolvidos no servidor; o cliente só envia o workspace e o ambiente escolhidos | ✅ |
| IV · Agnóstico, atrás de adaptadores | Portas `TenancyStore` no core; `pg` só em `providers/database/postgres` | ✅ |
| V · Multi-tenant | Hierarquia, colunas desnormalizadas com FK composta, RLS `FORCE`, papel sem bypass, auditoria na mesma transação | ✅ |
| VI · Humano no comando | Sem ações de agente nesta spec | ✅ (n/a) |
| VII · Execuções duráveis | Sem execuções | ✅ (n/a) |
| VIII · Spec antes de código | Spec → plano → tarefas; testes de isolamento antes da tela | ✅ |
| IX · Observável | Log por pedido com organização, workspace e ambiente (sem dados pessoais) | ✅ |
| X · Global | Textos em pt-BR, en e es; erros técnicos nunca na tela | ✅ |
| XIV · Simplicidade | SQL puro e executor de migrações próprio (~80 linhas) em vez de ORM e ferramenta de migração | ✅ |

`authz.can()` (art. V) chega na spec 003/004; aqui a regra é "membro da organização lê e escreve no workspace", concentrada em um único
ponto (`resolveTenant`) que a spec 003 troca por `authz.can()`. Registrado em Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/002-tenancy/
├── plan.md · research.md · data-model.md · quickstart.md · tasks.md · progress.md
└── contracts/  (tenancy-api.md, database.md, dev-identity.md)
```

### Source Code (repository root)

```text
packages/db/
├── migrations/0001_tenancy.sql      # tabelas, papéis, funções de contexto, RLS, privilégios
├── seed/dev.sql                     # duas Enterprises, três organizações, pessoas, workspaces, anotações live/test
└── src/                             # lista de migrações, verificação estática de RLS (sem driver)
packages/core/src/tenancy/           # TenantContext, portas TenancyStore, programas Effect (resolveTenant, notas, auditoria), erros
packages/adapters/src/providers/database/postgres/
├── migrate.ts                       # executor de migrações (tabela schema_migrations, transação por arquivo)
├── tenancy.ts                       # TenancyStore sobre pg.Pool com set_config por transação
└── tenancy.db.test.ts               # isolamento contra Postgres real (pulado sem WWA_TEST_DATABASE_URL)
packages/contracts/src/tenancy.ts    # tenancy.context, notes.*, audit.list, dev.identities
apps/api/src/                        # contexto do pedido (identidade + workspace + ambiente), rotas, db:migrate, db:seed
apps/web/src/                        # barra de contexto, tela do workspace (anotações e auditoria), seletor de identidade de dev
apps/cli/src/                        # wwa contexto
```

**Structure Decision**: SQL e semente moram em `packages/db` (só arquivos e metadados, sem driver); quem executa SQL é o provedor Postgres
(fronteira `fornecedor-fora-de-adapters`). Scripts `db:*` ficam em `apps/api` porque juntam configuração e provedor.

## Portões de validação (executáveis)

| Portão | Comando | Passa quando |
|---|---|---|
| Tudo | `pnpm validate` | Verde, incluindo a verificação estática de RLS das migrações |
| Banco real | `WWA_TEST_DATABASE_URL=... pnpm --filter @wwa/adapters test` | Isolamento entre organizações e ambientes, contexto por transação, auditoria só de inserção, cobertura de RLS |
| Migração e semente | `pnpm db:migrate && pnpm db:seed` (duas vezes) | Idempotente na segunda vez |
| Contrato | `pnpm --filter @wwa/app-api test` | Sem identidade → `UNAUTHORIZED`; workspace alheio → `NOT_FOUND`; entrada inválida → `BAD_REQUEST` |
| Ponta a ponta | `pnpm e2e` com banco | Entrar como pessoa de A e de B, alternar live/test, ver só o que é de cada um |
| CI | job `banco` com Postgres de serviço | Roda os testes de banco e o e2e com dados |

## Documentação e armadilhas

- `current_setting('x', true)` devolve `''` (não `NULL`) depois de um `set_config` ter sido usado na sessão: comparar com `nullif(..., '')`.
- `set_config(name, value, true)` vale só até o fim da transação: todo acesso de tenant roda dentro de `BEGIN … COMMIT` do executor.
- Dono da tabela ignora RLS a não ser com `FORCE`; superusuário e `BYPASSRLS` ignoram sempre: a API nunca usa o papel de migração.
- Política que consulta a própria tabela entra em recursão: `organization_members` só se filtra por `user_id`; organizações e workspaces
  consultam `organization_members`.
- FK composta `(workspace_id, organization_id, enterprise_id, partner_id)` garante que as colunas desnormalizadas batem com a hierarquia.
- `pg` devolve `timestamptz` como `Date`: converter para ISO na fronteira do contrato.

## Nota de confiança

**7/10**. Riscos: detalhes de RLS (recursão, `''` versus `NULL`), testes de banco dependentes de Postgres local, e o e2e com banco no CI.
Mitigação: testes de banco escritos antes da API, verificação estática que roda sem banco, e execução local contra o Postgres 16 instalado.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Regra de acesso "membro da organização" no lugar de `authz.can()` | Funções, roles e permissões são da spec 003/004, que depende desta | Implementar `authz` agora puxaria auth inteiro para dentro da 002; a regra fica num único ponto (`resolveTenant`) para a troca |
| Identidade de desenvolvimento antes do login | Provar o isolamento ponta a ponta precisa de "entrar como" alguém | Esperar a 003 deixaria a 002 sem verificação de tela; a identidade de dev não existe em produção e usa o mesmo ponto de resolução |

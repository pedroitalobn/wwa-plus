# Tasks: Tenancy hierárquico com isolamento por RLS

**Input**: Design documents from `specs/002-tenancy/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: pedidos pela spec (SC-001, SC-002, SC-004): testes de banco, de contrato e ponta a ponta.

## Phase 1: Setup

- [x] T001 Variáveis `DATABASE_URL` (dono) e `APP_DATABASE_URL` (aplicação) em `tools/dev/src/env.ts` e `.env` gerado, com padrões de desenvolvimento
- [x] T002 Scripts `db:migrate` e `db:seed` na raiz e em `apps/api/package.json`

## Phase 2: Foundational (bloqueia todas as histórias)

- [x] T003 Migração `packages/db/migrations/0001_tenancy.sql`: tipo `environment`; tabelas de data-model.md (Partner, Enterprise, Organization, Workspace, Person, OrganizationMember, Note, AuditEntry) com as restrições de cada campo e FKs compostas (data-model.md Organization.slug, Workspace.slug, Note.title, Note.body, AuditEntry.actor_kind); papel `wwa_app`; funções de contexto; RLS `FORCE` e políticas; privilégios (contracts/database.md)
- [x] T004 [P] `packages/db/src/index.ts`: lista das migrações e semente (caminho, versão, nome, checksum) e `checkMigrationsRls(sql)` (regras de contracts/database.md) com testes em `packages/db/src/rls.test.ts`
- [x] T005 [P] Executor `packages/adapters/src/providers/database/postgres/migrate.ts` (tabela `schema_migrations`, trava, transação por arquivo, checksum congelado, papel de login da aplicação fora de produção)
- [x] T006 Semente `packages/db/seed/dev.sql` idempotente (contracts/dev-identity.md)
- [x] T007 `apps/api/src/db.ts` com `db:migrate` e `db:seed` (mensagens pelo i18n)
- [x] T008 Core `packages/core/src/tenancy/`: `TenantContext`, `Reach`, portas `TenancyStore` e `IdentityResolver`, erros etiquetados e `resolveTenant`
- [x] T009 Provedor `packages/adapters/src/providers/database/postgres/tenancy.ts`: `TenancyStore` com `set_config(..., true)` por transação

## Phase 3: User Story 1 - Organizações isoladas (P1) 🎯 MVP

**Independent Test**: testes de banco provam que A não vê nem altera B; API devolve `NOT_FOUND` igual para id alheio e inexistente.

- [x] T010 [P] [US1] Testes de banco em `packages/adapters/src/providers/database/postgres/tenancy.db.test.ts` (lista, leitura, alteração, remoção, consulta direta sem filtro, sem contexto, contexto não vaza entre transações, FK composta recusa hierarquia errada)
- [x] T011 [P] [US1] Contrato `packages/contracts/src/tenancy.ts` (contracts/tenancy-api.md) e formatos em `contract-usage.test-d.ts`
- [x] T012 [US1] Programas Effect de anotações em `packages/core/src/tenancy/notes.ts` (listar, criar, alterar, remover, com auditoria)
- [x] T013 [US1] API: contexto do pedido (identidade de dev, workspace, ambiente) e handlers em `apps/api/src/app.ts`; testes de contrato em `apps/api/src/tenancy.test.ts` com portas falsas
- [x] T014 [US1] SDK com cabeçalhos de contexto (`packages/sdk/src/client.ts`)
- [x] T015 [US1] Web: seletor "Entrar como", tela do workspace com anotações (`apps/web/src/routes/workspace.tsx`), status em `/status`, textos nos catálogos

## Phase 4: User Story 2 - Live e test (P1)

- [x] T016 [US2] Casos de ambiente nos testes de banco e de contrato (T010, T013)
- [x] T017 [US2] Alternador live/test sempre visível na barra de contexto (`apps/web/src/context-bar.tsx`)

## Phase 5: User Story 3 - Escolher organização e workspace (P2)

- [x] T018 [US3] `tenancy.context` no core, no provedor e na API, com testes
- [x] T019 [US3] Seletor de organização e workspace só com mais de uma opção, na barra de contexto
- [x] T020 [P] [US3] CLI `wwa contexto` em `apps/cli/src/run.ts` com testes

## Phase 6: User Story 4 - Auditoria (P2)

- [x] T021 [US4] Casos de auditoria nos testes de banco (mesma transação, só inserção, isolada) e `audit.list` no core, provedor e API
- [x] T022 [US4] Aba Auditoria na tela do workspace

## Phase 7: User Story 5 - Ferramenta de quem constrói (P3)

- [x] T023 [US5] Cobertura de RLS com banco real (toda tabela com `organization_id`) no teste de banco e estática no `packages/db` (dentro do `validate`)
- [x] T024 [US5] `pnpm dev` aplica migração e semente quando o banco sobe (`tools/dev/src/dev.ts`); `packages/db/AGENTS.md` com o molde de tabela de negócio e regra `.claude/rules/db.md`

## Phase 8: Polish

- [x] T025 CI: job `banco` com Postgres 16 de serviço rodando migração, semente, testes de banco e e2e com dados (`.github/workflows/ci.yml`)
- [x] T026 Playwright `apps/web/e2e/tenancy.e2e.ts` (Ana e Bruno, live/test, auditoria), pulado sem banco
- [x] T027 Rodar o quickstart, registrar em `specs/002-tenancy/progress.md`, atualizar `features.json` (E1-004) só com verificação real e o `progress.md` da raiz

## Dependencies

Setup → Foundational → US1 → US2 (mesmos arquivos) → US3, US4 (paralelas) → US5 → Polish.

## Parallel Example

T004 e T005; T010 e T011; T020 com T021.

## Implementation Strategy

MVP = Foundational + US1 (isolamento provado no banco e na API). Depois live/test, seletor, auditoria e ferramentas.

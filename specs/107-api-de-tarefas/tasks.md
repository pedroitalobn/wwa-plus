# Tasks: API de tarefas (E2-005)

- [x] T001 Migração `packages/db/migrations/0032_task_requests.sql`; `insertTaskRequest` e `getTaskRequest` na memória e no Postgres
- [x] T002 [US1] [US2] [US3] Núcleo `packages/core/src/tasks/` (criar, continuar, ler, cancelar) e a projeção do diário, com testes
- [x] T003 [US1] Contrato `packages/contracts/src/tasks.ts` e OpenAPI
- [x] T004 [US1] [US4] [US5] HTTP `apps/api/src/tasks.ts` (SSE, espera, retomada, idempotência, arquivos), com testes
- [x] T005 Suíte `tools/conformance` (CLI e biblioteca), rodada nos testes da API e no e2e
- [x] T006 SDK da OpenAI contra a API, em `packages/adapters/src/providers/models/openai/tasks-check.ts`
- [x] T007 Tela "Chaves de API": escopo de tarefas e exemplo; i18n
- [x] T009 Cancelamento que sempre termina: conferência antes de cada passo em `packages/core/src/harness/runner.ts` e migração
  `packages/db/migrations/0033_canceled_runs.sql`, com testes no núcleo e no banco
- [x] T008 `progress.md`, `specs/README.md`, `docs/99`

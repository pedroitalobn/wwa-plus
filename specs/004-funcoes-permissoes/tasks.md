# Tasks: Funções, roles e permissões

**Input**: `specs/004-funcoes-permissoes/` · **Tests**: pedidos (SC-001 a SC-003)

## Phase 1: Foundational

- [x] T001 Core `packages/core/src/authz/`: catálogo de permissões, roles de sistema, `effectivePermissions`, `authorize`, com testes
- [x] T002 Migração `0004_authz.sql`: `roles`, `job_functions`, `job_function_roles`, `function_assignments` (molde), papel `wwa_owner`, funções `SECURITY DEFINER`, políticas `to wwa_app`; semente com Caio (membro comum)
- [x] T003 Provedor Postgres: concessões da pessoa, CRUD com auditoria, diretório de membros; testes de banco (isolamento continua, membros se veem, não membros não)

## Phase 2: US1 + US2 (P1) 🎯

- [x] T004 Programas de gestão no core (roles, funções, atribuições, membros) com as regras de borda da spec
- [x] T005 Contrato `authz.*`, `roles.*`, `functions.*`, `assignments.*`, `members.list`; toda rota declara a permissão; teste do roteador
- [x] T006 Permissões aplicadas nas rotas existentes (notas, auditoria, web, proxies, política de 2FA)
- [ ] T007 Tela "Acessos" e telas existentes escondendo o que a pessoa não pode; `wwa permissoes`
- [ ] T008 e2e: Supervisor no Atendimento vê auditoria, no E-commerce não; membro comum não vê Acessos

## Phase 3: Polish

- [ ] T009 `progress.md` da spec, `features.json` (E1-006) só com verificação real

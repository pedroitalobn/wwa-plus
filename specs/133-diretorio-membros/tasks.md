# Tasks: Diretório de membros, times e departamentos (E1)

**Input**: `specs/133-diretorio-membros/` · **Tests**: pedidos (SC-001 a SC-003)

## Phase 1: Foundational

- [x] T001 Catálogo: permissões `teams.manage` e `visibility.all` (dona e Admin), textos nos três idiomas
- [x] T002 Migração `0005_directory.sql`: `members`, `departments`, `teams`, `team_memberships`, gatilhos (diretório ↔ membresia, ciclo), `visibility_rule`, `wwa_sees_author`, política de `notes`; semente com Duda
- [x] T003 Core `packages/core/src/directory/`: tipos, porta, programas com as regras de borda; `sees_all` no contexto do tenant; memória com a régua

## Phase 2: US1 + US2 (P1) 🎯

- [x] T004 Provedor Postgres e testes de banco (régua pelo RLS, ciclo, líder pessoa, agente com responsável, isolamento)
- [ ] T005 Contrato `directory.*`, `departments.*`, `teams.*`, `memberships.*`, `organizations.setVisibilityRule`; `ROUTE_ACCESS` e teste do roteador
- [ ] T006 Tela Acessos: "Departamentos e times" (árvore, criar, colocar pessoas, líder) só com `teams.manage`
- [ ] T007 e2e: Duda não vê a anotação do Caio; no mesmo time vê; fora do time, some

## Phase 3: Polish

- [ ] T008 `progress.md` da spec, `features.json` (E1-007) só com verificação real

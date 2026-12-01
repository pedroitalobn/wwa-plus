# Tasks: Governor e Supervisor (E3-004)

- [x] T001 Migração `packages/db/migrations/0011_governor.sql`: `budget_micros`, `spent_micros`, `escalation`, estado `escalated`; funções
  do trabalhador (claim com teto, append somando custo, finish com escalada)
- [x] T002 Core `harness/`: preços no catálogo (`pricing.ts`), kernel com `escalate` (teto e resultado repetido), runner gravando uso e
  custo, ferramenta `check` e modelo simulado com conferências; memória; testes do kernel
- [x] T003 Postgres: fila e tenant com teto, gasto e escalada; testes de banco (gasto pelo banco, escalada, retomada decide igual)
- [x] T004 Contrato `runs.start` com teto em dólares e `runs.*` com gasto e escalada; testes da API
- [x] T005 Tela "Agentes": teto, gasto e explicação da escalada; e2e (repetição e teto)
- [x] T006 `progress.md`, `features.json` (E3-004) só com verificação real

# Tasks: Portões pelo preço de desfazer e recibos assinados (E3-003)

- [x] T001 Migração `packages/db/migrations/0012_approvals.sql`: `run_approvals`, estado `awaiting_approval`, `wwa_run_request_approval`,
  gatilho da decisão, auditoria do recibo, cancelar aguardando
- [x] T002 Core `harness/`: `undo` nas ferramentas, kernel com portão e recibo, `receipts.ts` (Ed25519), `send_email` simulada, modelo
  simulado pedindo e-mail; memória; testes
- [x] T003 Postgres: fila (`requestApproval`) e tenant (`listApprovals`, `decideApproval`); trabalhador com a chave; testes de banco
- [x] T004 Contrato `approvals.list`/`approvals.decide` e `runs.get` com recibos; testes da API
- [x] T005 Tela "Agentes": pedido com Aprovar e Recusar, recibo; auditoria; e2e
- [x] T006 `progress.md`, `features.json` (E3-003) só com verificação real

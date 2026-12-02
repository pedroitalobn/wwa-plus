# Tasks: Planos, cobrança e créditos (E2-001)

**Input**: `specs/005-planos-creditos/` · **Tests**: pedidos (SC-001 a SC-003)

## Phase 1: Foundational

- [x] T001 Permissão `billing.manage` (dona, Admin, Faturamento) e textos nos três idiomas
- [x] T002 Migração `0006_billing.sql`: `plans` semeado, `billing_accounts`, `credit_ledger` (só inserção, idempotência), contas Free para as organizações existentes
- [x] T003 Core `packages/core/src/billing/`: tarifas, saldo do ciclo, renovação, cobrança de créditos, assinatura e confirmação pela porta `PaymentProvider`; memória

## Phase 2: US1–US3 (P1) 🎯

- [x] T004 Provedor Postgres de cobrança e testes de banco
- [x] T005 Adaptadores de pagamento: Stripe (REST, webhook assinado) com testes contra respostas gravadas; simulado (fora de produção)
- [x] T006 Contrato `billing.*`, rota de webhook, `ROUTE_ACCESS`; raspagem debita créditos e recusa sem saldo (`CREDITS_EXHAUSTED`)
- [x] T007 Tela "Cobrança" (plano, créditos, ledger, assinar) e checkout simulado; e2e com o provedor simulado
- [ ] T008 Verificação com a Stripe em modo de teste (depende da chave, `docs/99` #14)

## Phase 3: Polish

- [ ] T009 `progress.md` da spec, `features.json` (E2-001) só com verificação real

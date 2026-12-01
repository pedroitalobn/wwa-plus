# Tasks: API pública (E2-004)

## Phase 1: Foundational

- [x] T001 Permissão `api_keys.manage`; migração `0007_api_keys.sql` (`api_keys`, `idempotency_records`, busca por hash)
- [x] T002 Core: identidade com escopo e fixação; `authorize` com interseção; programas de chaves (criar com segredo, listar, revogar); idempotência
- [x] T003 Provedor Postgres e memória; testes de banco

## Phase 2: US1–US3 (P1) 🎯

- [x] T004 Contrato `apiKeys.*` (RPC) e `publicContract` com rotas `/v1`; `OpenAPIHandler`, `/v1/openapi.json`, `WWA-Version`, `Idempotency-Key`
- [x] T005 Tela "Chaves de API"; e2e dos três passos

## Phase 3: Webhooks assinados (a feature E2-004 promete)

- [ ] T007 Webhooks de saída: endpoints por workspace e ambiente (URL, eventos, segredo no cofre), envio com `WWA-Signature`
  (HMAC-SHA256 com carimbo de tempo), novas tentativas com espera crescente, registro de entregas e reenvio manual; guarda SSRF no destino
- [ ] T008 Tela dos webhooks na tela de API e teste ponta a ponta com um receptor local

## Phase 4: Polish

- [ ] T006 `progress.md`, `features.json` (E2-004) só com verificação real

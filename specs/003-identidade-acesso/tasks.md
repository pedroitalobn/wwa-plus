# Tasks: Identidade e acesso (auth próprio)

**Input**: `specs/003-identidade-acesso/` · **Tests**: pedidos (SC-001 a SC-004)

## Phase 1: Setup

- [ ] T001 Dependências travadas (`better-auth`, `@better-auth/passkey` nos adaptadores; `@simplewebauthn/browser` no SDK); better-auth na lista de fornecedores de `tools/harness/src/boundaries.ts`
- [ ] T002 Variáveis `AUTH_DATABASE_URL`, `WWA_AUTH_SECRET` (gerada), `WWA_PUBLIC_URL`, `GOOGLE_*`, `MICROSOFT_*` em `tools/dev/src/env.ts`

## Phase 2: Foundational

- [x] T003 Migração `0003_auth.sql`: colunas novas em `users`, tabelas de auth, papel `wwa_auth` com política em `users`, `organizations.require_two_factor`, `organization_members.role`, `security_events`, `organization_audit_log`; semente com donos
- [x] T004 Core `packages/core/src/identity/`: `IdentityResolver` por cabeçalhos, `EmailSender`, `TwoFactorRequired`, `resolveTenant` com política de 2FA; ajustar spec 002 (resolver, testes)
- [ ] T005 Provedor `auth/better-auth`: instância (e-mail e senha com confirmação, two-factor, passkey, Google e Microsoft opcionais, limites), resolver de sessão, ganchos de auditoria; `email/dev-outbox`
- [ ] T006 `db:migrate` garante o login do serviço de auth fora de produção

## Phase 3: US1 - Conta por e-mail (P1) 🎯

- [ ] T007 [US1] API monta `/api/auth/*`; `dev.emails` (caixa de saída, só fora de produção); testes com Postgres real (cadastro, confirmação, login, mensagem igual para e-mail inexistente)
- [ ] T008 [US1] Cliente de auth no SDK e telas de entrar, criar conta e confirmar e-mail; a sessão substitui o "Entrar como" quando existe

## Phase 4: US2 - Passkey, Google, Microsoft (P1)

- [ ] T009 [US2] Passkey: registrar e entrar (SDK com `@simplewebauthn/browser`), lista na tela de segurança
- [ ] T010 [US2] Botões de Google e Microsoft só quando configurados (`auth.providers` no contrato)

## Phase 5: US3 - 2FA (P1)

- [ ] T011 [US3] Ligar e desligar 2FA (TOTP com URI e segredo, códigos de recuperação), segundo fator no login
- [ ] T012 [US3] Política da organização (`organizations.setRequireTwoFactor`, só `owner`), `TWO_FACTOR_REQUIRED` na API e na tela

## Phase 6: US4 - Sessões (P2)

- [ ] T013 [US4] Listar e revogar sessões na tela de segurança

## Phase 7: Polish

- [ ] T014 `wwa eu` na CLI; e2e (conta, confirmação, passkey virtual, 2FA obrigatório); CI
- [ ] T015 Quickstart, `progress.md` da spec, `docs/99` (apps OAuth e provedor de e-mail), `features.json` (E1-005) só com verificação real

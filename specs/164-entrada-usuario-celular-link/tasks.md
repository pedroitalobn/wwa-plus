# Tasks: Entrada por usuário, celular e link

**Input**: `specs/164-entrada-usuario-celular-link/` · **Tests**: pedidos (SC-001 a SC-004)

## Phase 1: Foundational

- [x] T001 Migração `packages/db/migrations/0030_sign_in_options.sql`: colunas, índices únicos, formato, nomes para contas existentes, `select` de `users` para `wwa_app` sem `phone_number`
- [x] T002 Porta `PhoneCodeSender` e `AuthProviders.phone` em `packages/core/src/identity/index.ts`
- [x] T003 Sugestão de nome de usuário (feita no banco, `wwa_suggest_username` e gatilho `users_username` na 0030, para valer em toda inserção: cadastro, semente e super admin), com testes em `apps/api/src/sign-in-options.db.test.ts`

## Phase 2: US1 - Nome de usuário (P1)

- [x] T004 [US1] Plugin `username` e gancho de criação em `packages/adapters/src/providers/auth/better-auth/index.ts`; `username.changed` na auditoria
- [x] T005 [US1] SDK `signIn` por e-mail ou nome de usuário, `isUsernameAvailable`, `updateUsername` em `packages/sdk/src/auth.ts`
- [x] T006 [US1] Campo único na tela de entrar e nome de usuário na tela de Segurança

## Phase 3: US2 - Link no e-mail (P1)

- [x] T007 [US2] Plugin `magic-link` sem cadastro, 10 minutos, mensagem para quem tem 2FA; e-mails em `apps/api/src/emails.ts`
- [x] T008 [US2] Modo "link no e-mail" na tela de entrar

## Phase 4: US3 - Esqueci a senha (P1)

- [x] T009 [US3] `sendResetPassword` com `revokeSessionsOnPasswordReset`, `password.reset` na auditoria
- [x] T010 [US3] Modo "esqueci a senha" e tela `apps/web/src/routes/reset-password.tsx`

## Phase 5: US4 - Celular (P2)

- [x] T011 [US4] Plugin `phone-number` com validação E.164, 3 tentativas, envio só para celular com conta ou sessão, mensagem para quem tem 2FA
- [x] T012 [US4] Porta de desenvolvimento pela caixa de saída; `auth.providers.phone` no contrato e na API
- [x] T013 [US4] Cadastro do celular na tela de Segurança e modo "celular" na tela de entrar

## Phase 6: US5 - Super admin (P3)

- [x] T014 [US5] `WWA_SUPER_ADMIN_USERNAME` em `super-admin.ts`, `apps/api/src/db.ts`, `compose.prod.yaml`, `.env.production.example`

## Phase 7: Polish

- [x] T015 Limites por minuto nos caminhos novos; testes com Postgres real em `apps/api/src/auth.db.test.ts`
- [x] T016 e2e com os quatro caminhos; `progress.md`; `features.json` (E1-008) só com verificação real; `docs/99` #23

## Phase 8: Canal de produção (US4, decidido em 2026-12-09: WhatsApp pela Uniq)

- [x] T017 [US4] Adaptador `packages/adapters/src/providers/phone/uniq-whatsapp/index.ts`: modelo de Autenticação pela API pública da Uniq (`POST /v1/channels/{canal}/waba/messages`, cabeçalho `apikey`), código no corpo e no botão, idioma aprovado da pessoa, novas tentativas em 429 e 5xx; testes com servidor local
- [x] T018 [US4] `PhoneMessage.locale`; ligação por `WWA_UNIQ_*` em `apps/api/src/main.ts`, `compose.prod.yaml`, `.env.production.example` e `docs/deploy-dokploy.md`
- [ ] T019 [US4] Envio real pelo canal de produção da Uniq (chave, canal e modelo aprovado nos segredos do Dokploy) e E1-009 em `features.json`


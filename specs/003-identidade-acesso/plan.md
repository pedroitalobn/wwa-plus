# Implementation Plan: Identidade e acesso (auth próprio)

**Branch**: `003-identidade-acesso` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

## Summary

Better Auth 1.7.25 (MIT) self-hosted, com os plugins `two-factor` e `@better-auth/passkey`, montado na API em `/api/auth/*` e
implementado só em `packages/adapters/src/providers/auth/better-auth/` (o pacote entra na lista de fornecedores do `check:boundaries`).
Tabelas de auth nas nossas migrações SQL, com nomes e colunas mapeados (`users`, `sessions`, `accounts`, `verifications`, `two_factors`,
`passkeys`) e IDs UUID. O serviço de auth conecta com um login próprio (papel `wwa_auth`); a API de negócio segue com `wwa_app`. A porta
`IdentityResolver` passa a receber os cabeçalhos do pedido: sessão primeiro, identidade de desenvolvimento depois (fora de produção).
`resolveTenant` recusa com `TwoFactorRequired` quando a organização exige 2FA e a pessoa não tem. E-mails pela porta `EmailSender` (caixa de
saída local em desenvolvimento). No web, um cliente de auth próprio no `@wwa/sdk` (HTTP do Better Auth + `@simplewebauthn/browser`).

## Technical Context

**Dependencies**: `better-auth` 1.7.25, `@better-auth/passkey` 1.7.25 (adaptadores); `@simplewebauthn/browser` (SDK, passkey no
navegador). Versões publicadas há mais de duas semanas.

**Storage**: Postgres; migração `0003_auth.sql`; papel `wwa_auth` com política própria em `users` e privilégios só nas tabelas de auth.

**Testing**: Vitest (core, adaptadores com Postgres real, API com Better Auth em memória de banco real), Playwright com autenticador
WebAuthn virtual (CDP) para passkey e TOTP calculado no teste.

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| IV · Agnóstico | Porta de auth no core; Better Auth só no provedor (`check:boundaries`) | ✅ |
| V · Multi-tenant | Isolamento da spec 002 intacto; 2FA obrigatório no ponto único `resolveTenant`; papel de auth separado | ✅ |
| V · Auditoria | Eventos de segurança e política da organização auditados | ✅ |
| X · Global | E-mails e telas em pt-BR, en e es | ✅ |
| XIV · Simplicidade | Biblioteca auditada em vez de auth próprio do zero (ADR 023) | ✅ |

## Estrutura

```text
packages/db/migrations/0003_auth.sql          # auth tables, wwa_auth, require_two_factor, papel owner, security_events
packages/core/src/identity/                   # portas IdentityResolver (por cabeçalhos), EmailSender, erros, política de 2FA
packages/adapters/src/providers/auth/better-auth/   # instância Better Auth, resolver de sessão, ganchos de auditoria
packages/adapters/src/providers/email/dev-outbox/   # caixa de saída de desenvolvimento
packages/sdk/src/auth.ts                      # cliente de auth do navegador (HTTP + WebAuthn)
apps/api, apps/web, apps/cli                  # montagem, telas, `wwa eu`
```

## Portões

| Portão | Comando |
|---|---|
| Tudo | `pnpm validate` (inclui `check:boundaries` com better-auth na lista de fornecedores) |
| Banco | `WWA_TEST_DATABASE_URL=... pnpm --filter @wwa/adapters test` (cadastro, confirmação, login, 2FA, sessão contra Postgres) |
| Ponta a ponta | `pnpm e2e` (criar conta, confirmar, entrar, passkey virtual, 2FA obrigatório) |

## Armadilhas

- O Better Auth gera IDs próprios por padrão: `advanced.database.generateId: "uuid"` para casar com `users.id uuid`.
- `users` tem RLS `FORCE` com a política `users_self`; o papel `wwa_auth` precisa de política própria, senão o login não acha ninguém.
- Cookies entre `localhost:5310` (web) e a API: o Vite repassa `/api/auth` como já repassa `/rpc`, então tudo é mesma origem.
- Google e Microsoft só são registrados quando as variáveis existem; sem elas, a tela não mostra os botões.

## Nota de confiança

**6/10**: fluxo de passkey ponta a ponta com autenticador virtual e o encaixe de RLS com o papel de auth são os riscos.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Regra "owner da organização" antes do `authz.can()` | 2FA obrigatório precisa de quem pode mudar a política | `authz` é a spec 004; o papel `owner` vira um role de sistema lá |

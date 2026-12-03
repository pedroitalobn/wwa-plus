# Implementation Plan: Entrada por usuário, celular e link

**Branch**: `164-entrada-usuario-celular-link` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

## Summary

Plugins oficiais do Better Auth 1.7.25 (`username`, `magic-link`, `phone-number`) no provedor `auth/better-auth`, com colunas novas em
`users` (migração `0030_sign_in_options.sql`), geração do nome de usuário no cadastro por gancho do banco, `sendResetPassword` com
`revokeSessionsOnPasswordReset`, guarda que troca link e código por uma mensagem explicativa para quem tem 2FA, porta `PhoneCodeSender` no
core com a caixa de saída de desenvolvimento como implementação local, e as telas de entrar, `/reset-password` e Segurança.

## Technical Context

**Language/Version**: TypeScript 7 / Node 22.18

**Primary Dependencies**: Better Auth 1.7.25 (MIT, já instalado); nenhuma dependência nova

**Storage**: Postgres; `users.username`, `display_username`, `phone_number`, `phone_number_verified`; códigos e links em `verifications`

**Testing**: Vitest (geração do nome de usuário, validação de celular, mensagens); testes com Postgres real do serviço de auth (cada
caminho de entrada, 2FA bloqueando link e código, troca de senha encerrando sessões, nada enviado para celular sem conta); e2e Playwright

**Constraints**: nenhuma enumeração de conta nas respostas; o número de celular fora do alcance de `wwa_app`

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| I · Pronto antes de configurável | Usuário, link e troca de senha funcionam sem configuração; celular aparece quando há canal | ✅ |
| II · Todas as superfícies | Mesma SPA no web e no desktop; a CLI continua mostrando quem está logado | ✅ |
| IV · Agnóstico | Plugins só no provedor; porta `PhoneCodeSender` no core | ✅ |
| V · Multi-tenant | Auth fica no papel `wwa_auth`; `wwa_app` perde leitura do celular | ✅ |
| X · Global | Textos nos três catálogos; celular em formato internacional | ✅ |
| XIV · Simplicidade | Só plugins oficiais e um gancho; nada de fluxo próprio de token | ✅ |

## Project Structure

```text
packages/db/migrations/0030_sign_in_options.sql
packages/core/src/identity/index.ts                       # porta PhoneCodeSender, AuthProviders.phone
packages/adapters/src/providers/auth/better-auth/
├── index.ts                                              # plugins, ganchos, guardas de 2FA, limites
├── username.ts (+ test)                                  # sugestão de nome de usuário
└── super-admin.ts                                        # WWA_SUPER_ADMIN_USERNAME
apps/api/src/{emails.ts,main.ts,db.ts,app.ts}             # mensagens, porta de celular de desenvolvimento, providers.phone
packages/contracts/src/auth.ts                            # providers.phone
packages/sdk/src/auth.ts                                  # signIn por usuário, link, celular, troca de senha, updateUser
apps/web/src/routes/{sign-in,reset-password,security}.tsx
```

## Decisões

- **Link e código não pulam o 2FA**: o plugin de 2FA só intercepta `/sign-in/email`, `/sign-in/username` e `/sign-in/phone-number`.
  Para quem tem 2FA, o envio do link e do código vira uma mensagem que orienta entrar com senha e código.
- **Código só para celular com conta**: o envio checa se há conta com o celular confirmado (ou sessão, no cadastro do celular); sem isso não
  manda nada e responde igual.
- **Sem cadastro por celular**: `signUpOnVerification` desligado; toda conta tem e-mail confirmado.

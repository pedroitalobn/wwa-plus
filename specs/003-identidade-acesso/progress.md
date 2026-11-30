# Progresso da spec 003 · Identidade e acesso

## Feito (T001–T014)
- Better Auth 1.7.25 (MIT) + plugin de passkey, só em `packages/adapters/src/providers/auth/better-auth/` (na lista de fornecedores).
- Migração `0003_auth.sql`: tabelas de auth com nomes nossos e IDs UUID, papel `wwa_auth` (a API de negócio não lê tabelas de auth),
  `require_two_factor` e papel `owner` na organização, auditoria da organização e eventos de segurança.
- Core: `IdentityResolver` por cabeçalhos (sessão antes da identidade de dev, que só existe fora de produção), `resolveTenant` com 2FA
  obrigatório, `setRequireTwoFactor` só para a dona; porta `EmailSender` e caixa de saída de desenvolvimento.
- Cadastro com confirmação obrigatória, e-mail no idioma do pedido, senha (mínimo 10), TOTP com códigos de recuperação, passkey, Google e
  Microsoft quando configurados, cookies `HttpOnly`/`SameSite=Lax`/`Secure` fora do desenvolvimento, limite de login por IP de cliente.
- Telas `/entrar` e `/seguranca`, nome e Sair na moldura, `wwa eu` na CLI.

## Verificação
| E1-005 · passo | Resultado |
|---|---|
| Criar conta por e-mail e confirmar | ✅ API com Postgres real (recusa antes de confirmar, confirma, entra) e e2e no navegador |
| Entrar com passkey | ✅ e2e com autenticador WebAuthn virtual do Chromium |
| Entrar com Google | ⏳ **bloqueado**: precisa do app OAuth do Google (`docs/99` #11); o botão só aparece quando configurado |
| 2FA obrigatório na organização e pedido no próximo login | ✅ API com Postgres real (TWO_FACTOR_REQUIRED para quem não tem 2FA; com 2FA ligado o login pede o código) e e2e do pedido do código |

Outros: mesma resposta para senha errada e e-mail inexistente; sexta tentativa de login no minuto recusada, por IP; senha e segredo TOTP
nunca em claro; a aplicação não lê tabelas de auth; só a dona muda a política (nem pelo banco um membro consegue). A spec 004 trocou essa regra pela permissão `organization.security`.

## Achados
- O limitador do Better Auth é por processo e por IP: sem um cabeçalho de IP confiável todos dividiriam o mesmo limite (risco de negar
  login a todos). Agora o cabeçalho é configurável (`WWA_CLIENT_IP_HEADER`), e o Vite repassa `x-forwarded-for` em desenvolvimento.
- Em produção a API não sobe sem o provedor de e-mail (`docs/99` #12): falhar cedo em vez de aceitar contas que nunca seriam confirmadas.

## Falta
- `docs/99` #11 (apps OAuth do Google e da Microsoft) para verificar o passo do Google e marcar a E1-005.
- `docs/99` #12 (provedor de e-mail de produção).

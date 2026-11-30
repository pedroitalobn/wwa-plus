# Feature Specification: Identidade e acesso (auth próprio)

**Feature Branch**: `003-identidade-acesso` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: backlog 003; feature E1-005; doc 06 §F2; ADR 023 (auth próprio sobre Better Auth self-hosted, nunca criptografia própria).

## Contexto

A spec 002 deixou o isolamento pronto com uma identidade de desenvolvimento. Esta spec traz a identidade de verdade: conta por e-mail
com confirmação, login com senha, Google, Microsoft e passkey, sessões seguras e verificação em duas etapas (2FA) que a organização pode
tornar obrigatória. A sessão passa a ser a fonte da identidade da porta `IdentityResolver`; o isolamento da spec 002 não muda.
Funções, roles e `authz.can()` são da spec 004.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Criar conta e entrar com e-mail (Priority: P1)

Uma pessoa cria a conta com nome, e-mail e senha, recebe o e-mail de confirmação, confirma e entra. Sem confirmar, não entra.

**Independent Test**: criar conta, tentar entrar antes de confirmar (recusa com aviso), abrir o link do e-mail, entrar e ver o próprio
nome; sair e conferir que a sessão acabou.

**Acceptance Scenarios**:

1. **Given** um e-mail novo, **When** a pessoa cria a conta, **Then** recebe um e-mail com link de confirmação no idioma dela.
2. **Given** a conta não confirmada, **When** tenta entrar, **Then** é recusada com "confirme seu e-mail" e opção de reenviar.
3. **Given** a conta confirmada, **When** entra com a senha certa, **Then** recebe uma sessão (cookie `HttpOnly`, `Secure` fora do
   desenvolvimento, `SameSite=Lax`) e a API reconhece a pessoa.
4. **Given** senha errada ou e-mail inexistente, **Then** a mensagem é a mesma ("e-mail ou senha incorretos").
5. **Given** muitas tentativas seguidas, **Then** o login é limitado por tempo.

---

### User Story 2 - Entrar com passkey, Google ou Microsoft (Priority: P1)

Depois de entrar, a pessoa registra uma passkey (biometria ou chave de segurança) e passa a entrar só com ela. Se a instalação tiver Google
ou Microsoft configurados, os botões aparecem e o login cria ou liga a conta pelo e-mail verificado do provedor.

**Independent Test**: registrar uma passkey num autenticador virtual, sair e entrar com ela; com credenciais de teste do Google, entrar
pelo Google.

**Acceptance Scenarios**:

1. **Given** uma pessoa logada, **When** registra uma passkey, **Then** ela aparece na lista de passkeys com nome e data.
2. **Given** uma passkey registrada, **When** escolhe "entrar com passkey", **Then** entra sem senha.
3. **Given** Google ou Microsoft configurados, **When** a pessoa entra pelo provedor, **Then** a conta é criada ou ligada à existente com o
   mesmo e-mail verificado; sem configuração, os botões não aparecem.

---

### User Story 3 - 2FA e 2FA obrigatório na organização (Priority: P1)

A pessoa liga o 2FA por aplicativo autenticador (TOTP) com códigos de recuperação. Quem administra a organização liga "2FA obrigatório";
a partir daí, membros sem 2FA são levados a configurar antes de acessar os workspaces dela, e o login de quem tem 2FA pede o código.

**Independent Test**: ligar 2FA, sair, entrar e ver o pedido do código; ligar o 2FA obrigatório numa organização e ver um membro sem 2FA
ser levado à configuração.

**Acceptance Scenarios**:

1. **Given** 2FA ligado, **When** a pessoa entra com senha, **Then** a sessão só nasce depois do código TOTP (ou de um código de
   recuperação, que vale uma vez).
2. **Given** a organização com 2FA obrigatório, **When** um membro sem 2FA tenta abrir um workspace dela, **Then** a API recusa com
   `TWO_FACTOR_REQUIRED` e a tela leva à configuração do 2FA; depois de configurar, o acesso volta.
3. **Given** uma pessoa que não administra a organização, **When** tenta mudar a política, **Then** é recusada.

---

### User Story 4 - Sessões (Priority: P2)

A pessoa vê as sessões abertas (aparelho, último uso) e encerra qualquer uma, ou todas as outras.

**Independent Test**: entrar em dois navegadores, encerrar a sessão do outro e ver o segundo navegador pedir login.

### Edge Cases

- E-mail com maiúsculas: normalizado em minúsculas; um e-mail, uma conta.
- Link de confirmação vencido ou já usado: recusa com opção de reenviar.
- Identidade de desenvolvimento: continua existindo só fora de produção, ao lado da sessão, para testes e semente.
- Usuário removido da organização: a próxima requisição dele não alcança mais os workspaces dela (spec 002, membresia).
- Provedor OAuth que não devolve e-mail verificado: não liga a uma conta existente.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Auth MUST ser feito com Better Auth (MIT) self-hosted, atrás de uma porta no core e implementado em
  `packages/adapters/src/providers/auth/better-auth/` (ADR 023, art. IV); nenhuma criptografia própria.
- **FR-002**: Tabelas de auth MUST viver nas migrações SQL do repositório (`users` ampliada, `sessions`, `accounts`, `verifications`,
  `two_factors`, `passkeys`), com o serviço de auth acessando por um papel próprio (`wwa_auth`) e a API de negócio sem acesso a segredos de
  auth.
- **FR-003**: Cadastro por e-mail MUST exigir confirmação antes do primeiro login; o envio passa pela porta `EmailSender` (em
  desenvolvimento, uma caixa de saída local consultável; em produção, o provedor escolhido em `docs/99`).
- **FR-004**: Login MUST aceitar senha, passkey (WebAuthn) e, quando configurados, Google e Microsoft; mensagens de falha não revelam se
  o e-mail existe; tentativas limitadas por tempo.
- **FR-005**: Sessões MUST usar cookie `HttpOnly`, `SameSite=Lax`, `Secure` fora do desenvolvimento, com listagem e revogação.
- **FR-006**: 2FA TOTP MUST ter códigos de recuperação de uso único; com 2FA ligado, o login só termina depois do segundo fator.
- **FR-007**: A organização MUST poder exigir 2FA; a resolução de tenant (`resolveTenant`) MUST recusar com `TWO_FACTOR_REQUIRED` quem não
  tem 2FA, e só administradores da organização mudam a política (papel `owner` em `organization_members`, até a spec 004).
- **FR-008**: A sessão MUST alimentar a porta `IdentityResolver`; a identidade de desenvolvimento continua só fora de produção.
- **FR-009**: Web e desktop MUST ter telas de entrar, criar conta, confirmar e-mail, segundo fator, segurança (passkeys, 2FA, sessões) e a
  política da organização; textos em pt-BR, en e es; a CLI mostra quem está logado.
- **FR-010**: Toda mudança de segurança (2FA ligado ou desligado, passkey adicionada ou removida, política da organização) MUST ir para a
  auditoria.

## Success Criteria *(mandatory)*

- **SC-001**: Uma pessoa vai de "criar conta" a "logada" (com confirmação) em menos de 1 minuto.
- **SC-002**: 100% das tentativas de acesso a workspace de organização com 2FA obrigatório, por quem não tem 2FA, são recusadas.
- **SC-003**: Nenhuma senha, segredo TOTP ou token de sessão aparece em log, resposta de API (fora do próprio cookie) ou tabela de negócio.
- **SC-004**: Login com passkey funciona num autenticador virtual no teste ponta a ponta.

## Assumptions

- Google e Microsoft exigem apps OAuth criados pelo dono do produto (ID e segredo do cliente): o código fica pronto e é verificado com as
  credenciais quando existirem (`docs/99`).
- Provedor de e-mail de produção é decisão pendente (`docs/99`); a porta permite trocar sem mexer no resto.
- SSO corporativo (SAML/OIDC) e SCIM são da spec 028.

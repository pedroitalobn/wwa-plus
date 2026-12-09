# Feature Specification: Entrada por usuário, celular e link

**Feature Branch**: `164-entrada-usuario-celular-link` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-03

**Status**: Draft

**Input**: pedido do dono do produto ("todo user deve poder logar com e-mail, celular ou user name: celular com o OTP, user name e senha ou
e-mail e senha e também por link no e-mail"); doc 43 §3 (o mesmo modo de entrar da Uniq, por comportamento); spec 003.

## Contexto

A spec 003 entregou conta por e-mail com confirmação, senha, passkey, Google, Microsoft, 2FA e sessões. Faltam os outros jeitos de entrar
que as pessoas já usam na Uniq: **nome de usuário**, **celular com código** e **link no e-mail**, além de **esqueci a senha**. Tudo continua
sobre o Better Auth (ADR 023), com os plugins oficiais `username`, `magic-link` e `phone-number`, sem criptografia própria.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nome de usuário (Priority: P1)

Toda pessoa tem um nome de usuário único, criado no cadastro a partir do nome ou do e-mail, que ela pode trocar na tela de Segurança. No
login, um campo só aceita e-mail ou nome de usuário, com a senha.

**Independent Test**: criar conta, ver o nome de usuário gerado, trocar por outro livre, sair e entrar com ele e a senha.

**Acceptance Scenarios**:

1. **Given** uma conta nova, **Then** ela já tem um nome de usuário (3 a 30 caracteres: letras minúsculas, números, `_` e `.`), único.
2. **Given** a tela de Segurança, **When** a pessoa escolhe um nome livre, **Then** ele passa a valer; um nome em uso é recusado.
3. **Given** a tela de entrar, **When** a pessoa digita o nome de usuário e a senha, **Then** entra (com o segundo fator se tiver 2FA).
4. **Given** nome de usuário ou senha errados, **Then** a mensagem é a mesma do e-mail ("dados de acesso incorretos").

---

### User Story 2 - Link no e-mail (Priority: P1)

Na tela de entrar, a pessoa pede um link de acesso e entra clicando no e-mail, sem senha.

**Independent Test**: pedir o link, abrir o e-mail da caixa de saída de desenvolvimento e cair logado no app.

**Acceptance Scenarios**:

1. **Given** um e-mail com conta, **When** a pessoa pede o link, **Then** recebe um link de uso único que vale 10 minutos.
2. **Given** um e-mail sem conta, **Then** a tela responde igual e nenhuma conta é criada (cadastro continua pela tela de criar conta).
3. **Given** uma conta com 2FA, **Then** o e-mail não traz link: explica que ela entra com senha e código (o link pularia o segundo fator).

---

### User Story 3 - Esqueci a senha (Priority: P1)

A pessoa pede a troca da senha, recebe um link, define a nova senha e todas as sessões abertas são encerradas.

**Independent Test**: pedir a troca, abrir o link, definir a senha nova, ver a sessão de outro navegador cair e entrar com a nova.

**Acceptance Scenarios**:

1. **Given** um e-mail ou nome de usuário com conta, **When** pede a troca, **Then** recebe o link (vale 1 hora, uma vez).
2. **Given** um e-mail sem conta, **Then** a tela responde igual.
3. **Given** a senha trocada pelo link, **Then** todas as sessões da pessoa são encerradas e o evento vai para a auditoria de segurança.

---

### User Story 4 - Celular com código (Priority: P2)

A pessoa cadastra o celular na tela de Segurança (confirmando com um código) e passa a poder entrar digitando o celular e o código que
recebe.

**Independent Test**: cadastrar o celular, sair, entrar pelo celular com o código da caixa de saída de desenvolvimento.

**Acceptance Scenarios**:

1. **Given** a tela de Segurança, **When** a pessoa informa o celular (formato internacional, `+5511999990000`) e o código recebido,
   **Then** o celular fica confirmado e ligado à conta; um celular já usado por outra conta é recusado.
2. **Given** um celular confirmado, **When** a pessoa pede o código na tela de entrar e digita, **Then** entra.
3. **Given** um celular sem conta, **Then** a tela responde igual e nenhuma mensagem é enviada (sem custo nem abuso).
4. **Given** uma conta com 2FA, **Then** não sai código de entrada: a mensagem orienta entrar com senha e código.
5. **Given** a instalação sem canal de envio configurado, **Then** a opção de celular não aparece.

---

### User Story 5 - Super admin com nome de usuário (Priority: P3)

O super admin definido pelo ambiente (`WWA_SUPER_ADMIN_*`) ganha também `WWA_SUPER_ADMIN_USERNAME`, aplicado a cada deploy.

### Edge Cases

- Nome de usuário com maiúsculas: normalizado em minúsculas; acentos e espaços somem na sugestão.
- Nomes iguais no cadastro: o segundo ganha um sufixo curto.
- Muitos pedidos de link, código ou troca de senha: limitados por minuto e por IP.
- Código de celular errado: 3 tentativas por código; depois é preciso pedir outro.
- Contas que já existiam: recebem nome de usuário na migração.
- O número de celular não é visível para a API de negócio (papel `wwa_app`), só para o serviço de auth e a própria pessoa.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Os plugins `username`, `magic-link` e `phone-number` do Better Auth MUST ficar no provedor `auth/better-auth`; nada no core.
- **FR-002**: `users` MUST ganhar `username` (único, `^[a-z0-9_.]{3,30}$`), `display_username`, `phone_number` (único, E.164) e
  `phone_number_verified`; contas existentes ganham nome de usuário na migração; `wwa_app` deixa de ler `phone_number`.
- **FR-003**: O cadastro MUST gerar o nome de usuário quando ele não vier, a partir do nome (ou do e-mail), sem acento, com sufixo se preciso.
- **FR-004**: Link no e-mail e código por celular MUST NOT criar conta nem pular o 2FA; para quem tem 2FA, a mensagem explica o caminho certo.
- **FR-005**: A troca de senha pelo link MUST encerrar todas as sessões da pessoa e gravar `password.reset` em `security_events`.
- **FR-006**: O envio do código passa por uma porta `PhoneCodeSender` no core; em desenvolvimento, a caixa de saída local guarda a
  mensagem; em produção, o canal é o WhatsApp oficial de um canal da Uniq, pelo modelo de Autenticação aprovado pela Meta (decidido em 2026-12-09, `docs/99` #23) e, sem ele configurado, a opção de celular fica oculta
  (`auth.providers.phone = false`).
- **FR-007**: Pedidos de link, código e troca de senha e as entradas por nome de usuário e por código MUST ter limite por minuto e por IP.
- **FR-008**: A tela de entrar MUST ter um campo único para e-mail ou nome de usuário, os modos "link no e-mail", "celular" e "esqueci a
  senha", e a tela `/reset-password` para a senha nova; a tela de Segurança mostra e troca o nome de usuário e cadastra o celular. Textos em
  pt-BR, en e es; rotas em inglês (ADR 101).
- **FR-009**: Troca de nome de usuário e celular confirmado MUST ir para `security_events`.

## Success Criteria *(mandatory)*

- **SC-001**: Uma pessoa entra por cada um dos quatro caminhos (e-mail e senha, nome de usuário e senha, link, celular) no teste ponta a ponta.
- **SC-002**: 0 caminhos sem senha (link, celular) terminam em sessão para conta com 2FA.
- **SC-003**: Pedido de link, código ou troca de senha para conta inexistente responde igual ao de conta existente.
- **SC-004**: Depois da troca de senha pelo link, 100% das sessões antigas da pessoa deixam de valer.

## Assumptions

- O canal do código por celular em produção é o WhatsApp pela Uniq (`docs/99` #23, decidido em 2026-12-09), pela API pública dela; o modelo de Autenticação só leva o código, então o aviso a quem tem 2FA não sai por WhatsApp (a verificação continua respondendo `TWO_FACTOR_USE_PASSWORD`).
- Cadastro só por celular (sem e-mail) não entra agora: toda conta continua tendo e-mail confirmado.

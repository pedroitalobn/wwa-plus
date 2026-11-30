# Feature Specification: Funções, roles e permissões (`authz.can()`)

**Feature Branch**: `004-funcoes-permissoes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: feature E1-006; doc 06 §F2; ADR 015 (Usuário → Funções → Roles → Permissões); constitution art. V ("toda autorização passa por
`authz.can()`"). Times e departamentos ficam na spec 133 (E1-007).

## Contexto

Até aqui, ser membro de uma organização dava acesso a tudo nos workspaces dela, e só a "dona" mudava a política de 2FA. Esta spec troca
essa regra pelo modelo do plano: **permissões** fixas da plataforma (`recurso.ação`), **roles** que agrupam permissões (de sistema e
customizados), **funções** que agrupam roles (o cargo da pessoa) e **atribuições** de função com **escopo** (organização inteira ou um
workspace). Um único ponto, `authz.can()`, decide tudo, e API, telas e CLI usam a mesma resposta.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Criar a função Supervisor (Priority: P1)

Quem administra a organização cria um role customizado juntando permissões ("Ler auditoria") e uma função "Supervisor" que agrupa esse
role com um role de sistema (Operador). Roles de sistema aparecem prontos e não podem ser alterados.

**Independent Test**: como administradora, criar o role e a função e vê-los listados; como membro comum, a tela de acessos não aparece e
a API recusa.

**Acceptance Scenarios**:

1. **Given** uma administradora, **When** cria o role "Ler auditoria" com `audit.read`, **Then** ele aparece junto dos roles de sistema.
2. **Given** o role criado, **When** cria a função "Supervisor" com Operador + Ler auditoria, **Then** a função aparece com os dois roles.
3. **Given** um membro sem `access.manage`, **When** abre a tela de acessos ou chama a API, **Then** não vê a tela e a API devolve
   `FORBIDDEN`.
4. **Given** um role de sistema, **When** alguém tenta alterá-lo ou apagá-lo, **Then** é recusado.

---

### User Story 2 - Atribuir com escopo e ver o efeito (Priority: P1)

A administradora atribui a função Supervisor a uma pessoa no workspace Atendimento. A pessoa passa a ver a aba Auditoria em Atendimento,
mas não em E-commerce; a API libera e recusa do mesmo jeito; a CLI mostra as permissões efetivas.

**Independent Test**: atribuir, entrar como a pessoa e conferir telas e rotas nos dois workspaces; remover a atribuição e ver o acesso
sumir na próxima requisição.

**Acceptance Scenarios**:

1. **Given** a função atribuída no escopo do workspace Atendimento, **When** a pessoa abre Atendimento, **Then** vê a auditoria; em
   E-commerce não vê, e `audit.list` devolve `FORBIDDEN`.
2. **Given** a função atribuída no escopo da organização, **Then** vale em todos os workspaces dela.
3. **Given** a atribuição removida, **Then** a próxima requisição já é recusada (sem cache de permissão entre pedidos).
4. **Given** a pessoa, **When** roda `wwa permissoes --workspace <id>`, **Then** vê a lista de permissões efetivas.

### Edge Cases

- Membro sem nenhuma atribuição: recebe o role padrão de membro (Operador), mantendo o comportamento da spec 002.
- Dona da organização: tem todas as permissões; não dá para tirar a última dona.
- Apagar um role customizado em uso: recusado até sair das funções; apagar uma função em uso: remove as atribuições junto, auditado.
- Permissão desconhecida num role: recusada (o catálogo é fechado).
- Atribuição para quem não é membro da organização: recusada.

## Requirements *(mandatory)*

- **FR-001**: O catálogo de permissões MUST ser fixo e versionado no código (`recurso.ação`), com descrição traduzida de cada uma.
- **FR-002**: Roles de sistema (Dona, Admin, Builder, Operador, Analista, Viewer, Faturamento) MUST existir em toda organização, imutáveis;
  roles customizados MUST ser por organização.
- **FR-003**: Funções MUST agrupar roles (de sistema e customizados) e ser por organização.
- **FR-004**: Atribuições MUST ligar pessoa + função + escopo (`organization` ou `workspace`), e só para membros da organização.
- **FR-005**: `authz.can(identidade, permissão, escopo)` MUST ser o único ponto de decisão (core), usado por todos os procedimentos da API;
  sem cache entre pedidos.
- **FR-006**: A API MUST expor as permissões efetivas da pessoa no escopo atual para a interface e a CLI esconderem o que não pode.
- **FR-007**: Gerenciar roles, funções e atribuições MUST exigir `access.manage`; listar membros, `members.read`.
- **FR-008**: Toda mudança de acesso MUST ir para a auditoria da organização.
- **FR-009**: Tabelas novas MUST seguir o isolamento da spec 002 (RLS `FORCE`, membresia).

## Success Criteria *(mandatory)*

- **SC-001**: 100% dos procedimentos da API que tocam dados de workspace ou organização passam por `authz.can()` (teste que percorre o
  roteador e falha se algum não declarar a permissão).
- **SC-002**: Mudança de atribuição vale na próxima requisição.
- **SC-003**: Telas e rotas concordam: nada visível na tela é recusado pela API por falta de permissão, e vice-versa, no e2e.

## Assumptions

- Escopos de departamento e time chegam com a spec 133; o modelo de escopo já aceita novos tipos.
- Agentes como sujeitos (interseção de permissões) chegam com o runtime de agentes; a assinatura de `authz.can()` já recebe a identidade.

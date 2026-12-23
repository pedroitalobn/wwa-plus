# Feature Specification: Servidor MCP do WWA+ (fase E2-006)

**Feature Branch**: `116-servidor-mcp` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: feature E2-006; doc [29](../../docs/29-servidor-mcp.md) (ADR 082). Base: chaves de API (spec 007), API de tarefas (spec 107),
aprovações (spec 111), inbox (spec 015), memória (spec 147). Fora desta fase: subdomínio próprio `mcp.<marca>`, resources e prompts,
conexões iniciadas pelo cliente, propor constituição, artefatos, recibo assinado das ações pedidas por MCP e MCP por agente.

## Contexto
Quem já trabalha no Claude, no ChatGPT, no Cursor ou no terminal opera os agentes do WWA+ dali, com as mesmas regras da tela. A conexão age
como a pessoa que aprovou, nunca com mais, e o que não tem volta espera uma pessoa no WWA+.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar sem copiar chave (Priority: P1)
**Acceptance Scenarios**:
1. **Given** o endereço `/mcp`, **When** um cliente MCP conecta sem credencial, **Then** descobre a autorização, registra-se sozinho e abre
   a tela do WWA+, onde a pessoa vê quem pede e para onde volta, e escolhe workspace, ambiente, nível de acesso e conjuntos de ferramentas.
2. **When** aprova, **Then** o cliente recebe a credencial (código de uso único com PKCE) e lista as ferramentas; **When** recusa, recebe
   `access_denied`.
3. **Given** um terminal, **When** roda `wwa mcp login`, **Then** aparece um código de 8 letras; a pessoa aprova no WWA+ e a credencial chega
   uma vez só. O código vence em 10 minutos.

### User Story 2 - Operar agentes (Priority: P1)
**When** o cliente chama as ferramentas, **Then** lista agentes, cria, manda tarefa, acompanha, continua, cancela e vê o que espera uma
pessoa, com o mesmo resultado e as mesmas permissões das rotas da tela.

### User Story 3 - Ação sem desfazer (Priority: P1)
1. **When** o agente de uma tarefa pede algo sem desfazer, **Then** a tarefa volta esperando uma pessoa.
2. **When** o próprio cliente chama uma ferramenta sem desfazer, **Then** nada roda: nasce um pedido, em frase de gente, na Inbox, e o cliente
   acompanha com `request_status`. Só uma pessoa no WWA+ decide. Aprovado, roda uma vez; recusado, nunca.
3. Ferramenta que desfaz com limpeza vira pedido também, a menos que a pessoa tenha liberado na conexão.

### User Story 4 - Emergência (Priority: P1)
**When** alguém para um agente ou todos (pela tela ou pelo cliente), **Then** o que está rodando é cancelado e nada novo começa, nem rotina,
até uma pessoa com permissão retomar.

### User Story 5 - Ver e revogar (Priority: P2)
A lista mostra cada conexão, nível, conjuntos e último uso. Revogar corta na próxima chamada.

### Edge Cases
- Endereço de retorno que não foi registrado, `javascript:` ou `http` fora da própria máquina: recusado antes de abrir a tela.
- Código de autorização ou de renovação usado duas vezes: a conexão inteira é revogada.
- Pessoa que perdeu a permissão ou saiu da organização: a conexão perde junto, na próxima chamada.
- Conexão revogada com pedido pendente: aprovar não executa.
- Resposta com algo que parece credencial sai mascarada; erro técnico nunca sai.

## Requirements *(mandatory)*
- **FR-001**: `POST /mcp` (Streamable HTTP, sem sessão), com OAuth 2.1 (PKCE S256, registro dinâmico, metadados RFC 9728 e 8414, `resource`
  da RFC 8707), código de dispositivo (RFC 8628) e chave de API.
- **FR-002**: Nome, esquema e permissão das ferramentas saem dos contratos; o cliente chama o mesmo procedimento da tela.
- **FR-003**: Nenhuma ferramenta decide aprovação, lê ou cria credencial, mexe em pagamento, acesso ou conexões.
- **FR-004**: Migração `0034` com RLS; toda mudança audita com a origem `mcp` e a conexão. Só o hash dos segredos é guardado.
- **FR-005**: Um teste chama toda ferramenta de `tools/list` pelo endereço de verdade.
- **FR-006**: Limite de chamadas por conexão e de registros por endereço de origem.
- **FR-007**: `wwa mcp` liga clientes que só falam stdio.

## Success Criteria *(mandatory)*
- **SC-001**: Os três passos da E2-006 com um cliente MCP que usa o SDK oficial, a API, o banco e o trabalhador de verdade.
- **SC-002**: Uma ação sem desfazer nunca roda sem a decisão de uma pessoa, inclusive com a decisão repetida ao mesmo tempo.

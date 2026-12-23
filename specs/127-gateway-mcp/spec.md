# Feature Specification: Gateway MCP com MCP remoto plug and play e fixação de definições (fase E4-005)

**Feature Branch**: `127-gateway-mcp` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E4-005; spec 127; doc 33 (gateway MCP único, cliente MCP remoto conforme a especificação de autorização: RFC 9728,
registro dinâmico, PKCE, RFC 8707; fixação das definições com quarentena; preço de desfazer por tool); ADR 087; doc 28 §4.
Fora desta fase: MCP local (stdio no desktop), Composio e Pipedream (E4-006), conjuntos de tools por agente e uso das tools MCP pelos
agentes no harness (entra junto com os conjuntos), Client ID Metadata Document.

## Contexto

Conectar uma ferramenta externa tem de ser colar a URL. O gateway descobre se o servidor MCP pede autorização e, se pedir, faz o OAuth
sozinho (metadados do recurso protegido, registro dinâmico do cliente, PKCE) com a pessoa só aprovando no provedor. As tools aparecem
com o **preço de desfazer** derivado das anotações do servidor (desconhecido = sem desfazer). A definição de cada tool fica **fixada**:
se o servidor muda a descrição ou o esquema, a tool vai para **quarentena** até uma pessoa aceitar a mudança (contra troca silenciosa de
instruções numa tool já confiável).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar só com a URL (Priority: P1)
A pessoa cola a URL de um servidor MCP. Sem autorização, a conexão fica ativa e as tools aparecem. Com autorização, o navegador vai ao
provedor, a pessoa aprova e volta com a conexão ativa; os tokens ficam lacrados no cofre.

### User Story 2 - Tools com o preço de desfazer (Priority: P1)
Cada tool mostra um clique (`readOnlyHint`), com limpeza (`destructiveHint: false`) ou sem desfazer (o resto, inclusive sem anotação).

### User Story 3 - Mudança de definição vai para quarentena (Priority: P1)
O servidor muda a descrição de uma tool. Ao atualizar, a tool fica em quarentena com o antes e o depois; a pessoa aceita e ela volta.

### User Story 4 - O que o app responde é dado, nunca ordem (Priority: P1)
Um app conectado devolve um texto que manda o agente ignorar as regras ou enviar algo. O agente lê aquilo como informação de fora: não obedece
e conta à pessoa. O recibo e o histórico continuam mostrando o texto exato que o app devolveu.

### Edge Cases
- O texto do app imita a marca de fim do bloco → perde a forma, e a marca verdadeira leva o número da chamada, que o app não conhece.
- O app sai no meio da execução → o que ele já respondeu continua marcado.
- URL inválida, destino interno em produção (guarda SSRF) ou servidor fora do ar → erro em palavras, nada gravado de tool.
- Retorno do OAuth com `state` desconhecido ou de outro workspace → recusado.

## Requirements *(mandatory)*
- **FR-001**: `mcp_connections` e `mcp_tools` no molde de `notes`; tokens e estado do OAuth lacrados pelo cofre.
- **FR-002**: Porta `McpGateway` no core; adaptador com o SDK oficial (MIT) em `adapters/providers/mcp/remote`.
- **FR-003**: Definição fixada por hash (nome, descrição, esquema, anotações); diferença → `quarantined` com a definição pendente.
- **FR-004**: API `mcp.*` (`agents.manage`) e retorno do OAuth em `/mcp/oauth/callback`; tela "Conexões MCP".
- **FR-005**: Os apps do agente entram no harness pelo conjunto marcado em cada agente (feito na spec 138).
- **FR-006**: O resultado de ferramenta de app chega ao modelo entre marcas, com a regra de que é informação e nunca ordem. Diário, recibo e
  evidência guardam o original.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, conectar um servidor sem autorização e um com OAuth só com a URL, ver as tools com o preço de desfazer e ver
  a quarentena depois de mudar a descrição no servidor.

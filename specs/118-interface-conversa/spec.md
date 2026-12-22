# Feature Specification: Interface do modo cloud com a conversa no centro

**Feature Branch**: `118-interface-conversa` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: spec 118; doc 30 ("conversa primeiro, terminal nunca no caminho padrão"). Pedido do dono do produto em 2026-12-21: "a UI do modo
cloud não está de acordo com o mercado".

## Contexto
O topo tinha 20 links apertados, a página inicial era um formulário de notas e a conversa ficava no fim da tela de Agentes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Achar o agente e conversar (Priority: P1)
A barra lateral mostra os agentes com o estado de cada um e as conversas recentes. Clicar abre a conversa em tela cheia, com os passos do
agente, o pedido de aprovação na própria conversa e o campo de mensagem sempre à vista.

### User Story 2 - Começar pela página inicial (Priority: P1)
A página inicial pergunta o que a pessoa precisa, com o agente escolhido ao lado; enviar cria a conversa. Sem agente, ela leva à criação.

### User Story 3 - Tudo o mais continua ao alcance (Priority: P1)
As demais telas ficam em grupos que abrem e fecham. No celular a barra vira gaveta.

### User Story 4 - Três colunas (Priority: P1)
Pedido do dono do produto em 2026-12-22: o desenho conhecido dos apps de agentes, com o chat no centro. À esquerda, os agentes ou todas as
conversas por data, com busca. No centro, o chat. À direita, o agente: estado, o que esta conversa produziu, modelo, apps, regras da
empresa e instruções. O início usa a mesma moldura, e a tela não muda de forma quando a conversa começa. Referências só como ideia (doc 05).

1. **Given** uma conversa em que o agente salvou um arquivo, **When** a pessoa olha a coluna da direita, **Then** o arquivo está lá e abre
   sem sair da conversa.
2. **Given** a coluna da direita fechada, **When** a pessoa volta ao app, **Then** ela continua fechada.
3. **Given** uma janela sem espaço para três colunas, **When** a pessoa pede os detalhes, **Then** eles abrem por cima do chat.

## Requirements *(mandatory)*
- **FR-001**: Roxo e Papel, foco visível, `prefers-reduced-motion`, sem rolagem lateral a 390 px.
- **FR-002**: `/` início, `/workspace` notas e auditoria, `/conversations/$id`, `/new-agent`, `/models`.
- **FR-003**: Passos em palavras, não em registro técnico; detalhes sob demanda.
- **FR-004**: A coluna da direita aparece a partir de 1280 px; abaixo disso é gaveta. A barra da esquerda segue a partir de 1024 px.
- **FR-005**: A coluna da direita mostra só o que já se pode ver em outra tela: cada consulta passa pela permissão da API.

## Success Criteria *(mandatory)*
- **SC-001**: Da página inicial, enviar uma mensagem e ver a resposta na conversa sem passar por outra tela.

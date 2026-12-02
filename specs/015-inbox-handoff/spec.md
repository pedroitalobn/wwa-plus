# Feature Specification: Inbox, aprovações e handoff para pessoa (fase E4-003)

**Feature Branch**: `015-inbox-handoff` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E4-003; spec 015; doc 01 ("humano no comando": handoff e aprovações de primeira classe); doc 03 (inbox: ver,
filtrar, assumir, devolver ao agente). Base: conversas da spec 152, aprovações da spec 111, escalada da spec 043.
Fora desta fase: canais externos (WhatsApp e webchat chegam com a Uniq, E4-001), regras automáticas de handoff por intenção,
sentimento ou valor, fila de atenção unificada e celular (E4-004).

## Contexto

O agente atende; a pessoa fica no comando. O **inbox** mostra as conversas do workspace com quem está com cada uma (agente ou pessoa)
e o que precisa de atenção (turno escalado, pedido de aprovação). A pessoa **assume** a conversa: o turno em andamento para, as mensagens
que chegam ficam com ela, e ela **responde como pessoa**. Ao **devolver ao agente**, ele retoma com toda a troca no histórico.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver a conversa no inbox (Priority: P1)
A pessoa abre o inbox, vê as conversas com o agente, o estado (com o agente, com você, com outra pessoa, precisa de atenção) e a última
mensagem; abre uma e lê a troca inteira. Pedidos de aprovação aparecem no topo.

### User Story 2 - Assumir e responder como pessoa (Priority: P1)
Ao assumir, o turno ativo do agente é cancelado e nenhuma mensagem nova vira turno: elas aparecem no inbox para a pessoa, que responde.
Só quem assumiu responde; outra pessoa vê "com outra pessoa".

### User Story 3 - Devolver ao agente (Priority: P1)
Ao devolver, a primeira mensagem que esperava na fila (se houver) vira turno, e o agente recebe no histórico as mensagens e as respostas
da pessoa.

### Edge Cases
- Assumir conversa já assumida por outra pessoa → `CONFLICT`; devolver sem ter assumido → `CONFLICT`; responder sem ter assumido →
  `CONFLICT` (o banco também recusa).
- Conversa de outro tenant → `NOT_FOUND`.

## Requirements *(mandatory)*

- **FR-001**: `agent_conversations.handled_by` (quem assumiu) e `handled_since`; o banco só deixa a pessoa do contexto assumir conversa livre
  e só quem assumiu devolver.
- **FR-002**: Com a conversa assumida, mensagem nova fica `held` (sem turno) e a pessoa responde com mensagens `reply`; o banco recusa
  resposta de quem não assumiu. O fim de um turno não começa o próximo enquanto a conversa está com uma pessoa.
- **FR-003**: O histórico do turno inclui mensagens segurando e respostas da pessoa, na ordem.
- **FR-004**: Inbox na API (`inbox.list`, `inbox.take`, `inbox.reply`, `inbox.release`) e na tela, com as aprovações pendentes.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: ver a conversa no inbox, assumir, responder como pessoa, devolver; o agente retoma considerando a troca.

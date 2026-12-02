# Feature Specification: Fila de mensagens, conversas paralelas e cadeia de quem pediu (fase E3-008)

**Feature Branch**: `152-fila-e-conversas` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E3-008; spec 152; doc 09 ("Mensagens que chegam com o agente ocupado" e "Cadeia de quem pediu"); doc 34; doc 39
(lições 2 e 3); ADR 097. Fora desta fase: transformar mensagem da fila em conversa nova, arquivo e busca de conversas, cotas por plano.

## Contexto

Uma pessoa conversa com um agente. Se ela manda outra mensagem com o agente ocupado, a mensagem **entra no turno em andamento**
(direcionar) ou **espera na fila**; a fila é visível e editável. Um agente atende **várias conversas em paralelo**, com limite por agente
e justiça entre organizações. Quando um agente delega a outro, a **cadeia de quem pediu** segue junto, e a ferramenta no fim da cadeia
nunca passa do direito da pessoa que começou (contra o "assistente confuso").

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mensagem com o agente ocupado vai para a fila (Priority: P1)

Com uma tarefa longa em andamento numa conversa, a pessoa manda mais duas mensagens no modo enfileirar: elas aparecem na fila, na ordem.
Quando o turno termina, a primeira da fila vira o próximo turno sozinha.

### User Story 2 - Fila editável: reordenar, editar, apagar, enviar agora (Priority: P1)

A pessoa troca a ordem, edita o texto, apaga uma mensagem e usa **enviar agora**: a mensagem entra no turno em andamento (direcionar) e
o agente a considera no próximo passo. Quando não dá para direcionar (o turno espera aprovação), aparece o motivo em palavras e a
mensagem continua na fila.

### User Story 3 - Várias conversas por agente, com limite (Priority: P2)

Duas conversas com o mesmo agente rodam ao mesmo tempo, até o limite de concorrência do agente; acima dele, a próxima espera. Entre
organizações, o trabalhador pega primeiro de quem tem menos execuções rodando.

### User Story 4 - Cadeia de quem pediu limita a ferramenta final (Priority: P1)

A Ana (dona) pede ao agente A que delegue ao agente B a lista de membros: B lista. O Caio (pode executar agentes, não pode ver membros)
pede o mesmo: a execução de B mostra a cadeia (Caio → A → B) e a ferramenta é negada pelo direito do Caio, sem rodar.

### Edge Cases
- Mensagem de outro tenant, de conversa inexistente ou já enviada → `NOT_FOUND`/`CONFLICT`.
- A cadeia é gravada pelo banco: a aplicação não consegue forjar quem pediu nem a execução mãe.
- Direcionamento que chegou depois do fim do turno volta para o começo da fila.

## Requirements *(mandatory)*

- **FR-001**: Conversas por agente (`agent_conversations`) com modo padrão (direcionar ou enfileirar) e mensagens de fila
  (`conversation_messages`), no molde de `notes`.
- **FR-002**: Enviar com turno ativo: direcionar (se rodando) ou enfileirar; sem turno ativo, começa um turno. Fila: editar, reordenar,
  apagar, enviar agora; motivo em palavras quando não dá para direcionar.
- **FR-003**: O trabalhador consome os direcionamentos a cada passo (evento `steer`); o fim do turno começa o próximo da fila (banco).
- **FR-004**: Cada turno leva o histórico da conversa; o trabalhador respeita `max_concurrency` por agente e prioriza a organização com
  menos execuções rodando.
- **FR-005**: Ferramenta `delegate` cria a execução filha com a cadeia de quem pediu; ferramentas declaram a permissão exigida e o
  trabalhador confere o direito da pessoa que começou a cadeia.

## Success Criteria *(mandatory)*

- **SC-001**: No navegador: fila com o agente ocupado, reordenar, enviar agora (o agente considera a mensagem) e o próximo turno da fila.
- **SC-002**: No navegador: a mesma delegação funciona para a Ana e é negada para o Caio, com a cadeia visível.

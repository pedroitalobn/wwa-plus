# Feature Specification: Visões Feito para mim, Meus agentes e página do time (fase E5-007)

**Feature Branch**: `134-visoes-convivencia` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-007; spec 134; doc 34 ("Verificar o que os agentes fizeram por mim": Feito para mim, Meus agentes, página do time com
pessoas e agentes lado a lado). Base: diretório da spec 133, execuções, fechamento, recibos e cadeia de quem pediu (specs 010, 110, 111,
152). Fora desta fase: tempo economizado (precisa de linha de base por tarefa), organograma, relatório semanal do agente com avaliação.

## Contexto

Agente é membro do time (doc 34): tem responsável, entra em times e aparece ao lado das pessoas. Cada pessoa precisa ver **tudo o que os
agentes fizeram por ela** com a evidência; quem responde por agentes precisa ver **os seus agentes**; e o time precisa de uma **página com
pessoas e agentes lado a lado**, mostrando o que cada um está fazendo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Feito para mim (Priority: P1)
A pessoa pede tarefas a agentes. Em "Feito para mim" vê as tarefas que ela começou (inclusive as que um agente delegou a outro em nome
dela), separadas em entregues, em andamento e esperando por ela, cada uma com o fechamento, a evidência e o recibo quando houver, e o custo.

### User Story 2 - Meus agentes (Priority: P2)
Quem responde por agentes vê cada um com o estado da última tarefa, entregas, falhas, escaladas e o custo.

### User Story 3 - Página do time (Priority: P1)
A página do time mostra pessoas e agentes lado a lado: o que cada agente está fazendo agora e quantas entregas fez hoje; o que cada
pessoa tem em andamento com os agentes; e "pedir a um agente do time".

### Edge Cases
- Agente criado (ou replicado da Galeria) entra no diretório como membro do tipo agente, com quem criou como responsável.
- Tarefa de outra pessoa não aparece em "Feito para mim"; time de outra organização não existe.

## Requirements *(mandatory)*
- **FR-001**: `agents.member_id` liga o agente ao diretório; o banco cria o membro ao criar o agente (e para os que já existem).
- **FR-002**: API `views.doneForMe`, `views.myAgents` e `views.activity` (atividade por membro do diretório), com `agents.run`.
- **FR-003**: Telas "Feito para mim", "Meus agentes" e a página do time no diretório.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: pedir tarefas, ver em "Feito para mim" com evidência, abrir a página do time e ver pessoas e agentes lado a lado.

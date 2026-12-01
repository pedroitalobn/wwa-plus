# Feature Specification: Contrato de tarefa e fechamento com evidência (fase E3-002)

**Feature Branch**: `110-contrato-tarefa` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E3-002; specs 093 (contrato de conclusão) e 110 (contrato de tarefa e evidência); doc 28 §2 (a verificação vale o que vale
a prova mais fraca que aceita; feedback ESPERADO × VISTO; o mesmo resultado duas vezes escala); ADR 079.
Fora desta fase: Planejador que escreve a verificação a partir do pedido em linguagem natural (depende de modelo real), verificação
que precisa falhar no estado atual antes do trabalho, cerca e becos, linter da constituição (v0.2).

## Contexto

"Pronto, deve estar tudo certo" não é entrega. Toda tarefa pode levar um **"concluído quando"** verificável, e o harness (não o modelo)
fecha a execução em um de três estados: **ENTREGUE** (a verificação passou e a evidência vai anexada), **PRECISA CONFERIR** (não havia
como verificar: o modelo só disse que terminou) ou **BLOQUEADO** (o mesmo resultado se repetiu, o teto foi alcançado ou a verificação
falhou igual duas vezes: a pessoa decide).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - ENTREGUE só com evidência (Priority: P1)

A pessoa pede "confira o caixa conciliado" com o critério "a ferramenta `check` devolve um resultado que contém `OK`". O agente confere,
a verificação do harness encontra o resultado e a execução fecha **ENTREGUE** com a evidência (ferramenta, chamada, resultado) anexada.

**Acceptance Scenarios**:
1. **Given** um critério satisfeito por um resultado de ferramenta no diário, **When** o modelo responde que terminou, **Then** o
   fechamento é `delivered` com a evidência.
2. **Given** nenhum critério, **When** o modelo responde, **Then** o fechamento é `needs_review` (sem evidência).

### User Story 2 - Verificação falha: feedback, e o mesmo resultado duas vezes bloqueia (Priority: P1)

O modelo diz que terminou sem cumprir o critério. O harness devolve ao modelo **ESPERADO × VISTO** e ele tenta de novo. Se a verificação
falha igual pela segunda vez, a execução fecha **BLOQUEADO** e escala para a pessoa (o mesmo vale para o resultado repetido de uma
ferramenta e para o teto de gasto).

### Edge Cases
- Critério com ferramenta que o agente não tem ou texto vazio → `BAD_REQUEST`.
- A retomada depois de uma queda decide igual (tudo sai do diário).

## Requirements *(mandatory)*

- **FR-001**: `runs.start` aceita `doneWhen` = `{ tool, contains }` (catálogo fechado nesta fase: resultado de ferramenta que contém
  um texto).
- **FR-002**: O kernel, quando o modelo responde, avalia o critério pelo diário: satisfeito → `delivered` com evidência; ausente →
  `needs_review`; falhou → evento `verification` com ESPERADO × VISTO e nova chamada ao modelo; a mesma falha duas vezes → BLOQUEADO.
- **FR-003**: A execução guarda `done_when`, `closing` e `evidence`; toda escalada fecha `blocked`.
- **FR-004**: A tela "Agentes" aceita o critério e mostra o fechamento (ENTREGUE · PRECISA CONFERIR · BLOQUEADO) com a evidência.

## Success Criteria *(mandatory)*

- **SC-001**: No navegador, ENTREGUE aparece só com a evidência anexada; sem critério, PRECISA CONFERIR.
- **SC-002**: No navegador, uma falha repetida fecha BLOQUEADO e escala, com o ESPERADO × VISTO no diário.

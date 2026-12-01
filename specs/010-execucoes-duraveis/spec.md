# Feature Specification: Execuções duráveis do WWA+ Harness (fase E3-001)

**Feature Branch**: `010-execucoes-duraveis` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E3-001; specs 010 (execuções duráveis) e 041 (kernel do harness); doc 10; doc 06 §F5 (modelo simulado no sandbox).
Fora desta fase: provedores de modelo reais (spec 006, E2-003, esperando chave), sub-agentes, MCP, memória, Governor e Supervisor
(E3-004), portões (E3-003), contrato de tarefa (E3-002), streaming SSE (E2-005).

## Contexto

Agente de empresa roda tarefas longas: pesquisar, consolidar, esperar uma resposta. Se o serviço reinicia (deploy, queda, escala), a
tarefa não pode morrer nem recomeçar do zero, e nada pode rodar duas vezes por dois trabalhadores ao mesmo tempo. Esta fase entrega o
**kernel do harness** (loop de turnos: modelo pede ferramenta, ferramenta roda, resultado volta) com **execução durável**: cada passo é
gravado num diário de eventos; quem retoma lê o diário e continua do último passo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tarefa longa sobrevive a reinício (Priority: P1)

Uma pessoa cria um agente de teste (modelo simulado), pede uma tarefa longa (vários passos) e acompanha os passos aparecendo. O serviço
que executa reinicia no meio; outro trabalhador pega a execução e ela continua do passo seguinte, sem repetir os já concluídos, até
terminar.

**Acceptance Scenarios**:

1. **Given** uma execução em andamento, **When** o trabalhador morre, **Then** depois do prazo do aluguel (lease) outro a retoma do último
   passo gravado e termina.
2. **Given** um trabalhador que perdeu o aluguel mas continua vivo, **When** tenta gravar, **Then** o banco recusa (fencing) e ele para.
3. **Given** a execução terminada, **Then** o diário mostra cada passo uma vez, na ordem, e a resposta final.

### User Story 2 - Agentes e execuções na tela (Priority: P1)

A tela "Agentes" cria um agente (nome, instruções, modelo) e mostra as execuções com os passos ao vivo.

### Edge Cases
- Ferramenta que estava rodando quando o trabalhador morreu roda de novo (pelo menos uma vez); ferramentas com efeito ficam para os
  portões com chave de idempotência (E3-003).
- Limite de passos por execução (padrão 50): ao atingir, a execução falha com o motivo.
- Execução cancelada pela pessoa para no próximo passo.

## Requirements *(mandatory)*

- **FR-001**: Agentes por workspace e ambiente (nome, instruções, modelo do catálogo); criar exige `agents.manage`, executar `agents.run`.
- **FR-002**: Execuções com estado (`queued`, `running`, `completed`, `failed`, `canceled`), diário de eventos ordenado por execução e
  aluguel com fencing; tudo pelo banco, com RLS.
- **FR-003**: Kernel do harness atrás de uma porta de modelo (`ModelProvider`); o modelo simulado é determinístico e sem custo.
- **FR-004**: Trabalhador em processo próprio (`apps/worker`) que pega execuções, renova o aluguel, grava cada passo e retoma pelo diário.
- **FR-005**: Tela "Agentes" e execuções na API.

## Success Criteria *(mandatory)*

- **SC-001**: Teste de integração com Postgres real: matar o trabalhador no meio, subir outro, a execução termina com cada passo uma vez.
- **SC-002**: Trabalhador sem aluguel não consegue gravar (teste de banco).
- **SC-003**: e2e: criar agente, executar e ver os passos e a resposta na tela.

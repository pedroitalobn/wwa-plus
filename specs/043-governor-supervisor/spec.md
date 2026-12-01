# Feature Specification: Governor e Supervisor do WWA+ Harness (fase E3-004)

**Feature Branch**: `043-governor-supervisor` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E3-004; specs 042 (orçamento) e 043 (Governor e Supervisor); doc 10 (Governor, Supervisor, detecção de loop);
doc 28 §2 (saídas do loop: teto de tentativas, teto de orçamento, o mesmo resultado duas vezes escala para a pessoa).
Fora desta fase: compactação de contexto (042), fallback de modelo (depende de provedores reais, spec 006), portões por preço de
desfazer (E3-003), contrato de conclusão (E3-002), inbox (E4-003; a escalada aparece na tela "Agentes").

## Contexto

Loop sem saída é vazamento de custo. O harness precisa de duas guardas **fora do modelo**: o **Governor**, que corta a execução no teto
de gasto, e o **Supervisor**, que percebe quando o agente parou de aprender (a mesma ferramenta com os mesmos argumentos devolvendo o
mesmo resultado) e entrega a decisão para a pessoa em vez de gastar mais tentativas.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - O mesmo resultado duas vezes escala para a pessoa (Priority: P1)

Uma pessoa pede ao agente uma tarefa que esbarra sempre no mesmo erro (conferir algo que não fecha). Na segunda vez que a mesma
conferência devolve o mesmo resultado, a execução para com o estado **Precisa de você**, mostrando a ferramenta, o resultado repetido e
quantas tentativas houve. O modelo não é chamado de novo.

**Acceptance Scenarios**:

1. **Given** uma execução cuja ferramenta devolve o mesmo resultado para os mesmos argumentos, **When** o resultado se repete pela
   segunda vez, **Then** a execução vai para `escalated` com o motivo `repeated_result` e o feedback (ferramenta, argumentos, resultado).
2. **Given** chamadas com argumentos diferentes (trabalho que progride), **Then** nada escala.
3. **Given** um trabalhador que morre logo depois do resultado repetido, **When** outro retoma, **Then** a decisão é a mesma (o
   Supervisor decide só pelo diário).

### User Story 2 - O teto de gasto para a tarefa (Priority: P1)

Ao iniciar uma tarefa, a pessoa pode dar um teto de gasto em dólares. Cada turno do modelo grava o uso (tokens) e o custo estimado; a
tela mostra o gasto. Ao atingir o teto, a execução para em `escalated` com o motivo `budget`, sem nova chamada ao modelo.

**Acceptance Scenarios**:

1. **Given** um teto de US$ 0,01 e uma tarefa longa, **When** o gasto estimado alcança o teto, **Then** a execução para antes do próximo
   turno do modelo, com gasto e teto registrados.
2. **Given** nenhum teto, **Then** valem os limites de sempre (passos máximos).

### Edge Cases
- Teto inválido (zero, negativo, acima de US$ 1.000 por execução) → `BAD_REQUEST`.
- Modelo sem preço conhecido → custo 0 e aviso no diário não é necessário nesta fase: o catálogo só oferece modelos com preço.
- O teto vale por execução; o débito de créditos da plataforma entra com E2-002/E2-003.

## Requirements *(mandatory)*

- **FR-001**: Cada turno do modelo grava no diário o uso (tokens de entrada e saída) e o custo estimado em micro-dólares, pela tabela de
  preços do catálogo de modelos.
- **FR-002**: A execução guarda o teto (`budget_micros`, opcional) e o gasto acumulado (`spent_micros`), atualizado pelo banco a cada
  turno gravado.
- **FR-003**: O kernel (função pura do diário) devolve `escalate` quando o gasto alcança o teto, antes de chamar o modelo.
- **FR-004**: O kernel devolve `escalate` quando um resultado de ferramenta repete um resultado anterior da mesma ferramenta com os
  mesmos argumentos.
- **FR-005**: Escalar encerra a execução com o estado `escalated` e um registro estruturado (`escalation`: motivo, detalhe), auditado.
- **FR-006**: A API expõe teto, gasto e escalada; a tela "Agentes" aceita teto em dólares, mostra o gasto e explica a escalada.

## Success Criteria *(mandatory)*

- **SC-001**: Uma tarefa que repete o mesmo erro escala no segundo resultado igual, verificado no banco e no navegador.
- **SC-002**: Uma tarefa com teto para ao alcançá-lo, sem turno extra do modelo, verificado no banco e no navegador.

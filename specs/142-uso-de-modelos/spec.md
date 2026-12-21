# Feature Specification: Uso de modelos por fornecedor, modelo e agente (fase E2-008)

**Feature Branch**: `142-uso-de-modelos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: feature E2-008; doc 37 ("Uso de modelos"); doc 22 (o modelo que de fato respondeu); ADR 074 (o cliente paga o modelo direto ao
fornecedor). Base: diário das execuções com o modelo pedido e o que respondeu (spec 131) e a aba Consumo do Painel (spec 141). Fora desta
fase: consumo por pessoa, time, departamento e host, exportação (spec 159, E6-009), alertas e tetos por time, uso por skill e conversão
para a moeda do workspace.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quanto cada fornecedor custou e por causa de quem (Priority: P1)
Quem usa agentes abre Painel, aba Consumo de modelos, e vê por fornecedor: execuções, tokens de entrada e saída e custo estimado, com a
parte de cada agente logo abaixo.

**Acceptance Scenarios**:
1. **Given** dois agentes com modelos de fornecedores diferentes, **When** cada um conclui uma tarefa, **Then** cada fornecedor aparece com
   os tokens e o custo do seu agente, e a soma dos fornecedores é igual ao total do Painel.
2. **Given** um agente que trocou de modelo entre duas tarefas, **When** a pessoa abre o consumo, **Then** cada tarefa conta no modelo que
   foi usado nela, e não no modelo atual do agente.

### User Story 2 - Que modelo respondeu (Priority: P2)
Por modelo: o que foi pedido e, quando o fornecedor respondeu com outro, qual respondeu.

### Edge Cases
- Execução que usou dois fornecedores conta uma vez no total e uma vez em cada fornecedor.
- Turno antigo, sem o modelo registrado, aparece como "Não registrado", em vez de ser atribuído ao modelo atual do agente.
- Modelo de demonstração aparece como demonstração, sem custo cobrado por fornecedor.

## Requirements *(mandatory)*
- **FR-001**: O consumo sai do diário das execuções; nenhuma tabela nova.
- **FR-002**: `insights.panel` ganha `byVendor` (com `agents`) e `byModel`, com a mesma permissão de hoje (`agents.run`) e o mesmo período.
- **FR-003**: A tela diz que é estimativa e que os créditos do plano são contados à parte.
- **FR-004**: Um workspace nunca vê o consumo de outro, nem o ambiente de teste mistura com o de produção.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, com dois agentes em fornecedores diferentes, ver os tokens e o custo estimado de cada um por fornecedor.

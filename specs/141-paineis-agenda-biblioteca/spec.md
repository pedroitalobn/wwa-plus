# Feature Specification: Painéis de ROI e consumo, agenda dos agentes e biblioteca de arquivos (fase E6-005)

**Feature Branch**: `141-paineis-agenda-biblioteca` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-005; specs 141 (agenda), 142 (uso de modelos, painel) e 143 (biblioteca e armazenamento); doc 37; doc 01 ("mostrar
o ROI: entregas, horas economizadas e custo"). Base: execuções, fechamento e governor (specs 010, 043, 110), áreas (spec 119), padrões
(spec 147). Uma pasta só para as três specs da fase, que dividem a migração `0024`. Fora desta fase: receita influenciada e CSAT (dependem
de canais), uso por provedor real e o modelo que respondeu (E2-003, E2-008), alertas e tetos por time, escutas, políticas de rotina,
feed ICS, edição de rotina em linguagem natural, pastas, favoritos e limite de armazenamento do plano.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - ROI por área (Priority: P1)
Por área: entregas com evidência, "precisa conferir", falhas, custo estimado de modelo e, com a linha de base da área (minutos que uma
entrega poupa e o custo da hora de quem faria), horas economizadas, valor estimado e retorno (valor ÷ custo). Tudo marcado como estimativa.

### User Story 2 - Consumo de modelos (Priority: P1)
Por agente e por dia: execuções, tokens de entrada e saída e custo estimado, separado dos créditos de plataforma.

### User Story 3 - Agenda (Priority: P1)
Rotinas por agente (todo dia, toda semana ou a cada N horas, no fuso de quem cria), com a próxima vez, pausar, retomar, rodar agora e
apagar; o trabalhador dispara cada vez uma só. O histórico mostra cada execução com a nota (estado e resultado) e o "concluído quando".

### User Story 4 - Biblioteca (Priority: P2)
Arquivos que os agentes salvam (ferramenta `save_file`), com busca, filtro por agente, prévia, baixar, apagar (exclusão lógica) e o espaço
usado por agente.

## Requirements *(mandatory)*
- **FR-001**: Migração `0024_insights_routines_files.sql` (linha de base, rotinas, `agent_runs.routine_id`, arquivos; RLS FORCE) com as
  funções `wwa_routines_due`, `wwa_routine_fire` e `wwa_run_save_file`.
- **FR-002**: API `insights.*`, `agenda.*` e `files.*` (ler com `agents.run`; mudar com `agents.manage`).
- **FR-003**: Telas `/painel`, `/agenda` e `/biblioteca`.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: ver o ROI por área, abrir a agenda e ver a nota de cada execução, achar um arquivo de agente na biblioteca.

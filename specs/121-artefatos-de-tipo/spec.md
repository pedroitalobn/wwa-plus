# Feature Specification: Artefatos de tipo com versões, comentários por trecho e exportação (fase E5-005)

**Feature Branch**: `121-artefatos-de-tipo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-005; spec 121; doc 31 (nível 2 · artefatos de tipo; ciclo de vida: versões, comentários por trecho que voltam ao
agente, exportação para formatos de escritório). Base: harness (spec 010), contrato de tarefa (spec 110). Fora desta fase: planilha (XLSX
e CSV), painel e página (HTML), DOCX, editar o artefato à mão (versão de pessoa), voltar uma versão antiga como atual, publicar e
compartilhar por link, artefato vivo atualizado por rotina, verificações de número na fonte e de renderização, aba de artefatos na conversa.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pedir um relatório (Priority: P1)
A pessoa pede um relatório (ou documento, ou apresentação) a um agente; o agente o escreve pela ferramenta `artifact_write` e ele aparece
na tela de artefatos com o tipo, a versão e quem escreveu.

### User Story 2 - Comentar um trecho e ver a nova versão (Priority: P1)
A pessoa seleciona um trecho e diz o que ajustar. O comentário volta ao agente como uma execução com o pedido de revisão; o agente grava a
próxima versão e o comentário fica "aplicado na versão N". As versões ficam todas; a tela marca o que mudou em relação à anterior.

### User Story 3 - Exportar (Priority: P1)
Cada tipo exporta para o formato de escritório dele: relatório em PDF e PPTX, apresentação em PPTX e PDF, documento em PDF; qualquer
versão.

## Requirements *(mandatory)*
- **FR-001**: Migração `0026_artifacts.sql` (artefatos, versões e comentários; RLS FORCE) e `wwa_run_artifact_write`.
- **FR-002**: Porta `DocumentExporter` com o adaptador `providers/documents/office` (`pdf-lib` e `pptxgenjs`, MIT).
- **FR-003**: API `artifacts.*` com `agents.run`; tela `/artefatos`.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: pedir um relatório ao agente, comentar um trecho e ver a nova versão, exportar em PDF e PPTX.

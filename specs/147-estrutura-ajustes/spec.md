# Feature Specification: Estrutura de Ajustes por hierarquia, padrões dos agentes e tela de memória (fase E6-007)

**Feature Branch**: `147-estrutura-ajustes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-007; spec 147; doc 37 (estrutura de Ajustes por hierarquia, "Padrões dos agentes", "Memória"). Base: permissões e
funções (spec 004), agentes e governor (specs 010, 043), áreas (spec 119). Fora desta fase: seção Enterprise (não há papel de
Enterprise no v0), "Recursos em teste", tela remota de ambientes (v0.2), padrões de time de modelos, harness, autonomia, tom, expediente e
conexões sugeridas (dependem das specs 006, 012 e 033 com provedores reais), memória por time e por contato e o uso da memória pelo
modelo (o modelo simulado só guarda).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ajustes por hierarquia (Priority: P1)
Cada pessoa vê só as seções que as permissões dela liberam: Pessoal, Workspace, Organização, Cobrança e Desenvolvedores. Um membro
(operador) vê Pessoal e Workspace; um admin vê todas.

### User Story 2 - Padrões dos agentes (Priority: P1)
Quem gerencia agentes define a área de um agente novo e o orçamento por tarefa do workspace e ambiente. Um agente novo sem área escolhida
segue a área padrão; tarefas sem teto usam o orçamento próprio do agente ou, se ele estiver "no padrão", o do workspace (e acompanham
as mudanças). A tela mostra quem está no padrão e o que difere. Membros só leem.

### User Story 3 - Memória (Priority: P2)
O agente guarda fatos pela ferramenta `remember`. A tela de memória mostra o que cada agente guardou (e o que pessoas adicionaram), com
filtro por agente e busca; quem gerencia agentes adiciona, corrige e apaga; "esquecer em todas" apaga um termo de todas as memórias do
workspace e ambiente (pedido do titular). Cada edição por pessoas vai para a auditoria, sem guardar o termo esquecido.

## Requirements *(mandatory)*
- **FR-001**: Migração `0022_settings_memory.sql`: `agent_defaults`, `agents.run_budget_micros`, `agent_memories` (RLS FORCE) e
  `wwa_run_remember` pelo aluguel da execução.
- **FR-002**: API `settings.*` e `memory.*` (ler com `agents.run`, mudar com `agents.manage`).
- **FR-003**: Telas `/ajustes`, `/ajustes/padroes` e `/ajustes/memoria`.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, membro e admin veem seções diferentes; mudar o padrão e ver um agente novo seguir (área e orçamento).

# Feature Specification: Mapa Vivo básico com as lentes Conhecimento e Trabalho e visão em lista (fase E6-008)

**Feature Branch**: `100-mapa-vivo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-008; spec 100; doc 25 (um mapa, duas lentes; toda ligação com recibo; agentes propõem; visão em lista equivalente).
Base: execuções e cadeia (specs 010, 152), agentes animados e áreas (spec 119). Fora desta fase: wiki viva e Modelo Canônico (E3-005,
depende da chave de modelo, docs/99 #18), modelos por setor, ingestão de documentos, e-mails e ERP, revisão em cartas, pergunte ao mapa,
jardim, missões, arrastar arquivos e voz.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - O que se sabe de um cliente (Priority: P1)
A pessoa anota entidades (cliente, produto, contrato, processo, pessoa), fatos sobre elas e ligações entre elas. Ao clicar num cliente, o
painel mostra o que se sabe, cada afirmação com o recibo (quem anotou e quando; para agentes, a execução).

### User Story 2 - Quais agentes trabalham nele (Priority: P1)
A lente Trabalho mostra os agentes que trabalham em cada entidade: execuções ativas ou das últimas 24 horas que citam o nome dela ou que
propuseram algo sobre ela, com o estado e a tarefa.

### User Story 3 - Propostas de agentes (Priority: P2)
O agente propõe entidades, fatos e ligações pela ferramenta `map_propose` (com a execução como recibo); a proposta aparece marcada até
quem gerencia agentes aceitar ou recusar.

### User Story 4 - Visão em lista (Priority: P1)
A mesma informação em tabela (acessível, densa, celular).

## Requirements *(mandatory)*
- **FR-001**: Migração `0023_living_map.sql` (entidades, fatos, ligações com recibo e status; RLS FORCE) e `wwa_run_map_propose`.
- **FR-002**: API `map.get`, `map.addEntity`, `map.addLink` (`agents.run`) e `map.decide` (`agents.manage`).
- **FR-003**: Tela `/mapa` com as duas lentes no mesmo canvas, filtro, painel e lista.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, abrir o Mapa Vivo, clicar num cliente e ver o que se sabe dele (com recibo) e quais agentes trabalham nele.

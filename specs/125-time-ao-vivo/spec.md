# Feature Specification: Time ao vivo com Órbita, Lista e modo TV (fase E6-003)

**Feature Branch**: `125-time-ao-vivo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-003; spec 125; doc 32 (três visões dos mesmos dados, regras "só evento real se mexe", "cada um vê o que pode ver",
"acessível por padrão", "leve"). Base: execuções, delegação e cadeia de quem pediu (specs 010, 152), aprovações (spec 111), agentes
animados e áreas (spec 119), diretório (spec 133). Fora desta fase: Escritório isométrico e replay (spec 126), canais e sistemas como nós
(uso de conexão), sync por revisão do `client-runtime` (a tela lê a projeção a cada 1,5 s), WebGL, filtros por área, departamento ou time.

## Contexto
Empresas querem **ver** o time de agentes: quem está ativo, quem passa trabalho para quem e onde o trabalho está parado. A regra que nos
separa de um grafo decorativo: **tudo o que se mexe é um evento real**.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Órbita com agentes trabalhando (Priority: P1)
O Chefe fica no centro, as áreas em órbita e as pessoas na borda. Linhas são pedidos (pessoa → agente), delegações (agente → agente),
entregas de volta e pedidos de aprovação (agente → pessoa, na cor da decisão humana). A espessura é o volume da janela; um losango viaja
pela linha quando chega um evento novo; fila acumulada vira gargalo com "fila: N · há X min"; agente bloqueado ganha contorno de erro.

### User Story 2 - Lista e painel (Priority: P1)
A mesma informação em tabela (agente, estado, tarefa, com quem troca, há quanto tempo, o que espera). Escolher um agente numa visão
seleciona na outra e abre o painel lateral.

### User Story 3 - Modo TV (Priority: P2)
Tela cheia para a parede: números e estados, nunca o conteúdo (sem tarefas, pessoas só com as iniciais). Precisa da permissão `live.tv`.

### Edge Cases
- Nada acontecendo: nenhuma linha, nada se mexe.
- Muitos agentes: a Órbita mostra todos até 12; acima disso, só quem tem algo acontecendo (até 20) e "+N em pausa"; a Lista mostra todos.
- Movimento reduzido: o losango não viaja; o estado muda sem deslocamento.

## Requirements *(mandatory)*
- **FR-001**: Projeção pura `projectLiveTeam` (nós, arestas com contagem, fila, idade e gargalo; indicadores).
- **FR-002**: API `live.team` (`agents.run`) e `live.tv` (`live.tv`, sem conteúdo).
- **FR-003**: Tela "Ao vivo" com Órbita, Lista, painel e modo TV.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, a delegação do Chefe e o pedido de aprovação aparecem como linhas na Órbita e na Lista; o modo TV não mostra
  o conteúdo das tarefas nem nomes de pessoas.

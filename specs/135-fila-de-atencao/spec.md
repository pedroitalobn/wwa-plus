# Feature Specification: Fila de atenção única (fase E4-004)

**Feature Branch**: `135-fila-de-atencao` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-22

**Status**: Em implementação

**Input**: feature E4-004; spec 135; doc 35 (fila de atenção) e ADR 090. Base: aprovações (111), pedidos de assistentes (116), handoff (015),
correções do Cérebro (117), propostas do Mapa (100), revisão cruzada (132). Fora desta fase: push, Live Activity e app nativo (docs/99 #16),
Ilha do desktop (136), itens de outros workspaces na mesma lista, resumo por e-mail.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tudo o que espera por mim num lugar só (Priority: P1)
A pessoa abre o inbox e vê primeiro o que precisa dela, na ordem: aprovações, pedidos de assistentes conectados, tarefas que travaram,
mensagens de conversas que ela assumiu, entregas a conferir e propostas do Cérebro e do Mapa. O que espera há mais tempo vem antes.

### User Story 2 - Resolver em um lugar e sumir de todos (Priority: P1)
A pessoa aprova pelo navegador do celular e o item some do inbox aberto no computador em segundos, sem recarregar. Vale para outra pessoa que
também podia aprovar.

### User Story 3 - Saber que algo espera, de qualquer tela (Priority: P2)
O menu mostra quantos itens esperam. No celular, uma pílula no topo leva ao inbox. O título da aba também conta.

### Edge Cases
- Quem não pode decidir não recebe o pedido na fila.
- Tarefa que travou some quando a conversa segue com uma mensagem nova ou quando a pessoa diz que já viu; para outra pessoa, continua.
- Resposta comum de conversa não vira item: a pessoa já estava lendo. Entram a entrega de rotina que precisa conferir e a que os revisores não
  aprovaram.
- Tarefa delegada por outro agente que falha não vira item: quem trata é o agente que delegou.

## Requirements *(mandatory)*
- **FR-001**: Migração `0038_attention.sql`: `attention_seen` por pessoa, com RLS; só a própria pessoa lê e marca.
- **FR-002**: A fila é uma projeção dos dados de origem. Não existe cópia do estado para sincronizar.
- **FR-003**: API `attention.list` e `attention.seen` com `agents.run`; itens de decisão só com `agents.manage`. MCP `attention_list`.
- **FR-004**: Cada item traz só o necessário para decidir e o caminho para a origem; nunca segredo nem erro técnico.
- **FR-005**: O app pode ser instalado na tela inicial do celular (manifesto e ícones).

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, com o trabalhador real e duas janelas: gerar um pedido, aprovar na janela de celular e ver o item sumir da janela de
  computador em até 5 segundos, sem recarregar.
- **SC-002**: Uma tarefa que estourou o teto aparece na fila, some para quem disse que viu e continua para o outro responsável.
- **SC-003**: O mesmo roteiro dá respostas iguais na memória e no Postgres.

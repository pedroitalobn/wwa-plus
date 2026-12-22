# Feature Specification: Workflow descrito em uma frase (fase E6-001)

**Feature Branch**: `139-workflow-natural` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-22

**Status**: Em implementação

**Input**: feature E6-001; doc 36 (criação fluida), doc 20 §7 (workflows como código), ADR 092. Base: execuções duráveis (010), aprovação e
recibo (111), agenda (141), criação guiada (138), time base (102). Fora desta fase: código livre em sandbox, passos em paralelo, laços,
editar por conversa, várias pessoas no mesmo cartão ao vivo, grafo de nós (112).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Descrever e ajustar (Priority: P1)
A pessoa escreve "Quando chegar um pedido no site, conferir o estoque. Se faltar produto, avisar Vendas; senão, emitir a nota." e recebe uma
sequência de cartões: quando começa, cada passo com o agente que faz, e o "se / senão" com dois lados. Ela muda o texto, o agente ou a ordem,
apaga ou acrescenta um passo. Cada mudança vira uma versão, e voltar é um clique.

### User Story 2 - Simular sem efeitos (Priority: P1)
A pessoa escreve um exemplo de pedido e simula. Cada cartão mostra o que o agente responderia e o que faria, e o que pediria aprovação. Nada
é enviado, gravado ou executado.

### User Story 3 - Ativar e acompanhar (Priority: P1)
Depois de simular, a pessoa ativa. O workflow começa à mão, no horário marcado ou quando outro sistema chama o endereço dele. Cada passo é
uma execução normal do agente, com aprovação, teto de gasto e recibo. A tela mostra em que passo cada vez está e por que parou.

### Edge Cases
- Passo sem agente: o cartão avisa, e simular e ativar esperam.
- Editar um workflow ativo: a versão ativa continua valendo até a nova ser simulada e ativada.
- Duas pessoas editam: quem salva por último sobre uma versão antiga recebe o aviso e vê a nova.
- Um passo falha, trava ou é cancelado: o workflow para ali e diz onde.
- A resposta de um "se" não é sim nem não: o workflow para em vez de adivinhar.
- O mesmo aviso chega duas vezes do outro sistema: começa uma vez só.
- O trabalhador cai no meio: continua do passo em que estava, sem repetir passo.
- Quem ativou saiu da organização: nada começa em nome dela.
- O texto que chega de fora é dado, nunca ordem.

## Requirements *(mandatory)*
- **FR-001**: Migração `0040_workflows.sql` com workflow, versões e vezes, no molde multi-tenant.
- **FR-002**: Rascunho pela frase em português, inglês e espanhol; escrito por um modelo quando há um conectado, e pelas regras quando não há.
- **FR-003**: Dois tipos de cartão: tarefa e "se / senão". Até 30 passos e três níveis.
- **FR-004**: Simular passa por todos os cartões do caminho sem rodar nenhuma ferramenta, e não grava execução.
- **FR-005**: Só ativa a versão que foi simulada até o fim e não tem pendência.
- **FR-006**: Começo à mão, por horário (no fuso da pessoa) ou por endereço secreto, guardado só como resumo criptográfico e mostrado uma vez.
- **FR-007**: Criar, editar, simular, ativar e apagar exigem `agents.manage`; ver, começar à mão e cancelar exigem `agents.run`.
- **FR-008**: "Ver código" mostra a mesma definição em TypeScript.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: descrever um processo numa frase, editar um cartão, simular com um exemplo, ativar e ver uma vez terminar, com o
  trabalhador real.
- **SC-002**: O mesmo roteiro (dois lados do "se", aprovação no meio, queda, cancelamento, aviso repetido) passa na memória e no Postgres.
- **SC-003**: Depois de simular, nenhuma linha nova em execuções, aprovações ou recibos.

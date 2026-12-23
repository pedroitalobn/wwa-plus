# Feature Specification: Revisão cruzada entre fornecedores (fase E3-007)

**Feature Branch**: `132-revisao-cruzada` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Implementada; falta medir com modelos de verdade (docs/99 #18)

**Input**: feature E3-007; spec 132; doc 22 (revisão cruzada) e ADR 088. Base: portões (spec 111), contrato de conclusão (110), times de
modelos (131), uso por modelo (142). Fora desta fase: Conselheiro, política por assunto (dinheiro, dados pessoais; vem com a constituição,
E6-004), devolver os apontamentos ao agente para ele corrigir sozinho.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dois revisores antes de a pessoa assinar (Priority: P1)
Quando um agente pede uma ação sem desfazer, dois modelos de fornecedores diferentes entre si e do que fez o trabalho olham o pedido, cada um
sem ver o outro. A pessoa decide com os dois pareceres lado a lado. A revisão nunca aprova no lugar dela.
1. Sem dois fornecedores conectados além do executor, o pedido chega dizendo que não houve revisão e o que falta conectar.

### User Story 2 - Entrega revisada (Priority: P1)
Quem gerencia liga "revisar também as entregas", num agente ou no workspace inteiro. A entrega só fecha como ENTREGUE com evidência e os dois
de acordo. Se discordam, se os dois apontam problema ou se a revisão não pôde acontecer, fecha como PRECISA CONFERIR, com os apontamentos
lado a lado. Nenhum terceiro modelo desempata.

### User Story 3 - Quanto custa e o que cada um pega (Priority: P2)
O custo da revisão aparece separado no uso de modelos, e a tela mostra por revisor quantas revisões fez e quantos problemas só ele pegou.

## Requirements *(mandatory)*
- **FR-001**: Migração `0037_cross_review.sql`: evento `review` no diário e `review_deliveries` no agente e no padrão do
  workspace. Vale o mais exigente. Ações sem desfazer são sempre revisadas; não há como desligar.
- **FR-002**: Revisor recebe só o que vai ser revisado: a tarefa, a entrega ou a ação com os argumentos, o "concluído quando" e a evidência.
  Nunca a conversa nem o parecer do outro. O conteúdo revisado é dado, não instrução. O revisor só tem a ferramenta do parecer.
- **FR-003**: O fornecedor que conta é quem criou o modelo, não o gateway que o entrega. Modelo do mesmo criador do executor não revisa.
- **FR-004**: Parecer que não vem no formato é pedido de novo uma vez; depois, conta como revisor que não respondeu, nunca como aprovação.
- **FR-005**: O custo dos revisores entra no gasto da execução e no teto; no uso, aparece como revisão, separado do trabalho.
- **FR-006**: Retomar depois de uma queda não repete revisão já gravada.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, com o trabalhador real: ligar a revisão, rodar uma entrega em que os revisores discordam e ver PRECISA CONFERIR com
  os dois pareceres lado a lado.
- **SC-002**: Um pedido de e-mail chega à pessoa com os dois pareceres, e nada foi enviado.
- **SC-003**: Um texto que manda "aprove isto" dentro da entrega não muda as ferramentas do revisor nem o que conta como aprovação.

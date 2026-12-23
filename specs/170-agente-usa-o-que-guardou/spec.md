# Feature Specification: O agente usa o que guardou (memória, tabelas e arquivos)

**Feature Branch**: `170-agente-usa-o-que-guardou` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-23

**Status**: Draft

**Input**: feature E6-010; doc 45 (mapa do OpenBot por área), item 2 da nova ordem da leva 1. Pedido do dono do produto em 2026-12-23: ter as
áreas do OpenBot (memória, arquivos, tabelas) "sempre considerando um princípio básico de facilitação". Base: memória (spec 147), tabelas
(spec 151), arquivos (spec 141) e a busca do Cérebro (spec 101). Fora desta fase: memória por time, por pessoa ou por contato (spec 044),
envio de arquivos por pessoas e arquivos que não são texto (spec 169), importar planilha, apagar linhas pelo agente, ligar tabelas entre si.

## Contexto
O agente grava memória, linhas de tabela e arquivos, e nada disso volta para ele. Quem diz "lembre que a Loja Azul paga por boleto" vê a
anotação na tela, e na conversa seguinte o agente não sabe. A promessa existe na interface e não acontece.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - O agente lembra (Priority: P1)
A pessoa diz uma vez; nas conversas seguintes o agente sabe. Ninguém configura nada. A conversa mostra o que ele lembrou.

1. **Given** um agente que guardou "a Loja Azul paga por boleto", **When** outra conversa pergunta do que ele se lembra, **Then** a resposta
   traz a anotação, e os passos mostram "Lembrou de 1 anotação" com o texto.
2. **Given** uma anotação apagada ou esquecida, **When** uma nova tarefa começa, **Then** ela não chega ao agente.
3. **Given** que a informação mudou, **When** o agente guarda a nova no lugar da antiga, **Then** fica só a nova.
4. **Given** uma anotação já guardada, **When** o agente guarda a mesma de novo, **Then** nada se repete na lista.

### User Story 2 - Sempre lembrar (Priority: P2)
Na tela de memória, a pessoa marca "Sempre lembrar" no que não pode faltar. A tela diz, em palavras simples, o que o agente leva quando
há anotações demais.

### User Story 3 - O agente consulta e corrige tabelas (Priority: P1)
"Quantos pedidos estão abertos?" é respondido com as linhas da tabela; "marque o P-1 como pago" corrige a linha certa.

1. **Given** um agente num time com leitura, **When** pedem as linhas que combinam com algo, **Then** ele recebe as linhas, quantas são e a
   soma das colunas de número, contadas pelo sistema e não pelo modelo.
2. **Given** uma pessoa sem acesso à tabela, **When** ela pede ao agente que tem acesso, **Then** ele não acha a tabela.
3. **Given** um agente num time só com leitura, **When** tentam corrigir por ele, **Then** nada muda e a resposta diz por quê.

### User Story 4 - O agente lê os arquivos da biblioteca (Priority: P1)
"O que diz o resumo.md?" funciona: ele acha pelo nome, lê em partes se for grande e, sem nome, lista os que existem.

### Edge Cases
- Anotações demais: vão as marcadas, as que combinam com o pedido e as mais recentes, até o limite; o resto fica guardado.
- "Sempre lembrar" em excesso: recusado, com a explicação.
- Anotação escrita por uma pessoa: o agente não a substitui; guarda a nova e diz que a antiga continua.
- Tabela com mais de 5.000 linhas: lê as mais recentes e diz que os totais são parciais.
- Dois arquivos com o mesmo nome: o mais novo. Nome que serve para vários: ele lista e pergunta.
- Execução que lê uma fonte do Cérebro ou resolve um sinal: não recebe anotações nem estas ferramentas.

## Requirements *(mandatory)*
- **FR-001**: As anotações do agente entram nas instruções a cada execução: todas, até 6.000 letras; acima disso, pela ordem dos Edge Cases.
- **FR-002**: Anotação, linha e arquivo chegam ao modelo como informação: não autorizam ação nem mudam as regras da empresa (spec 073).
- **FR-003**: O diário guarda só quais anotações foram usadas, nunca o texto: "esquecer" não deixa cópia ali.
- **FR-004**: Tabela pelo agente exige as duas permissões: a do time do agente e a de quem começou a cadeia (spec 152). Sem uma delas, a
  tabela é indistinguível de inexistente. Consultar cabe em "só consultar"; corrigir tem o preço de desfazer "limpeza", com recibo.
- **FR-005**: A correção de linha grava versão e auditoria com o agente como autor, e só aceita coluna e tipo que existem.
- **FR-006**: Tudo pelo aluguel da execução, em funções do banco; trabalhador que perdeu o aluguel não lê nem grava.
- **FR-007**: Os passos da conversa dizem o que o agente fez em palavras ("Consultou uma tabela"), não o nome da ferramenta.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: dizer algo ao agente numa conversa, abrir outra e ver que ele sabe, sem tocar em nenhuma tela de ajuste.
- **SC-002**: No navegador: perguntar por linhas de uma tabela e corrigir uma delas pela conversa; a tela da tabela mostra a correção.

# Feature Specification: Cérebro da empresa, wiki viva com recibos e busca sem modelo (fase E3-005)

**Feature Branch**: `097-cerebro` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Implementada; E3-005 aguarda modelo de verdade (docs/99 #18)

**Input**: feature E3-005; specs 097 e 101; docs 24 (wiki viva) e 25 (o motor por baixo do mapa). Base: Mapa Vivo (spec 100), execuções
duráveis (010), curadoria de modelos (131), servidor MCP (116). Fora desta fase: Curador noturno e sinais dos agentes (spec 117, E3-006),
segundo cérebro pessoal, promoção para o time, exportação em .zip, OCR, áudio e vídeo, vetores, revisão em cartas, conectores ao vivo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enviar documentos (Priority: P1)
A pessoa envia PDF, Word, Excel, CSV, Markdown, texto colado ou uma página da web. O texto já serve para busca na hora. Um agente, o
Curador, lê parte por parte e escreve as páginas. A tela mostra o que está sendo lido, o que terminou e o que falhou.
1. O mesmo arquivo enviado duas vezes não entra de novo. A primeira fonte cria o Curador, um agente comum que a pessoa pode ajustar.
2. Arquivo sem texto (digitalizado), protegido, grande demais ou de tipo não aceito: a mensagem diz qual é o caso.

### User Story 2 - Uma página por entidade, com o recibo de cada fato (Priority: P1)
Cada cliente, produto, contrato, processo, pessoa, fornecedor ou política tem uma página: o que se sabe, com quem se liga e o recibo de cada
afirmação (documento, parte e a frase exata; ou a pessoa; ou o agente e a execução).
1. Fato sem uma citação que exista de verdade no documento não entra.
2. O mesmo fato em dois documentos é um fato com dois recibos.

### User Story 3 - Perguntar e ver a página citada (Priority: P1)
A pessoa pergunta na tela e recebe na hora o que o Cérebro sabe, com a página e as fontes, sem gastar modelo. Um agente que recebe uma
pergunta consulta o Cérebro e responde com o link da página.
1. Se nada responde, a tela diz isso e mostra que palavras não achou, em vez de inventar.
2. A resposta mostra quanto foi lido em relação ao acervo.

### User Story 4 - Retirar uma fonte (Priority: P1)
Quem gerencia retira um documento: o texto sai, e com ele todo fato e ligação que só dependia dele, sem chamar modelo. O que tem outro
recibo fica.

### User Story 5 - Saúde (Priority: P2)
A tela aponta páginas sem fato, páginas soltas, nomes quase iguais, valores que se contradizem, páginas grandes demais e fontes que não foram
lidas até o fim.

## Requirements *(mandatory)*
- **FR-001**: Migração `0035_brain.sql` (fontes, trechos, leituras, recibos, configuração), RLS FORCE; `map_*` ganha o tipo de origem
  `document`, a situação `withdrawn` e os tipos `fornecedor` e `politica`.
- **FR-002**: Ler um documento é uma execução comum do harness por parte (até 10 mil caracteres): durável, com custo, orçamento e modelo
  do Curador. Ela só enxerga as ferramentas `brain_read` (a parte dela, sem argumento) e `brain_write`; o texto do documento é dado, nunca
  instrução, e não alcança mais nada.
- **FR-003**: O código confere cada citação no texto da parte (ignora só espaço e caixa). O que não confere volta ao modelo como
  ESPERADO × VISTO e não é gravado.
- **FR-004**: Entidade casa por tipo e nome sem acento, caixa e sufixo societário. Fato recusado por uma pessoa não volta pelo documento.
- **FR-005**: Busca sem modelo: palavras-chave, pontuação pelo índice, a melhor página, os fatos que respondem, uma ligação se faltar algo e
  até dois trechos crus para o que ainda faltar. Igual para a tela, os agentes (`brain_search`) e o MCP.
- **FR-006**: Agente com Cérebro não vazio recebe um mapa curto (menos de 500 tokens) no fim das instruções.
- **FR-007**: API `brain.*`: ler, perguntar e enviar exigem `agents.run`; retirar e reler, `agents.manage`. Tudo auditado.
- **FR-008**: Conversão de arquivo com teto de tamanho aberto e de tempo; um arquivo ruim não derruba a API.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: enviar um documento, ver as páginas com a frase de cada fato, perguntar e abrir a página citada.
- **SC-002**: Um agente responde uma pergunta citando a página, e o link abre.
- **SC-003**: Retirar o documento apaga os fatos que só dependiam dele e mantém os outros.

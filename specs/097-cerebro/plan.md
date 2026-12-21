# Implementation Plan: Cérebro da empresa (E3-005)

**Spec**: `specs/097-cerebro/spec.md` · **Confiança**: 8/10 (falta provar a leitura com um modelo de verdade)

## Decisões
- **R1. A wiki é o Mapa.** Página = `map_entities`; fatos e ligações já têm recibo. Uma segunda tabela de páginas criaria duas verdades.
- **R2. Ler é uma execução por parte**, não uma conversa longa: cada parte entra uma vez no contexto, falha sozinha e pode ser refeita.
- **R3. `purpose` na execução** (`task`, `brain_reading`) decide as ferramentas no runner, não o texto do prompt: é o que impede um
  documento de mandar o agente fazer outra coisa.
- **R4. Citação conferida por código.** O modelo propõe, o texto prova. Dispensa um segundo modelo para checar.
- **R5. Busca em dois tempos**: o Postgres traz candidatos por texto (`tsvector` sem acento, prefixo), e a função pura `recall` ordena
  (BM25) e escolhe. A memória e o banco usam a mesma `recall`.
- **R6. Word e Excel lidos aqui** (zip e XML com teto de descompressão do `node:zlib`); PDF com `unpdf` (MIT) num thread separada (`worker_threads`), com teto de memória e de tempo,
  com tempo máximo.
- **R7. Retirar apaga o texto de verdade** (trechos e recibos); a fonte fica só com nome e data, para a auditoria.
- **Alternativas recusadas**: vetores já (doc 24: texto e ligações resolvem a maior parte; entram como desempate); um `index.md` em disco
  (o índice é a própria tabela e nunca fica desatualizado).

## Armadilhas
- Nome com acento e "Ltda": casar por `wwa_name_key`, igual em SQL e TypeScript.
- Trabalhador cai depois de gravar: o recibo é único por fato, fonte e parte, então repetir não duplica.
- Fonte retirada no meio da leitura: a gravação confere e não escreve nada.
- O agente pode citar um link que não veio da busca: a página responde "não existe", sem vazar outro workspace.

## Constitution Check
RLS e auditoria na mesma transação; menor privilégio para texto de terceiros; nada é inventado: sem fonte, sem fato.

## Portões
`pnpm validate` · núcleo · banco · leitura de arquivos com arquivos ruins · e2e com o trabalhador.

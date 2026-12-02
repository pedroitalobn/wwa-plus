# Implementation Plan: Artefatos de tipo (E5-005)

**Branch**: `121-artefatos-de-tipo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0026`. Núcleo `artifacts/`: listar, abrir com versões e comentários, comentar (insere a execução de revisão do agente com o
trecho, o comentário e o conteúdo atual e liga o comentário a ela) e exportar pela porta. Ferramenta `artifact_write` (cria ou grava a
próxima versão; a função do banco marca como aplicados os comentários ligados à execução). Simulado: "Faça um relatório/uma apresentação/um
documento sobre X" e a revisão (troca o trecho quando o comentário diz `troque por "..."`, senão anota o comentário no trecho).
Adaptador de exportação com as cores Papel do design system. API e tela.

## Decisões (research)
- **R1 · Conteúdo em markdown simples, desenho pelo tipo**: o agente escreve títulos, listas e parágrafos; o tipo valida e desenha na tela,
  no PDF e no PPTX. É o que o doc 31 chama de "o tipo cuida do visual, o agente escreve só os dados".
- **R2 · Comentário = execução do agente**: o ajuste passa pelo mesmo harness (orçamento, diário, recibos), e a versão nova registra a
  execução e a nota do ajuste.
- **R3 · Exportação no servidor**, por adaptador: os mesmos arquivos servem à tela, à API pública e aos agentes depois. PDF com as fontes
  padrão (WinAnsi; caractere fora dele vira "?" em vez de falhar).
- **R4 · Versões nunca se apagam**; a diferença na tela compara as linhas com a versão anterior.

## Portões
`pnpm validate` · adaptador (PDF válido, PPTX com um slide por seção) · banco · API · e2e (seleção do trecho, versão 2, downloads).

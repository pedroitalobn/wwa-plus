# Implementation Plan: Time ao vivo (E6-003)

**Branch**: `125-time-ao-vivo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Core `live/`: `projectLiveTeam` (função pura) e `liveTeam` (lê agentes, execuções da janela, aprovações pendentes e nomes de pessoas).
Armazenamento: `listLiveRuns(since)` (ativas, da janela e a mais recente de cada agente) e `listPersonNames()`. Permissão nova `live.tv`
(dono, admin e analista). Contrato `live.team` e `live.tv`. Web: rota `/ao-vivo` com Órbita (SVG para órbitas e linhas, avatares da
spec 119 nos nós), Lista, painel e modo TV.

## Decisões (research)
- **R1 · Projeção pura no núcleo**: a mesma função vai servir ao replay e ao Escritório (spec 126) e é testável sem banco.
- **R2 · Leitura a cada 1,5 s** enquanto o `client-runtime` (sync por revisão, doc 09) não existe; o losango viaja quando o `lastAt` de
  uma linha muda entre leituras, então só evento real se mexe.
- **R3 · Modo TV redigido no servidor**: o conteúdo nunca sai da API (`task: null`, iniciais), não só escondido na tela.
- **R4 · Estado do nó** pela mesma prioridade da spec 119 (aprovação > trabalho > fila > mais recente).

## Portões
`pnpm validate` · projeção (unitário) · banco (RLS, nomes) · API (linhas e redação) · e2e (Órbita, Lista, painel, TV).

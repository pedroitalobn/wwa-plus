# Implementation Plan: Interface do modo cloud

**Branch**: `118-interface-conversa` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
`apps/web/src/shell.tsx` vira casca com barra lateral (`sidebar.tsx`), rotas `home.tsx` e `conversation.tsx`. Sem dependência nova.

## Decisões (research)
- **R1 · Uma casca só.** Web e desktop usam a mesma SPA; a casca não importa nada do host.
- **R2 · `data-testid` preservados.** Os testes de ponta a ponta mudam só o caminho até a tela, nunca o que conferem.
- **R3 · Permissão manda no menu**, como antes.

## Portões
`pnpm validate` · e2e completo · capturas no Roxo, no Papel e no celular.

# Implementation Plan: Galeria (E5-003)

**Branch**: `137-galeria` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0018_gallery.sql`: catálogo da plataforma com itens oficiais (texto nos três idiomas, versões com pacote, impressão calculada
pelo banco, revisão e execuções gravadas) e `gallery_installations` por workspace. Core `gallery/`: listar com filtro, detalhe com as
versões, instalar (só aprovada) criando o agente e o recibo, auditado. API e tela.

## Decisões (research)
- **R1 · Experimentar = execuções gravadas** (doc 23): mostra o que o agente faz sem gastar tokens e sem criar nada.
- **R2 · Impressão pelo banco**: `sha256` do pacote em JSON (`jsonb` normaliza a ordem das chaves); o recibo guarda a impressão da versão
  instalada, e uma versão nunca muda depois de publicada (gatilho recusa alteração do pacote).
- **R3 · Só versão aprovada instala**; a lista mostra a aprovada mais recente.
- **R4 · Catálogo é da plataforma** (sem tenant): o papel da aplicação só lê.

## Portões
`pnpm validate` · core · banco (versão imutável, só aprovada instala, recibo com RLS) · API · e2e.

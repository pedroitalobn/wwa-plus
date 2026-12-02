# Implementation Plan: API pública (E2-004)

**Branch**: `007-api-publica` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0007_api_keys.sql`: `api_keys` (molde de `notes`, presa a workspace e ambiente, só o hash do segredo) e `idempotency_records`.
Busca da chave pelo hash numa função `SECURITY DEFINER` (a chave chega antes do contexto). Identidade com escopo e fixação de
workspace e ambiente; `authorize` passa a intersectar o escopo. Contrato público com rotas REST servido pelo `OpenAPIHandler` do oRPC em
`/v1`, com idempotência e versão por data num middleware da API.

## Decisões (research)

- **R1 · REST pelo mesmo contrato**: `@orpc/openapi` (MIT) serve procedimentos com `.route({ method, path })`; o documento sai do
  `OpenAPIGenerator` com o conversor Zod 4. Um contrato público pequeno (`publicContract`) evita expor rotas internas.
- **R2 · Segredo**: `wwa_<ambiente>_` + 32 bytes aleatórios em base62; guardamos SHA-256 (segredo de alta entropia não precisa de hash
  lento) e o prefixo de 12 caracteres.
- **R3 · Escopo no `authorize`**: um ponto só; a interseção acontece a cada pedido, então perder a permissão derruba a chave junto.
- **R4 · Idempotência**: registro com estado `pending` inserido antes da operação (único por chave de API e chave de idempotência); a
  segunda chamada concorrente recebe `409`; ao terminar guarda status e corpo.

## Portões

`pnpm validate` · testes de banco (chave presa ao workspace e ambiente, hash, revogação) · teste do roteador · testes da `/v1` ·
e2e dos três passos.

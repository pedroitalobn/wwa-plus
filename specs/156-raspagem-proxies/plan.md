# Implementation Plan: Raspagem com Crawl4AI e proxies personalizados

**Branch**: `156-raspagem-proxies` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

## Summary

Worker Python (`apps/scraper`) com Crawl4AI 0.9.6 e aiohttp (dependências do próprio Crawl4AI), API interna com token e guarda SSRF;
no TypeScript, porta `WebScraper` e `SecretBox` no core, provedores `scraping/crawl4ai` (cliente HTTP) e `secrets/local` (AES-256-GCM em
envelope), migração `0002_web.sql` com `proxy_profiles` no molde da spec 002, contrato `web` e `proxies`, tela "Web" no workspace e
`wwa raspar`.

## Technical Context

**Language/Version**: TypeScript 7 / Node 22.18 (API, core, adaptadores, web, CLI); **Python 3.12+** só no worker (exceção da ADR 099)

**Primary Dependencies**: Crawl4AI 0.9.6 (Apache-2.0), aiohttp (já vem com o Crawl4AI), Playwright Chromium; nada novo no TypeScript

**Storage**: Postgres (`proxy_profiles` com RLS `FORCE`); credenciais cifradas em `text` (formato `v1.<chave embrulhada>.<iv>.<texto cifrado>`)

**Testing**: pytest no worker (SSRF, token, validação, raspagem real de página local com e sem proxy de teste); Vitest no TypeScript;
testes de banco; e2e com worker no CI

**Constraints**: o worker não acessa o banco nem a rede interna; credenciais só em memória no pedido; tempo limite de 60 s

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| I · Pronto antes de configurável | `pnpm dev` sobe o worker quando há Python e `uv`; sem eles, avisa e a raspagem responde "indisponível" | ✅ |
| II · Todas as superfícies | Contrato único; web, desktop (mesma SPA) e CLI | ✅ |
| IV · Agnóstico | Porta `WebScraper` e `SecretBox`; Crawl4AI e `node:crypto` só nos provedores | ✅ |
| V · Multi-tenant | `proxy_profiles` no molde com RLS `FORCE`; credenciais com envelope encryption; auditoria | ✅ |
| X · Global | Textos nos três catálogos | ✅ |
| XIV · Simplicidade | Worker de ~200 linhas sobre a biblioteca, sem servidor extra | ✅ (com exceção abaixo) |

## Project Structure

```text
apps/scraper/                         # worker Python (pyproject com uv), package.json só com propósito, dono e scripts
├── src/wwa_scraper/{server,ssrf,crawl}.py
└── tests/test_*.py
packages/db/migrations/0002_web.sql   # proxy_profiles
packages/core/src/web/                # tipos, portas WebScraper e SecretBox, validação de URL, programas
packages/adapters/src/providers/scraping/crawl4ai/   # cliente HTTP do worker
packages/adapters/src/providers/secrets/local/       # AES-256-GCM em envelope
packages/contracts/src/web.ts         # web.scrape, proxies.*
apps/api, apps/web, apps/cli          # handlers, tela "Web", wwa raspar
```

## Portões de validação

| Portão | Comando | Passa quando |
|---|---|---|
| Worker | `cd apps/scraper && uv run pytest` | SSRF, token, validação e raspagem real com proxy de teste |
| Tudo | `pnpm validate` | Verde, incluindo a verificação de RLS da `0002_web.sql` |
| Banco | `WWA_TEST_DATABASE_URL=... pnpm --filter @wwa/adapters test` | Perfis isolados por tenant, credenciais cifradas no banco |
| Ponta a ponta | `pnpm e2e` com worker e banco | Raspar pela tela e cadastrar perfil |

## Armadilhas

- O servidor pronto do Crawl4AI recusa proxy por pedido (0.9): por isso a biblioteca no worker.
- O Chromium ignora proxy para `localhost`: o teste de proxy usa o IP da máquina, não `127.0.0.1`.
- `ipaddress` do Python considera 192.0.2.0/24 e afins privados: testes locais usam `WWA_SCRAPER_ALLOW_INTERNAL=true`, nunca em produção.
- Abrir um navegador por pedido custa ~0,5 s: o worker reaproveita um crawler por proxy (cache pequeno).

## Nota de confiança

**7/10**. Riscos: navegador no CI, tempo de instalação do Crawl4AI, SOCKS5 com autenticação no Chromium (não suportado nativamente pelo
Chromium: registrado como limitação; HTTP/HTTPS com autenticação funcionam).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Worker em Python | O Crawl4AI é Python e o servidor pronto não aceita proxy por pedido | Servidor por perfil de proxy é pesado; reescrever em TypeScript atrasa e perde o ecossistema |
| Chave mestra em variável de ambiente | Cofre com KMS é spec própria | Guardar senha em claro viola o art. V; a porta `SecretBox` permite trocar pelo KMS depois |

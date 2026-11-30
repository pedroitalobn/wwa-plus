# Tasks: Raspagem com Crawl4AI e proxies personalizados

**Input**: `specs/156-raspagem-proxies/` · **Tests**: pedidos pela spec (SC-001 a SC-004)

## Phase 1: Setup

- [x] T001 `apps/scraper` com `pyproject.toml` (uv, Crawl4AI 0.9.6, pytest), `package.json` com propósito, dono e scripts, `.python-version`
- [ ] T002 Variáveis `WWA_SCRAPER_URL`, `WWA_SCRAPER_TOKEN`, `WWA_SECRETS_KEY` no `.env` de desenvolvimento (`tools/dev/src/env.ts`)

## Phase 2: Foundational

- [x] T003 Worker: guarda SSRF em `apps/scraper/src/wwa_scraper/ssrf.py` com testes
- [x] T004 Worker: servidor aiohttp (`/health`, `/scrape`, `/proxy-test`), token, validação e cache de crawler por proxy em `server.py` e `crawl.py`, com testes reais (página local, proxy de teste)
- [x] T005 Core `packages/core/src/web/`: tipos, portas `WebScraper` e `SecretBox`, validação de URL, erros
- [x] T006 Provedores `scraping/crawl4ai` e `secrets/local` com testes

## Phase 3: User Story 1 - Ler uma página (P1) 🎯 MVP

- [ ] T007 [US1] Programa `scrapePage` (validação, perfil, auditoria `web.scraped`) com testes
- [ ] T008 [US1] Contrato `web.scrape`, handler na API e testes de contrato
- [ ] T009 [US1] CLI `wwa raspar <url>` com testes
- [ ] T010 [US1] Tela "Web" no workspace (URL → título, Markdown e links)

## Phase 4: User Story 2 - Proxies personalizados (P1)

- [x] T011 [US2] Migração `0002_web.sql` (`proxy_profiles` no molde, padrão único por workspace e ambiente) e testes de banco
- [x] T012 [US2] Perfis no core, no provedor Postgres e no armazenamento em memória (criar, listar sem segredo, remover, padrão)
- [ ] T013 [US2] Contrato `proxies.*`, handlers, teste de perfil e testes de contrato
- [ ] T014 [US2] Seção de proxies na tela "Web" (cadastrar, testar, padrão, remover) e escolha do perfil na raspagem

## Phase 5: Polish

- [ ] T015 `pnpm dev` sobe o worker quando há `uv`; CI com job do worker e e2e com worker
- [ ] T016 Quickstart verificado, `progress.md` da spec, `features.json` (E2-009) só com verificação real

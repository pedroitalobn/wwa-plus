# Progresso da spec 156 · Raspagem com Crawl4AI e proxies personalizados

## Feito (T001–T016)
- Plano: doc 41, ADR 099 (proposta), backlog, feature E2-009, decisões em `docs/99` (#8 a #10).
- Worker `apps/scraper` (Python 3.13, uv): Crawl4AI 0.9.6 como biblioteca, aiohttp, token interno, guarda SSRF depois de resolver o DNS
  e após redirecionamento, Markdown sem menu, rodapé e barras laterais (o conteúdo de `<header>` fica), um crawler por proxy reaproveitado.
- Core: portas `WebScraper` e `SecretBox`, validação de URL, `scrapePage` (perfil padrão, nenhum ou escolhido), perfis de proxy, auditoria
  `web.scraped`, `proxy_profile.created`, `proxy_profile.deleted`.
- Banco: `0002_web.sql` com `proxy_profiles` no molde da spec 002 (RLS `FORCE`), um padrão por workspace e ambiente, credenciais só cifradas.
- Adaptadores: cofre local AES-256-GCM em envelope; cliente HTTP do worker.
- Contrato `web.scrape` e `proxies.*`, tela "Web", `wwa raspar`; `pnpm dev` gera token e chave mestra e sobe o worker quando há `uv`.
- CI: job do worker (ruff e pytest com Chromium) e e2e com worker obrigatório.

## Verificação
| O quê | Resultado |
|---|---|
| Worker com Chromium real | ✅ 33 testes, aqui e no CI: direto, por proxy com usuário e senha, senha errada, proxy fora do ar, SSRF |
| Ponta a ponta local (Postgres, API, worker, navegador) | ✅ perfil com senha cadastrado, testado e usado como padrão (pedidos no registro do proxy de teste); senha nunca na tela e cifrada no banco; destino interno recusado; auditoria |
| CLI | ✅ pelo perfil padrão o pedido passa pelo proxy; `--sem-proxy` não passa; interno recusado com código 5 |
| Página pública | ✅ só no CI: o worker raspou `example.com` (esta sessão não tem internet) |
| Testes automatizados | core 45, adaptadores 29 (20 com Postgres), API 34, CLI 12, e2e 7 |

## Decisões e achados
- O servidor pronto do Crawl4AI 0.9 recusa proxy por pedido; por isso a biblioteca num worker próprio (ADR 099).
- O Chromium não autentica em SOCKS5: o sistema recusa SOCKS5 com senha já no cadastro, com mensagem clara.
- O CI revelou que descartar `<header>` tirava o título de artigos do Markdown; corrigido com teste.
- A URL de verificação de perfil é configurável (`WWA_PROXY_TEST_URL`, padrão um serviço que devolve o IP de saída).

## Depende do dono do produto
- `docs/99` #8 (aprovar a ADR 099), #9 (CloakBrowser) e #10 (revisão jurídica). Nada disso bloqueia o que foi entregue.

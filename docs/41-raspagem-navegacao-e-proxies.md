# 41 · Raspagem, navegação na web e proxies personalizados

Agentes de empresa precisam ler a web todo dia: pesquisar concorrentes, acompanhar preços e estoques, montar listas de leads, ler
catálogos, notícias e editais, e trazer isso como contexto limpo para o Cérebro (doc 24). E muitas empresas precisam que esse tráfego
**saia pelos proxies delas**: IP fixo liberado por um parceiro, um país ou cidade específicos, a rede corporativa, ou um provedor de
proxies que elas já contratam. O WWA+ tem um sistema de raspagem e navegação com **motores trocáveis** e **perfis de proxy por workspace**.

## O que os agentes fazem com isso

| Capacidade | Como | Fase |
|---|---|---|
| **Ler uma página** | URL → Markdown limpo (sem menu e rodapé), título, links e metadados, pronto para o modelo | MVP |
| **Capturar** | Captura de tela e PDF da página, guardados nos arquivos do workspace | MVP |
| **Extrair dados** | Esquema JSON por seletores CSS/XPath ou pelo modelo da conta do agente (custo na conta do cliente) | MVP |
| **Rastrear um site** | A partir de uma URL: profundidade, limite de páginas, sitemap, mesmo domínio | v0.2 |
| **Monitorar** | Rotina que relê páginas, compara com a versão anterior e avisa o que mudou (doc 32, rotinas) | v0.2 |
| **Navegar e agir** | Login, formulários e cliques com perfis de navegador por agente (doc 37) e portões de ação; usa os mesmos proxies | v0.2 |

## Motores (atrás de adaptadores, constitution art. IV)

| Motor | Licença | Papel | Situação |
|---|---|---|---|
| **Crawl4AI** (biblioteca Python) | Apache-2.0 | Padrão: página → Markdown/JSON, links, capturas; aceita **proxy por raspagem** | Implementado no worker de raspagem (spec 156) |
| **Chromium do Playwright** | Apache-2.0 / BSD | Navegador que o Crawl4AI controla dentro do worker | Junto do Crawl4AI |
| **CloakBrowser** | Wrapper MIT; o **Chromium modificado exige chave de licença** (gratuita: uma sessão por vez; plano Pro pago para escala) | Navegador furtivo **opcional**, para sites que bloqueiam automação legítima; roda com a **chave do próprio cliente** | Proposta: depende de decisão (docs/99 #9) |
| Serviços comerciais (Crawl4AI Cloud, Firecrawl, ScrapingBee, Web Unlockers) | Comerciais | Conectores "traga sua conta", quando o cliente preferir terceirizar | Depois |

Por que um worker nosso e não o servidor pronto do Crawl4AI: desde a versão 0.9, o servidor do Crawl4AI aceita **um único proxy de
saída por servidor** (`CRAWL4AI_UPSTREAM_PROXY`) e recusa `proxy_config`, cookies e cabeçalhos por pedido. Proxies por workspace exigiriam
um servidor por perfil. A **biblioteca** aceita o proxy em cada navegação; o worker usa a biblioteca e mantém as nossas regras na frente.

## Arquitetura

```
agente / tela / CLI ──► API (web.scrape) ──► core: política + tenant + auditoria ──► porta WebScraper
                                                                          │
                                    packages/adapters/src/providers/scraping/crawl4ai (cliente HTTP)
                                                                          │  token interno
                                                       apps/scraper (worker Python + Crawl4AI + Chromium)
                                                                          │  proxy do perfil
                                                                       internet
```

- **`apps/scraper`**: worker Python, a única exceção ao TypeScript (o motor é Python), sem acesso ao banco nem a segredos além do que
  chega em cada pedido; API HTTP interna com token. Recebe URL, formatos e o proxy já resolvido; devolve o resultado.
- **Guarda contra SSRF**: recusa URLs para IP privado, loopback, link-local e metadados de nuvem depois de resolver o DNS, na API e de novo
  no worker; em produção o worker roda numa rede que só sai para a internet (defesa em profundidade).
- **Escala**: pool de workers com fila (NATS) e limite de navegadores por worker; em desenvolvimento, um processo.

## Proxies personalizados

- **Perfil de proxy** por workspace (ou por organização, herdado pelos workspaces): nome, tipo (HTTP, HTTPS ou SOCKS5), um ou mais
  servidores, credenciais **no cofre** (envelope encryption, constitution art. V), rotação (a cada raspagem ou sessão fixa por N minutos),
  país ou região, domínios em que vale, e qual é o padrão do workspace.
- **Origem do proxy**: o da própria empresa (IP fixo, rede corporativa), um provedor contratado pelo cliente ("traga seu proxy"), ou
  proxies WWA+ cobrados em créditos (depois).
- **Testar perfil**: um botão confere a conexão e mostra o IP de saída e o país.
- **Uso**: pedidos e volume por perfil no painel de uso.
- Usuário e senha do proxy **nunca** chegam ao modelo, aos logs nem à tela depois de salvos.

## Regras de uso (governança)

- `robots.txt` respeitado por padrão; desligar é decisão do admin, com motivo e auditoria.
- Limite de pedidos por domínio e identificação do robô por padrão; listas de domínios permitidos e bloqueados por organização.
- **Navegação furtiva** (CloakBrowser): desligada por padrão; o admin liga com aceite de termos (como o WhatsApp não oficial, ADR 037).
  Nunca para burlar login, paywall ou CAPTCHA de terceiros, nem para coletar dados pessoais sem base legal.
- Dados pessoais raspados entram com classificação e retenção (LGPD e GDPR).
- Toda raspagem é auditada: quem ou qual agente, URL, perfil de proxy, resultado.
- Custo: tempo de navegador em créditos de plataforma; proxy de terceiro na conta do cliente.

## Telas

- **Ajustes do workspace → Navegação e proxies**: perfis, teste, padrão do workspace e uso.
- **Ajustes da organização → Políticas da web**: domínios permitidos e bloqueados, `robots.txt`, navegação furtiva.
- Na conversa e na Ilha (doc 35), o agente narra "Lendo concorrente.com.br pelo proxy SP" com o link da captura.

## Fases

- **MVP**: worker com Crawl4AI, `web.scrape` (Markdown, título, links), guarda SSRF, auditoria, perfis de proxy com credenciais cifradas,
  teste de perfil, `wwa scrape` na CLI (spec 156).
- **v0.2**: rastreamento de site, extração estruturada, monitoramento por rotina, navegação interativa com os mesmos proxies,
  CloakBrowser (se aprovado), pool autoescalado.

Decisão registrada na ADR 099 (doc 04). Backlog: spec 156.

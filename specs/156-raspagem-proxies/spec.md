# Feature Specification: Raspagem com Crawl4AI e proxies personalizados

**Feature Branch**: `156-raspagem-proxies` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: "Um ponto para colocar no plano: sistema de scraping, configuração de proxies personalizados. Use repos de scraping e navegação
como CloakBrowser. Implemente o Crawl4AI." Desenho em [docs/41](../../docs/41-raspagem-navegacao-e-proxies.md); ADR 099 (proposta).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ler uma página como Markdown (Priority: P1)

Uma pessoa (e depois um agente) informa uma URL e recebe o conteúdo principal da página em Markdown limpo, com título e links, pela tela,
pela API e pela CLI. Cada raspagem fica na auditoria do workspace.

**Why this priority**: é o uso que destrava pesquisa, monitoramento e contexto para os agentes.

**Independent Test**: raspar uma página conhecida e conferir título, Markdown sem menu nem rodapé e os links; ver a entrada na auditoria.

**Acceptance Scenarios**:

1. **Given** uma URL pública, **When** a pessoa pede a raspagem, **Then** recebe título, Markdown e links internos e externos.
2. **Given** uma URL para endereço interno (loopback, rede privada, link-local, metadados de nuvem), **Then** a raspagem é recusada antes
   de abrir o navegador, com mensagem traduzida.
3. **Given** o worker de raspagem fora do ar, **Then** a resposta é "indisponível" traduzida, sem detalhe técnico.

---

### User Story 2 - Proxies personalizados (Priority: P1)

Quem administra o workspace cadastra perfis de proxy (HTTP, HTTPS ou SOCKS5, servidor, usuário e senha), marca um como padrão, testa e
vê as raspagens saírem por ele. A senha nunca volta para a tela.

**Why this priority**: é o pedido explícito: empresas precisam sair pelos próprios proxies (IP fixo, país, rede corporativa, provedor
contratado).

**Independent Test**: cadastrar um perfil apontando para um proxy que registra os pedidos, testar, raspar e ver o pedido no registro do
proxy; listar e conferir que a senha não aparece.

**Acceptance Scenarios**:

1. **Given** um perfil com credenciais, **When** é listado, **Then** aparece com `hasCredentials: true` e sem usuário nem senha.
2. **Given** um perfil padrão, **When** a pessoa raspa sem escolher perfil, **Then** a raspagem sai por ele; escolhendo outro, sai pelo
   escolhido; escolhendo "sem proxy", sai direto.
3. **Given** um perfil de outro workspace ou ambiente, **Then** é "não encontrado", como na spec 002.
4. **Given** o banco, **Then** a senha está cifrada (envelope: chave de dados por segredo, embrulhada pela chave mestra).

### Edge Cases

- URL com usuário e senha embutidos, esquema diferente de http/https ou maior que 2.048 caracteres: recusada.
- Página que demora: tempo limite por raspagem (padrão 30 s, máximo 60 s), resposta "tempo esgotado".
- Proxy que recusa a conexão: erro "proxy indisponível" traduzido, e o teste do perfil mostra a falha.
- Markdown muito grande: cortado em 200.000 caracteres com indicação de corte.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O motor MUST ser o Crawl4AI usado como biblioteca num worker próprio (`apps/scraper`), com proxy por raspagem (ADR 099).
- **FR-002**: O worker MUST exigir token interno, validar a entrada e recusar destinos internos depois de resolver o DNS (SSRF), com
  exceção só por configuração explícita fora de produção.
- **FR-003**: A API MUST validar a URL (esquema, credenciais embutidas, tamanho, endereços literais internos) antes de chamar o worker.
- **FR-004**: O acesso ao worker MUST ficar atrás da porta `WebScraper` no core e do provedor `providers/scraping/crawl4ai` (art. IV).
- **FR-005**: Perfis de proxy MUST seguir o molde de tabela de negócio da spec 002 (tenant, RLS `FORCE`, auditoria).
- **FR-006**: Usuário e senha do proxy MUST ser guardados cifrados pela porta `SecretBox` (envelope encryption, AES-256-GCM) e nunca
  devolvidos pela API nem escritos em log.
- **FR-007**: Toda raspagem, criação e remoção de perfil MUST gravar auditoria (`web.scraped`, `proxy_profile.created`,
  `proxy_profile.deleted`).
- **FR-008**: MUST existir `web.scrape`, `proxies.list`, `proxies.create`, `proxies.remove`, `proxies.test` no contrato, tela no web e
  `wwa raspar` na CLI; textos em pt-BR, en e es.
- **FR-009**: O teste de perfil MUST abrir uma URL de verificação configurável pelo proxy e mostrar o resultado (sucesso, tempo e o
  texto devolvido, que nos serviços de verificação é o IP de saída).

### Key Entities

- **ProxyProfile**: nome, tipo (`http`, `https`, `socks5`), servidor (`host:porta`), credenciais cifradas, padrão do workspace.
- **ScrapeResult**: URL final, código HTTP, título, Markdown (com indicação de corte), links internos e externos, perfil usado, duração.

## Success Criteria *(mandatory)*

- **SC-001**: Uma página de teste vira Markdown com título e links corretos em menos de 10 s no worker local.
- **SC-002**: 100% das raspagens com perfil passam pelo proxy do perfil (comprovado no registro do proxy de teste).
- **SC-003**: 0 credenciais de proxy em respostas da API, logs ou no banco em texto claro.
- **SC-004**: 100% dos destinos internos de teste são recusados na API ou no worker.

## Assumptions

- Cofre de produção (KMS) chega numa spec própria; aqui a chave mestra vem de `WWA_SECRETS_KEY` (gerada no `.env` de desenvolvimento) atrás
  da porta `SecretBox`, para trocar pelo KMS sem mexer no resto.
- Tela, CLI e API nesta fatia; a ferramenta para agentes entra com o runtime de agentes (E3), usando a mesma porta.
- Rastreamento de sites, extração estruturada, monitoramento, navegação interativa e CloakBrowser ficam para a v0.2 (doc 41).

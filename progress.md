# progress.md

Diário do trabalho longo de construção do WWA+. Cada sessão acrescenta uma entrada no fim; nada é apagado.

## Objetivo (suposição registrada)

O pedido de inicialização chegou com o objetivo em branco (`{GOAL}`). Assumido, pelo contexto da conversa: **construir o WWA+ conforme o
plano em `docs/00-plano-resumido.md` (docs 01–40 e ADRs 001–097 aprovadas), começando pelo MVP núcleo, etapas E1 a E6**. Se o objetivo for
outro, corrigir esta seção e o `features.json` antes da próxima sessão de código.

## Roteiro de cada sessão de código

1. `pwd` e conferir o repositório; ler este arquivo, `AGENTS.md` e `features.json`; `git log --oneline -20` e `git status`.
2. Rodar `./init.sh`. Se algo estiver quebrado, consertar isso antes de qualquer feature.
3. Pegar a feature de maior prioridade com `"passes": false` (ordem do arquivo, que segue as etapas E1→E6) e seguir o fluxo do Spec Kit da
   spec correspondente (spec → plan → tasks → código).
4. Implementar só essa feature; verificar com os passos do item, como uma pessoa faria; só então marcar `"passes": true`.
5. Commitar citando o id da feature; acrescentar uma entrada aqui (o que fez, o que verificou, o que vem depois, o que surpreendeu).

## 2026-11-30 · Sessão de inicialização

**O que existe**
- Desenho completo do produto em `docs/` (40 documentos, resumo no doc 00), 98 ADRs em `docs/04-arquitetura.md` (001–097 aprovadas, 098
  proposta), backlog de 155 specs em `specs/README.md`, constituição do Spec Kit em `.specify/memory/constitution.md` e a spec 001 escrita
  (`specs/001-monorepo-foundation/spec.md`), ainda sem plano técnico.
- Esqueleto de ferramentas, sem nenhuma funcionalidade de produto: workspace pnpm (`apps/*`, `packages/*`, `tools/*`), Turborepo, TypeScript
  7, Biome 2, Vitest 5, todos já decididos no plano (ADRs 001 e 002, doc 04).
- `tools/harness`: `check-features` (formato, ids únicos e **proibição de apagar features** em relação ao último commit) e `check-links`
  (links relativos dos docs), com testes.
- `AGENTS.md` (e `CLAUDE.md` apontando para ele), `init.sh`, este arquivo, `features.json` com 47 features ponta a ponta do MVP núcleo, todas
  `"passes": false`.
- `.claude/settings.json`: regras que negam ler ou editar `.env`, force-push, `reset --hard` e deploy ou migração de produção; pedem
  confirmação para mexer no CI e nas próprias regras; hook de parada que exige `pnpm validate` verde; lembrete depois de compactação.

**Comandos verificados nesta sessão** (Linux, Node 22.23.5, pnpm 10.28.0)
- `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:features`, `pnpm check:links`, `pnpm validate` e `./init.sh`: rodaram
  e passaram aqui.
- **Não verificado**: macOS e Windows; o hook de parada e o lembrete pós-compactação em uso real (dependem do Claude Code ler o
  `.claude/settings.json` numa sessão nova); CI no GitHub (ainda não existe workflow).

**O que ainda é desconhecido**
- O plano técnico da spec 001 (estrutura exata de apps e pacotes, Effect, oRPC, Hono, banco local para desenvolvimento, Playwright) ainda vai
  ser feito com `/speckit-plan`; o esqueleto atual pode mudar nesse plano.
- Pendência do dono do produto (doc 99): merchant of record dos parceiros (a ADR 098 foi aprovada em 30/11/2026).
- A ordem fina dentro de cada etapa e as dependências entre features: seguir o `specs/README.md`.
- O CI no GitHub, segredos de ambiente e serviços externos (Postgres, NATS, provedores) não estão configurados.

**Próximo passo**
- Feature `E1-001`: rodar `/speckit-plan` na spec 001, depois `/speckit-tasks` e implementar o monorepo com os apps de exemplo.

## 2026-11-30 · Sessão de código 1 (spec 001, histórias 1 e parte da fundação)

**Feito**
- ADR 098 aprovada; plano técnico da spec 001 (`plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`) e `tasks.md`.
- T001–T025: esqueleto dos 8 apps e 12 pacotes com propósito e dono (`check:manifests`); i18n pt-BR/en/es sem dependências; tokens WWA;
  contrato `system.status` (oRPC + Zod); core em Effect com portas de saúde; provedores Postgres e NATS só em `adapters/providers`; API Hono;
  SDK tipado; web React + TanStack; CLI `wwa status`; desktop Electron com ponte tipada; `compose.yaml`; `pnpm dev`, `dev:stop`, `dev:reset`;
  Playwright ponta a ponta.

**Verificado aqui (Linux, sem Docker)**
- `pnpm validate` verde; `pnpm e2e` verde (status vindo da API real, três idiomas, dois modos).
- API contra um Postgres 16 real na porta 5433: banco `ok`, mensageria `unavailable` (não há NATS nesta sessão), geral `degraded`.
- `pnpm wwa status` (texto, `--json`, `--lang`, código 1 degradado, 2 sem API).
- Desktop aberto sob Xvfb com Playwright: mostra o status, `window.wwa.getRuntimeInfo()` responde, `require` não existe na interface.
- `pnpm dev --sem-servicos`: sobe API e web, pula o desktop sem tela, e a mensagem de porta ocupada aparece em pt-BR.

**Não verificado**
- `pnpm dev` com Docker (compose com Postgres e NATS), macOS e Windows: fica para o CI (US4) e para uma máquina com Docker. Por isso a
  feature `E1-001` continua `"passes": false`.

**Próximo**
- Spec 001, histórias 2 a 6 (T026–T048): contrato `system.echo` e testes de contrato, verificador de fronteiras, CI, verificador de i18n,
  convenções por área.

## 2026-11-30 · Sessão de código 2 (spec 001 concluída)

**Feito**
- T026–T048: `system.echo` e testes de contrato e de tipos; verificadores `check:boundaries`, `check:deps`, `check:i18n`, `check:context`
  (todos no `validate`); Turborepo com dependências e cache; CI em Linux, macOS e Windows com Gitleaks, audit e Playwright; AGENTS.md por
  área, `.claude/rules/`, `examples/`, comandos `/prime-*` e `/validate`; `specs/001-monorepo-foundation/progress.md`.

**Verificado aqui**
- Quickstart inteiro num clone limpo, sem Docker (detalhes em `specs/001-monorepo-foundation/progress.md`): `./init.sh` verde,
  `pnpm dev --sem-servicos`, web e desktop (Xvfb) e CLI mostram o mesmo status da API com Postgres 16 real; cada verificador recusa o
  exemplo que viola com arquivo, regra e correção; `pnpm e2e` verde.
- **E1-001 marcada como passando.** O caminho com Docker (`pnpm dev` com containers) segue sem verificação nesta sessão.

**Não verificado**
- CI no GitHub (três sistemas) e a recusa de uma violação pelo CI: E1-002 e E1-003 continuam `false` até o primeiro PR rodar.

**Próximo**
- Ver o CI do PR; depois a spec 002 (tenancy, E1-004).

## 2026-11-30 · Sessão de código 3 (CI provado, spec 002 concluída)

**Feito**
- `main` criada (no commit do harness) e PR em rascunho pedroitalobn/wwa-plus#1 com toda a construção.
- CI corrigido para Windows (`.gitattributes` com LF) e job de segurança; cada verificador num passo próprio.
- Spec 002 (tenancy) inteira, T001–T027: migração com RLS `FORCE`, executor, semente, core em Effect, provedor Postgres, contrato, API,
  SDK, telas no web e no desktop, `wwa contexto`, e2e e job `banco` no CI. Detalhes em `specs/002-tenancy/progress.md`.

**Verificado**
- **E1-002**: CI verde em Linux, macOS e Windows no PR; o commit de prova com `pg` importado na interface foi recusado nos três sistemas
  com `fornecedor-fora-de-adapters` e a correção (run 46400839982), depois revertido.
- **E1-003**: troca de idioma nas telas (e2e); o commit de prova com texto solto foi recusado nos três sistemas só no passo de i18n
  (run 46401204051). A prova revelou um defeito no `check:i18n` (prosa com pontuação passava), corrigido com testes.
- **E1-004**: isolamento entre organizações e ambientes provado no banco (17 testes, aqui e no CI), na API (mesmo 404 para id alheio e
  inexistente), na tela (web e desktop) e no e2e com banco no CI.

**Não verificado**
- `pnpm dev` com Docker (sem Docker nesta sessão).

**Próximo**
- Spec 003 (identidade e acesso: auth próprio, E1-005), que substitui a identidade de desenvolvimento.

## 2026-11-30 · Sessão de código 4 (merge do #1 e raspagem com proxies, spec 156)

**Feito**
- PR pedroitalobn/wwa-plus#1 mesclado na `main` depois de corrigir três achados reais da revisão do Codex (variáveis do `.env` no
  Turborepo, loop na barra de contexto sem workspace, e2e de tenancy que pulava no CI).
- Pedido do dono do produto: raspagem e navegação com proxies personalizados. Plano (doc 41, ADR 099 em proposta, spec 156, E2-009,
  `docs/99` #8 a #10) e implementação inteira da spec 156 (detalhes em `specs/156-raspagem-proxies/progress.md`). PR
  pedroitalobn/wwa-plus#2 em rascunho.

**Verificado**
- **E2-009**: raspagem pela tela, API e CLI; perfil com usuário e senha testado e usado (pedidos no registro do proxy de teste); senha
  cifrada no banco; destino interno recusado; no CI (run 46406692718) o worker raspou `example.com` e os 7 e2e passaram.

**Próximo**
- Spec 003 (identidade e acesso, E1-005) com Better Auth 1.7.25 (MIT). Login com Google e Microsoft depende de apps OAuth do dono do
  produto (registrar em `docs/99` ao chegar lá).

## 2026-11-30 · Sessão de código 5 (spec 003, identidade e acesso)

**Feito**
- Spec 003 inteira (T001–T015) com Better Auth 1.7.25: conta por e-mail com confirmação, senha, passkey, 2FA TOTP com códigos de
  recuperação, 2FA exigível pela organização, sessões, Google e Microsoft prontos para quando houver credenciais. Detalhes em
  `specs/003-identidade-acesso/progress.md`.

**Verificado**
- API com Postgres real e e2e no navegador (passkey em autenticador WebAuthn virtual, 2FA pedido no login seguinte).

**Bloqueado (decisão do dono do produto)**
- **E1-005** não passa ainda: o passo "entrar com Google" precisa do app OAuth (`docs/99` #11). Também pendentes #8 a #10 e #12.
- O loop foi parado aqui, como pede o roteiro, por depender do dono do produto.

## 2026-11-30 · Sessão de código 6 (spec 004, funções e permissões)

**Feito**
- PR pedroitalobn/wwa-plus#2 mesclado; spec 004 inteira (T001–T009): `authz.can()` no core, tabelas de roles, funções e atribuições com
  RLS, permissão declarada em toda rota da API, tela "Acessos", telas que escondem o que a pessoa não pode e `wwa permissoes`. Detalhes em
  `specs/004-funcoes-permissoes/progress.md`. PR pedroitalobn/wwa-plus#3 em rascunho.

**Verificado**
- **E1-006**: testes de banco com Postgres real, teste do roteador (toda rota com permissão recusa quem não tem) e e2e no navegador
  (Supervisor no Atendimento vê a auditoria, no E-commerce não; membro comum não vê Acessos; remover a atribuição vale na hora).

**Próximo**
- E1-007 (spec 133, times e departamentos). Para o dono do produto: o role padrão deixa de valer para quem recebe qualquer função (ver
  "Achados" da spec 004).

## 2026-11-30 · Sessão de código 7 (spec 133, fase E1: diretório, times e régua)

**Feito**
- PR pedroitalobn/wwa-plus#3 mesclado (dois achados do Codex corrigidos antes: Acessos pelo nível da organização e a gestão sem
  `members.read`). Spec 133 na fase E1 (T001–T008): diretório com pessoas e agentes, departamentos em árvore, times, régua de
  visibilidade aplicada pelo banco nas anotações e a seção "Departamentos e times" na tela Acessos. Detalhes em
  `specs/133-diretorio-membros/progress.md`. PR pedroitalobn/wwa-plus#4 em rascunho.

**Verificado**
- **E1-007**: testes de banco (a régua falha sem a política), teste do roteador com as 9 rotas novas, teste pela API e e2e no navegador
  (Duda vê a anotação do Caio só enquanto estão no mesmo time).

**Próximo**
- E1-008 em diante, na ordem do `features.json`.

## 2026-11-30 · Sessão de código 8 (spec 005, planos e créditos)

**Feito**
- PR pedroitalobn/wwa-plus#4 mesclado (achado do Codex corrigido antes: mudanças de pai de departamento em fila por organização).
- `docs/99` #13 e #14 respondidas pelo dono do produto (catálogo proposto; Stripe). Spec 005 na fase E2-001 (T001–T007): planos, conta de
  cobrança com titular, ledger de créditos, raspagem que debita, bloqueio sem saldo, Stripe e provedor simulado, tela "Cobrança".
  Detalhes em `specs/005-planos-creditos/progress.md`. PR pedroitalobn/wwa-plus#5 em rascunho.

**Verificado**
- Débito e bloqueio do Free (core, banco, API); assinatura pelo provedor simulado no navegador; adaptador Stripe offline contra corpos no
  formato documentado.

**Bloqueado**
- **E2-001** não passa ainda: assinar em modo de teste da Stripe precisa da chave de teste no ambiente (o dono do produto a cadastra nas
  configurações do ambiente; esta sessão não consegue pedir a credencial).

## 2026-12-01 · Sessão de código 9 (plano de hosts e spec 007, API pública)

**Feito**
- Pedido do dono do produto: plano de **hosts da organização compartilhados**, **VPS plug and play** e **Auditoria e Uso** (doc 42,
  ADR 100 em proposta, specs 157–159, features E3-009, E3-010 e E6-009, `docs/99` #15).
- Spec 007 na fase E2-004: chaves de API com escopo, REST em `/v1` com OpenAPI, idempotência, versão por data e webhooks assinados.
  Detalhes em `specs/007-api-publica/progress.md`.

**Verificado**
- **E2-004**: banco, API e e2e no navegador (chave de leitura, 403 na escrita, uma só anotação com a mesma Idempotency-Key, webhook
  assinado chegando a um receptor local).

- Spec 008 na fase E2-007: backoffice em `apps/admin` com staff, organizações, impersonação somente leitura com motivo e aviso ao
  cliente. Detalhes em `specs/008-backoffice/progress.md`. **E2-007** passa (banco, API e e2e).

**Próximo**
- E2-005, E2-006 e E2-008 dependem do harness (E3-001) e de uma chave de modelo de IA para verificar; E2-001 da chave de teste da
  Stripe e E1-005 do app OAuth do Google (pendências do dono do produto).

## 2026-12-01 · Sessão de código 10 (spec 010, execuções duráveis)

**Feito**
- Spec 010 completa (T001–T006): agentes e execuções com diário de eventos, aluguel com fencing no banco, trabalhador em `apps/worker`,
  API `agents.*`/`runs.*` e tela "Agentes". Detalhes em `specs/010-execucoes-duraveis/progress.md`.

**Verificado**
- **E3-001** passa: tarefa longa iniciada pela tela; o trabalhador é morto no meio (SIGKILL) e outro continua do ponto em que parou,
  sem repetir passos (banco, processo real e e2e no navegador).

- Spec 043 completa: Governor (teto de gasto por execução) e Supervisor (o mesmo resultado duas vezes escala para a pessoa), no
  kernel e fora do modelo. Detalhes em `specs/043-governor-supervisor/progress.md`. **E3-004** passa (kernel, banco e e2e).

- Spec 111 completa: ação sem desfazer pede a assinatura de uma pessoa, recusa não roda, ação com efeito gera recibo Ed25519 auditado.
  Detalhes em `specs/111-portoes-recibos/progress.md`. **E3-003** passa (kernel, banco, API e e2e).

- Spec 110 completa: "concluído quando" verificável e fechamento ENTREGUE (com evidência) · PRECISA CONFERIR · BLOQUEADO, decidido pelo
  harness e não pelo modelo. Detalhes em `specs/110-contrato-tarefa/progress.md`. **E3-002** passa (kernel, banco, API e e2e).
- Correção de um teste instável de chave de API (troca do último caractere do segredo podia dar o mesmo segredo).

**Próximo**
- E3-008 com o modelo simulado; E3-009/010 aguardam a ADR 100 (`docs/99` #15). Seguem pendentes do dono do produto: chave
  de teste da Stripe (E2-001), chave de modelo de IA, app OAuth do Google (E1-005).

## 2026-12-01 · Sessão de código 11 (spec 152, fila de mensagens e cadeia de quem pediu)

**Feito**
- Spec 152 completa: conversas com agentes, fila editável com direcionar ou enfileirar, várias conversas por agente com limite e justiça
  entre organizações, delegação com a cadeia de quem pediu limitando a ferramenta final. Detalhes em
  `specs/152-fila-e-conversas/progress.md`.

**Verificado**
- **E3-008** passa (core, banco, API e e2e no navegador).

**Próximo**
- E3-005/006/007 dependem de modelo real para fazer sentido (wiki viva, curador, revisão entre fornecedores); E3-009/010 aguardam a
  ADR 100 (`docs/99` #15). Pendentes do dono do produto: chave de teste da Stripe (E2-001), chave de modelo de IA, app OAuth do Google
  (E1-005) e a pergunta sobre priorizar o pacote de deploy para o Dokploy.

## 2026-12-01 · Sessão de código 11 (spec 015, inbox e handoff)

**Feito**
- Spec 015 completa: inbox com aprovações e o estado de cada conversa, assumir (o agente para), responder como pessoa e devolver ao
  agente com a troca no histórico. Detalhes em `specs/015-inbox-handoff/progress.md`.

**Verificado**
- **E4-003** passa (core, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 127, gateway MCP)

**Feito**
- Spec 127 na fase E4-005: conectar servidor MCP só com a URL (com OAuth plug and play), tools com o preço de desfazer e fixação das
  definições com quarentena. Detalhes em `specs/127-gateway-mcp/progress.md`.
- `docs/99` #16 (celular nativo para a E4-004: contas Apple, Firebase e Expo, ou celular pelo navegador no v0) e #17 (deploy no
  Dokploy).

**Verificado**
- **E4-005** passa (core, adaptador, banco, API e e2e no navegador). **E4-004** fica esperando a decisão do `docs/99` #16.

## 2026-12-01 · Sessão de código 11 (spec 129, catálogo de conexões e saída de pessoas)

**Feito**
- Spec 129 na fase E4-007: saúde e alerta das conexões, conexões pessoais e desligamento de pessoas que revoga as conexões pessoais,
  remove atribuições e repassa agentes e conversas. Detalhes em `specs/129-catalogo-conexoes/progress.md`.

**Verificado**
- **E4-007** passa (core, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 137, Galeria)

**Feito**
- Spec 137 na fase E5-003: vitrine de agentes oficiais com filtro por área, experimentar pelas execuções gravadas, versões revisadas com
  impressão e replicar com recibo de instalação. Detalhes em `specs/137-galeria/progress.md`.
- `docs/99` #18: a chave de um provedor de modelo de IA e a lista das features que dependem dela (inclui o passo do Chefe na E5-001).

**Verificado**
- **E5-003** passa (core, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 134, visões de convivência)

**Feito**
- Spec 134 na fase E5-007: agente como membro do diretório, "Feito para mim", "Meus agentes" e a página do time com pessoas e agentes
  lado a lado. Detalhes em `specs/134-visoes-convivencia/progress.md`.

**Verificado**
- **E5-007** passa (core, banco, API e e2e no navegador).


## 2026-12-01 · Sessão de código 11 (spec 119, agentes animados)

**Feito**
- Spec 119 na fase E5-008: pacote `@wwa/agents-render` (18 formas por área, cores OKLCH, 12 expressões de LED), área do agente e a faixa
  "Seu time agora" com a expressão ligada ao estado real. Detalhes em `specs/119-agentes-animados/progress.md`.

**Verificado**
- **E5-008** passa (pacote, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 125, time ao vivo)

**Feito**
- Spec 125 na fase E6-003: projeção do time ao vivo, Órbita, Lista, painel e modo TV com a permissão `live.tv`. Detalhes em
  `specs/125-time-ao-vivo/progress.md`.

**Verificado**
- **E6-003** passa (projeção, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 151, tabelas da organização)

**Feito**
- Spec 151 na fase E6-006: tabelas com dono da estrutura, acesso por time, versões, exclusão lógica, exportação CSV e auditoria; agentes
  inserem pela execução quando estão num time com escrita. Detalhes em `specs/151-tabelas-organizacao/progress.md`.

**Verificado**
- **E6-006** passa (núcleo, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 147, estrutura de Ajustes)

**Feito**
- Spec 147 na fase E6-007: Ajustes por hierarquia, padrões dos agentes (área e orçamento por tarefa, "no padrão" acompanha) e a tela de
  memória com o "esquecer" em todas. Detalhes em `specs/147-estrutura-ajustes/progress.md`.

**Verificado**
- **E6-007** passa (núcleo, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 100, Mapa Vivo básico)

**Feito**
- Spec 100 na fase E6-008: entidades, fatos e ligações com recibo; agentes propõem e pessoas revisam; lentes Conhecimento e Trabalho no
  mesmo canvas e a visão em lista. Detalhes em `specs/100-mapa-vivo/progress.md`.

**Verificado**
- **E6-008** passa (núcleo, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (specs 141–143, painéis, agenda e biblioteca)

**Feito**
- Fase E6-005: ROI por área com linha de base, consumo de modelos por agente e por dia, agenda com rotinas disparadas pelo trabalhador e
  a nota de cada execução, e a biblioteca de arquivos dos agentes. Detalhes em `specs/141-paineis-agenda-biblioteca/progress.md`.

**Verificado**
- **E6-005** passa (núcleo, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (specs 148 e 149, skills e Batedor)

**Feito**
- Fase E5-004: skills por link ou arquivo com o cartão (licença, segurança, custo de contexto, ferramentas e o preço de desfazer), ativar
  em agentes (entra nas instruções na pega da execução), busca única e o Batedor sob demanda. Detalhes em
  `specs/148-skills-e-batedor/progress.md`. `docs/99` #19 com as fontes do Batedor em produção.

**Verificado**
- **E5-004** passa (núcleo, adaptador, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 11 (spec 121, artefatos de tipo)

**Feito**
- Fase E5-005: relatório, documento e apresentação escritos pelos agentes, com versões, comentários por trecho que voltam ao agente e a
  exportação em PDF e PPTX. Detalhes em `specs/121-artefatos-de-tipo/progress.md`.

**Verificado**
- **E5-005** passa (adaptador, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 12 (spec 105, onboarding com site e CNPJ)

**Feito**
- Fase E5-006: criar a organização informando site e CNPJ; a WWA lê os dados públicos (formato BrasilAPI) e a página inicial do site e
  sugere as áreas do time e as conexões com o motivo de cada uma; as áreas escolhidas viram agentes no workspace "Principal". Detalhes em
  `specs/105-onboarding-site-cnpj/progress.md`.

**Verificado**
- **E5-006** passa (núcleo, adaptador, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 12 (specs 122 e 123, mini apps)

**Feito**
- Fase E6-002: mini apps escritos pelos agentes, com as verificações antes de entregar, runtime isolado (origem opaca, sem rede, ponte pela
  API), capacidades aprovadas por uma pessoa, e a publicação fora da empresa por link com validade, aprovação e checagem de dados
  sensíveis; o visitante vê só o app. Detalhes em `specs/122-mini-apps/progress.md`.

**Verificado**
- **E6-002** passa (núcleo, banco, API e e2e no navegador).

## 2026-12-01 · Sessão de código 12 (fim do loop do v0)

**Estado**
- 29 de 51 features passam. As 22 restantes dependem de decisão ou credencial do dono do produto, todas em `docs/99`: #11 (OAuth Google e
  Microsoft, E1-005), Stripe (E2-001), #18 (chave de modelo: E2-002, E2-003, E2-005, E2-006, E2-008, E3-005 a E3-007, E5-001, E5-002,
  E6-001, E6-004), #15 (ADR 100: E3-009, E3-010, E6-009), #16 (celular, E4-004) e, registradas nesta sessão, #20 (Uniq, E4-001),
  #21 (Composio e Pipedream, E4-006) e #22 (onde roda o motor de fala, E4-002 e E5-009). O loop parou aqui.

## 2026-12-02 · Sessão de código 13 (deploy no Dokploy, docs/99 #17)

**Feito**
- `Dockerfile` (alvos `server` e `web`), `deploy/Caddyfile`, `compose.prod.yaml`, `.env.production.example` e o guia
  `docs/deploy-dokploy.md`. Gerador de segredos `apps/api/src/secrets.ts` (só módulos do Node; o guia traz o mesmo num `docker run`).
- E-mail de produção por SMTP genérico (`providers/email/smtp`, nodemailer 10.5.0, licença MIT-0); a API exige `WWA_SMTP_URL` e
  `WWA_EMAIL_FROM` em produção. Provedor indicado: MailerSend (docs/99 #12).
- `db:migrate` cria os logins da API e do auth também em produção, recusando senha com menos de 16 caracteres.

**Verificado**
- Imagens construídas aqui (com o certificado do proxy do ambiente só numa cópia local do Dockerfile) e o compose de produção no ar com um
  SMTP de teste: migrações e logins, API saudável, `/health` pela SPA, identidades de desenvolvimento desligadas (404) e o cabeçalho de
  desenvolvimento ignorado (401), semente recusada, cadastro com o e-mail chegando pelo SMTP, confirmação pelo link, onboarding e o time
  criado. Segundo deploy reaplica só o que é novo.
- Domínios: `app.wwa.plus` no `web` e `api.wwa.plus` na `api` (porta 4310); o front segue pela própria origem. Conferido: `/health` e
  `/v1/openapi.json` respondem nas duas entradas.

## 2026-12-02 · Sessão de código 13 (e-mail pela Maileroo e super admin pelo ambiente)

**Feito**
- E-mail pela API v2 da Maileroo (`providers/email/maileroo`), com SMTP como alternativa; a API escolhe pelo ambiente.
- Super admin da plataforma pelo ambiente (`WWA_SUPER_ADMIN_EMAIL`, `_NAME`, `_PASSWORD`): o `migrate` cria ou atualiza a pessoa, com e-mail
  confirmado, senha com o hash do Better Auth e o papel `super_admin`; senha nova no ambiente troca a senha e encerra as sessões.
- Backoffice no mesmo domínio do app (`/admin/`, Caddy repassa `/admin/rpc`), com o botão de entrar e o aviso de 2FA obrigatório.

**Verificado**
- Banco: criar, repetir sem mudar, trocar a senha (a antiga deixa de valer, sessões encerradas) e promover staff de outro papel.
- Compose de produção: "Super admin da plataforma criado"; `/admin/` sem sessão mostra o botão de entrar; logado sem 2FA, o aviso de
  verificação em duas etapas; depois de ligar o 2FA e entrar de novo com o código, "Você entrou como super admin" com a organização do
  cliente na lista. Senha trocada no ambiente: a antiga é recusada e a nova pede o código de 2FA.

## 2026-12-02 · Sessão de código 13 (rotas e nomes públicos em inglês, ADR 101)

**Feito**
- WWA+ multi-país: 22 rotas do web em inglês (`/sign-in`, `/security`, `/agents`, `/settings/defaults`, `/billing`…), parâmetros de URL
  (`session`, `plan`, `back`, `cancel`, `canceled`), arquivos de tela, `skills.batedor` → `skills.scout` na API e no banco (migração
  0029), comandos da CLI (`me`, `context`, `scrape`, `permissions`; `--as`, `--env`, `--no-proxy`). Textos seguem nos catálogos.
- ADR 101 em `docs/04-arquitetura.md`, regra no AGENTS.md e o `check:routes` no `validate` (vocabulário em inglês para rotas, telas e
  CLI; palavras em português que já escaparam, nos contratos da API).

**Verificado**
- `pnpm validate` verde; banco (103 testes); CLI (17); e2e completo num banco novo: 40 passaram, 2 pulados; o de skills achou o selo
  montado pelo valor (`skills.selo.scout`), corrigido e repassado.

## 2026-12-02 · Sessão de código 13 (tela de entrada nova e redirecionamento)

**Feito**
- `/sign-in` em tela cheia: palco com fumaça violeta em WebGL (shader próprio com grão, Roxo e Papel, para com `prefers-reduced-motion`),
  Órbita e "A IA executa. *Você decide.*"; formulário com entrada em foco (desfoque para nítido), mostrar senha, carregando em pontos,
  passkey, Google e Microsoft quando configurados, criar conta, e-mail enviado e 2FA, com os mesmos `data-testid`. Nada copiado dos
  componentes de referência (licença não informada); sem dependência nova.
- Órbita como componente do `@wwa/ui` (`Orbita`), fontes do design system carregadas no web e no backoffice.
- Em produção, quem abre o app sem sessão vai para `/sign-in`; com sessão, `/sign-in` volta para `/`. A decisão usa o ambiente do status
  da API (as identidades de desenvolvimento dão erro em produção e provocavam um laço de novas tentativas, achado no teste).

**Verificado**
- Capturas no Roxo, no Papel e no celular; e2e de entrada, permissões, ajustes, onboarding, cobrança e tenancy (12) passaram.
- Compose de produção: `/`, `/agents` e `/settings` sem sessão vão para `/sign-in`; entrar leva ao app; o limite de tentativas de
  entrada responde "Muitas tentativas" depois de vários logins seguidos.

## 2026-12-03 · Sessão de código 14 (entrada por usuário, celular e link, spec 164)

**Feito**
- Doc 43 (admin, usuários e infra da Uniq mapeados para o WWA+) e a spec 164 com plano e tarefas.
- Entrar com e-mail ou nome de usuário e senha, por link no e-mail, esqueci a senha e celular com código; super admin com nome de
  usuário pelo env. Detalhes em `specs/164-entrada-usuario-celular-link/progress.md`.

**Verificado**
- `pnpm validate` verde; testes de banco novos (5) e do super admin; e2e completo: 44 passaram, 2 pulados. E1-008 `true`.

**Próximo / surpresas**
- O link mágico e a entrada pelo celular do Better Auth não passam pelo 2FA: guardas próprias (mensagem sem link e 403 na verificação).
- O limite de cadastro do Better Auth é por IP; os e2e em paralelo agora mandam um IP próprio por teste.
- E1-009 (celular em produção) espera a decisão do canal, docs/99 #23.

## 2026-12-21 · Sessão de código 15 (curadoria de modelos, criação guiada e interface, specs 131, 138 e 118)

**Feito**
- Criar um agente começa pelo objetivo: o WWA+ propõe nome, área, limites, modelo com motivo e custo, e apps para conectar na hora; a
  pessoa muda o que quiser, testa e publica. Catálogo de 29 modelos com a chave de cada workspace.
- Interface nova: barra lateral com agentes e conversas, início com campo de mensagem, conversa em tela cheia, gaveta no celular.
- Detalhes em `specs/{131,138,118}*/progress.md`; agentes.chat (AGPL-3.0) registrado no doc 05 como só ideia.

**Verificado**
- `pnpm validate`; banco (adapters, API e trabalhador); e2e completo, menos o de raspagem (roda no CI).

**Próximo / surpresas**
- E2-002, E2-003 e E5-002 seguem `false`: tudo foi provado com um fornecedor de teste; falta uma chave de verdade (docs/99 #18).

## 2026-12-21 · Sessão de código 16 (uso de modelos, spec 142)

**Feito**
- Aba Consumo do Painel por fornecedor, com cada agente, e por modelo, com o que respondeu. Detalhes em `specs/142-uso-de-modelos/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e com dois fornecedores de teste. E2-008 segue `false` até uma tarefa com chave de verdade (docs/99 #18).

## 2026-12-21 · Sessão de código 17 (API de tarefas, spec 107)

**Feito**
- `/v1/responses` no formato da Responses API, com suíte de conformidade própria. Detalhes em `specs/107-api-de-tarefas/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e por curl, pela suíte e pelo SDK da OpenAI. E2-005 segue `false` até a suíte oficial do UHP (docs/99 #24).

## 2026-12-21 · Sessão de código 18 (servidor MCP, spec 116)

**Feito**
- Claude, ChatGPT, Cursor ou o terminal operam os agentes do WWA+ por MCP, com a aprovação de uma pessoa, e a parada de emergência.
  Detalhes em `specs/116-servidor-mcp/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem (roda no CI). E2-006 segue `false` até uma tarefa com chave de verdade
  (docs/99 #18).

## 2026-12-21 · Sessão de código 19 (Cérebro, spec 097)

**Feito**
- A empresa envia documentos; um agente lê e escreve uma página por cliente, produto ou regra, com a frase de onde saiu cada fato. Pergunta sem
  gastar modelo, agente que cita a página, retirada que leva o que só aquela fonte provava. Detalhes em `specs/097-cerebro/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem (roda no CI). E3-005 segue `false` até ler documentos comuns com chave de
  verdade (docs/99 #18).

## 2026-12-22 · Sessões de código 20 e 21 (sinais de conhecimento, spec 117; revisão cruzada, spec 132)

**Feito**
- Dado errado sinalizado e corrigido pelo Curador com recibo (`specs/117-*/progress.md`) e dois modelos de fornecedores diferentes revisando
  ações e entregas (`specs/132-revisao-cruzada/progress.md`).

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem. E3-006 e E3-007 seguem `false` até medir com chave de verdade (docs/99 #18).

## 2026-12-22 · Sessão de código 22 (fila de atenção, spec 135)

**Feito**
- Tudo o que espera a pessoa numa lista só, em qualquer tela; resolver em uma tira das outras. App instalável no celular. Detalhes em
  `specs/135-fila-de-atencao/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem. E4-004 segue `false` até a decisão do docs/99 #16.

## 2026-12-22 · Sessão de código 23 (time base com o Chefe, spec 102)

**Feito**
- O time nasce nos departamentos, com função e responsável, e o Chefe divide um pedido amplo entre as áreas e junta o resultado. Detalhes em
  `specs/102-time-base/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem. E5-001 segue `false` até ver a divisão com modelo de verdade (docs/99 #18).

## 2026-12-22 · Sessão de código 24 (workflow descrito em uma frase, spec 139)

**Feito**
- Da frase aos cartões editáveis, simulação sem efeitos, e o workflow ligado começa à mão, no horário ou por outro sistema. Detalhes em
  `specs/139-workflow-natural/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem. E6-001 segue `false` até ver um modelo de verdade montar os passos (docs/99 #18).

## 2026-12-22 · Sessão de código 25 (regras da empresa e Laboratório de conduta, specs 073 e 074)

**Feito**
- Regra escrita em português vira verificação que o motor aplica a toda ação e resposta, testada no Laboratório antes de publicar. Detalhes em
  `specs/073-constituicao/progress.md`.

**Verificado**
- `pnpm validate`; banco; e2e completo, menos o de raspagem. E6-004 segue `false` até ver um modelo de verdade (docs/99 #18).
- Todas as features que ainda estão `false` dependem de algo do dono do produto; a lista está no docs/99.

## 2026-12-22 · Sessão de código 26 (conversa em três colunas, spec 118)

**Feito**
- Pedido do dono do produto: agentes ou conversas à esquerda, chat no centro, o agente e o que ele produziu à direita. Detalhes em
  `specs/118-interface-conversa/progress.md`.

**Verificado**
- `pnpm validate`; e2e completo, menos o de raspagem. Nenhuma feature mudou de estado.

## 2026-12-22 · Levantamento de lacunas (Orca, OpenBot e agentes.chat)

**Feito**
- Pedido do dono do produto: comparar os três produtos com o WWA+, feature a feature, contra o código. Resultado e ordem sugerida em
  `docs/44-lacunas-orca-openbot-agentes-chat.md`. Só documento; nenhum código de produto nem feature mudou.

## 2026-12-23 · Mapa do OpenBot por área, com a facilidade de uso como régua

**Feito**
- Pedido do dono do produto. Resultado em `docs/45-mapa-openbot-por-area.md`: treze áreas com o que o OpenBot tem, a distância, o que é difícil
  na nossa tela e a versão simples a construir. Só documento.
- Achado principal: memória, tabelas e arquivos são gravados pelo agente e nunca voltam para ele. Vira o próximo item da leva 1.

## 2026-12-23 · O agente usa o que guardou (E6-010, spec 170)

**Feito**
- Segundo item da leva 1, na ordem do doc 45. As anotações entram nas instruções; `table_read`, `table_update` e `file_read`; "Sempre lembrar" na
  tela de memória; a conversa mostra o que ele lembrou e diz os passos em palavras. Migração 0042.

**Próximo**
- Página do agente em quatro partes, com editar nome, instruções e autonomia, arquivar e restaurar, e quem pode usar (doc 45, item 3).

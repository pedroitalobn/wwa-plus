# 00 · O plano do WWA+ resumido (29/11/2026)

Fotografia do plano no fim da fase de referências (atualizada em 30/11/2026). Os detalhes estão nos docs 01 a 40; as decisões, nas
ADRs 001 a 098 ([04](04-arquitetura.md)); o backlog, nas specs 001 a 155 ([specs/README.md](../specs/README.md)); o que depende do dono do produto,
no [99](99-perguntas-pendentes.md).

## O que é

O **sistema operacional de agentes da empresa**, um SaaS da wwa.today. O setup de agentes (modelo, conhecimento, canais, integrações,
governança, infraestrutura) vira configuração, e os casos mais comuns já vêm prontos: um **time base de agentes** por área, que a empresa
replica da Galeria. Roda na web, no desktop (Mac, Windows, Linux), no celular (iOS e Android, como controle remoto), na CLI `wwa`, como
código (SDK e agents as code), por API e por **MCP** ([01](01-visao-produto.md), [03](03-features.md)).

## Os diferenciais

| # | Diferencial | Em uma frase | Docs |
|---|---|---|---|
| 1 | **Contexto da empresa sem fricção** | Os agentes operam com os dados reais (ERPs, bancos, documentos) via WWA Connector, Modelo Canônico e Cérebro em wiki viva | [07](07-contexto-empresarial.md), [24](24-cerebro-wiki-viva.md), [25](25-grafos-faceis-e-ludicos.md) |
| 2 | **Harness que aprende de verdade** | O WWA+ Harness (TypeScript, a partir do desenho do Hermes) se administra sozinho e só mantém o que aprendeu depois de verificar | [10](10-harness-wwa.md) |
| 3 | **A conduta da empresa dentro dos agentes** | Constituição em camadas, compilador de política, Laboratório de conduta e, depois, adaptadores treinados com tarefas de negócio | [18](18-harness-personalizavel.md), [22](22-configuracao-dos-modelos.md) |
| 4 | **O time trabalha junto com os agentes** | Sessões, agentes, skills e entregáveis compartilhados por time e departamento | [19](19-multiplayer-e-compartilhamento.md) |
| 5 | **Fábrica de conhecimento** | Os agentes sinalizam o que falta; um Curador mantém skills, wiki e guias de acesso a dados | [24](24-cerebro-wiki-viva.md) |
| 6 | **Artefatos e mini apps** | Os agentes entregam documentos, apresentações, planilhas, painéis e mini apps prontos para usar e enviar ao cliente, com dados ao vivo e capacidades aprovadas | [31](31-artefatos-e-mini-apps.md) |

Por baixo de todos, a doutrina **harness, loop e grafo** ([28](28-harness-loop-grafo.md)): toda tarefa tem "concluído quando", ENTREGUE
exige evidência, o mesmo resultado duas vezes escala para uma pessoa, e as ações são liberadas pelo **preço de desfazer**, nunca pela
confiança do modelo.

## Decisões do dono do produto

- **TypeScript em tudo**; **MVP núcleo primeiro**, etapa a etapa, com padrão de empresa de grande porte; time de duas partes (ADR 075).
- **O custo de modelo é do cliente** (chave própria ou login na assinatura do provedor); o WWA+ cobra a plataforma em **planos em dólar
  (Free + pagos)**; créditos ficam para consumo da plataforma (ADR 074).
- **Agnóstico de modelo, de harness e de local**: WWA+ Harness ou de terceiros (Claude Code, Codex, ACP, Hermes, servidores UHP), no desktop
  ou na WWA+ Cloud, com a credencial que a pessoa escolher ([12](12-harness-local-credencial.md)); modelos de decisão como o Jev para
  filtros e portões ([22](22-configuracao-dos-modelos.md)).
- **Global desde o nascimento**: pt-BR, inglês e espanhol; Brasil, EUA e Europa; multimoeda ([14](14-global-idiomas-paises-moedas.md)).
- **Uniq.chat integrada como provedor, nunca fundida**: WhatsApp (oficial e não oficial via whatsmeow), canais, contexto e ações via
  API, webhooks e MCP ([15](15-uniq-no-fluxo.md), [16](16-conta-uniq-conectada.md)).
- **t3code só como pacotes** (MIT); **OpenBot só ideias** (licença não comercial); **OpenMausBot** (núcleo Apache-2.0) como segunda base candidata do desktop; código de terceiros só MIT, Apache ou BSD, com atribuição; o resto passa por sala limpa (ADR 094).
- Sem Obsidian: markdown por baixo, com exportação completa.

## Arquitetura em uma tela

| Camada | Escolha |
|---|---|
| Linguagem e base | TypeScript + Effect; pnpm + Turborepo; Biome |
| API | Hono + oRPC + Zod; OpenAPI 3.1; versão por data; API de tarefas compatível com o UHP; **servidor MCP gerado dos mesmos contratos** |
| Dados | Postgres (RLS, pgvector) + NATS JetStream na nuvem; SQLite no host local |
| Orquestração | Event sourcing no estilo t3code (decisão pura, transação com outbox, worker); modelo Orca (Run, DAG de Tasks, Dispatch, Mailbox) |
| Apps | React 19 + Vite + TanStack (web), Electron (desktop), Expo (mobile), CLI em binário único |
| Interface | Design system WWA (Roxo e Papel) sobre Tailwind v4 + shadcn/ui; 21st.dev curado e AI Elements redesenhados; agentes animados com 12 expressões ligadas ao estado real ([30](30-interface-e-design.md)) |
| Auth e cobrança | Auth próprio sobre Better Auth; vários provedores de pagamento (Stripe, Asaas e outros, Pix Automático) |
| Execução | Runtime multi-tenant para agentes de negócio; ambientes gerenciados na WWA+ Cloud para harnesses de terceiros; segredos injetados na saída |

Detalhes em [04](04-arquitetura.md), [08](08-workspace-desktop.md), [09](09-orquestracao-e-controle-remoto.md) e [20](20-plataforma-2027.md).

## A fundação obrigatória (dia 1)

Multi-tenant **Parceiro → Enterprise → Organizações → Workspaces** (ambientes live e test); usuários com **funções que agrupam roles**;
**times e departamentos** que definem o que cada um vê; **plano sempre atrelado a um usuário** (titular), com **créditos dentro das
assinaturas**; **API robusta com sandbox**; **backoffice** com funções de staff; **white-label**; **personalização de agentes** (nome,
avatar, voz); **agnóstico de LLM** ([06](06-fundacao-plataforma.md)).

## Os agentes

- **Time base** ([26](26-time-base-de-agentes.md)): o Chefe coordena 18 áreas (MVP: Atendimento, Comercial, Vendas, Marketing, Finanças,
  Administrativo, RH), cada uma com especialistas, constituição da área, skills, workflows, apps, listeners e métricas; transversais
  Assistente pessoal, Tarefas em massa e Comunicações.
- **Galeria** ([23](23-galeria-skills-e-agentes.md)): agentes, skills e **times por cenário** prontos para replicar (conteúdo, vídeos curtos,
  social media, prospecção, leads, vendas), com execuções gravadas sem custo, teste no sandbox e selo **Verificado** medido.
- **Plataforma 2027** ([20](20-plataforma-2027.md)): agentes como atores, filesystem com RBAC, conversa separada da sessão, listeners,
  workflows como código e apps forkáveis.

## Como vamos construir

Spec-Driven Development com o Spec Kit (constituição v0.8.0, 14 artigos) e engenharia de contexto do repositório
([27](27-engenharia-de-contexto.md)): regras em três camadas, exemplos obrigatórios, portões executáveis, nota de confiança,
`progress.md`, regras escritas duas vezes (guia e verificação).

| Etapa | Entrega |
|---|---|
| **E1 · Fundação** | Monorepo, contratos, CI, i18n trilíngue, tenancy, auth, funções e roles, diretório de membros com pessoas e agentes (specs 001–004 e o modelo da 133) |
| **E2 · Plataforma** | Planos Free + USD, conta de modelo do cliente, model gateway, API + sandbox, API de tarefas UHP, **servidor MCP**, backoffice básico, **raspagem com Crawl4AI e proxies personalizados** (doc 41) |
| **E3 · Harness e Cérebro** | WWA+ Harness básico, execuções duráveis, Cérebro, contratos de tarefa e de conclusão, portões pelo preço de desfazer, fábrica de conhecimento, times de modelos e revisão cruzada; **hosts da organização compartilhados** com times e departamentos e **VPS plug and play** (doc 42) |
| **E4 · Agentes de negócio** | Uniq (WhatsApp e canais), transcrição de áudios pelo motor de fala próprio, inbox e aprovações, fila de atenção, conexões e sites, Gateway MCP com Composio e MCP plug and play |
| **E5 · Time base e Galeria** | Chefe + 7 áreas + transversais, Galeria com replicar, onboarding que sugere o time, artefatos de tipo, agentes como membros (Feito para mim, página do time) |
| **E6 · Web completa** | Agent Studio, painéis de ROI e consumo, Mapa Vivo básico, constituição da empresa, mini apps e publicação externa, Time ao vivo (Órbita, Lista e modo TV), **Auditoria e Uso** (doc 42) |
| *Depois do núcleo* | Desktop, celular e controle remoto, multiplayer, adaptadores de harness, exportação para outros harnesses |

## O que falta para começar

- Decidir o **merchant of record** dos parceiros ([99](99-perguntas-pendentes.md)); as ADRs 001 a 098 estão aprovadas.
- Três referências que não consegui ler (post do ethanlinai, memcontext.in, Inspector do Zenox): opcionais.
- Revisão jurídica do rascunho de termos dos provedores ([juridico/01](juridico/01-termos-dos-provedores.md)).
- **O comando para construir**: começa na E1 (spec 001 → plano → tarefas → código).

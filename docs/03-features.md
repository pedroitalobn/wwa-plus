# 03 · Features e roadmap

## Conceitos do domínio

| Conceito | O que é |
|---|---|
| **Enterprise** | Grupo empresarial: políticas corporativas e cobrança consolidada. Contém organizações. |
| **Organização** | Uma empresa do grupo (CNPJ, marca, país): usuários, departamentos, times, funções, contexto da empresa. Contém workspaces. |
| **Workspace** | Espaço de operação da organização (ex.: "Atendimento SP"): agentes, canais, inbox, conhecimento, orçamento. Ambientes live/test. |
| **Usuário · Função · Role** | O usuário tem funções (cargo), cada função agrupa roles, cada role é um conjunto de permissões. |
| **Contexto da empresa** | Perfil, modelo semântico dos dados (ERP/bancos), conhecimento, memória e eventos da organização. |
| **Agente** | Persona + instruções + modelo + skills + conhecimento + guardrails. Versionado. |
| **Skill** | Capacidade que o agente usa: ferramenta MCP, conector nativo, HTTP, código em sandbox. Tem permissões declaradas. |
| **Fluxo** | Orquestração com gatilho, passos (agente, skill, condição, espera, aprovação humana, código) e saída. Execução durável. |
| **Pack** | Bundle instalável: agentes + fluxos + skills + perguntas de setup + dashboards. É o "fluxo pronto". |
| **Canal** | Por onde o agente fala: WhatsApp, webchat, e-mail, Telegram, Slack, Teams, voz, API. |
| **Conhecimento** | Fontes indexadas (arquivos, sites, Drive, Notion, ERP) com sincronização. |
| **Conversa / Execução** | Uma interação ou rodada de fluxo, com trace completo, custo e resultado. |
| **Runtime** | Onde o agente executa: cloud WWA, dedicado, self-host ou local (desktop/CLI). |

## Fundações e diferencial

Antes dos pilares abaixo, duas bases são obrigatórias desde o primeiro dia:

- **Fundação da plataforma** (multi-tenant Enterprise → Organização → Workspace, usuários/funções/roles, times e departamentos,
  cobrança e créditos, API com sandbox, backoffice, white-label, personalização de agentes, agnóstico de LLM):
  [06-fundacao-plataforma.md](06-fundacao-plataforma.md).
- **WWA+ Desktop** (workspace local-first de colegas de IA: Claude Code, Codex e agentes ACP, workspace e conversa por agente,
  filas locais, arquivos, navegador embutido, mensagens entre agentes): [08-workspace-desktop.md](08-workspace-desktop.md).
- **Camada de Contexto da Empresa** (conexão com ERPs, bancos e dados internos com o mínimo de fricção, Modelo Canônico,
  WWA Connector): [07-contexto-empresarial.md](07-contexto-empresarial.md). **É o principal diferencial do produto.**

## Pilares de features

### P1 · Onboarding plug-and-play
- Wizard "Empresa em 15 minutos": URL do site → leitura automática → proposta de persona, FAQ e base de conhecimento.
- Escolha de um Pack por objetivo ("quero atender", "quero vender", "quero cobrar"…).
- Perguntas de setup do Pack (horário, tom de voz, tabela de preços, regras de transferência).
- Conectar canal em 1 clique (WhatsApp Embedded Signup, widget com snippet, e-mail por encaminhamento).
- **Sandbox de teste**: simular conversas e ver o trace antes de publicar.

### P2 · Agent Studio
> **Criação fluida (doc [36](36-criacao-fluida.md))**: agentes nascem de uma frase, com cartão de prévia, até 3 perguntas e teste antes de publicar; o editor completo abaixo fica para ajustes finos, e nada imita terminal no caminho padrão.
- Editor de agente: persona, instruções, modelo (com fallback), temperatura, skills, conhecimento, guardrails.
- Playground com trace por passo (raciocínio, chamadas de skill, custo, latência).
- Versionamento, diff e rollback; ambientes **draft → staging → produção**.
- "Melhorar com IA": o agente sugere ajustes de instrução a partir de conversas ruins.

### P3 · Workflows como código (com visualização)
> **Revisado (doc 20):** workflows são **código TypeScript gerado e editado por agentes** a partir de linguagem natural; o canvas visual é
> visualização, inspeção e ajuste simples, não a forma principal de criar. Na tela, o workflow aparece como **cartões verticais em
> linguagem de negócio**, editáveis, com simulação sem efeitos antes de ativar (doc [36](36-criacao-fluida.md)).
- Canvas visual (nós: gatilho, agente, skill, condição, loop, espera, aprovação humana, código, sub-fluxo).
- **Rotinas primeiro**: prompt agendado ou disparado por evento ("todo dia às 8h, resuma as cobranças vencidas"), sem canvas.
- Gatilhos: mensagem em canal, webhook, agendamento (cron), evento de sistema (novo lead no CRM, NF emitida), manual.
- Execução durável: fluxos que esperam dias (ex.: aguardar pagamento) sobrevivem a deploys e falhas.
- Paridade total com código: todo fluxo visual exporta para `wwa.config.ts` / YAML e vice-versa.

### P4 · Conhecimento (RAG)
- Upload (PDF, DOCX, XLSX, CSV, imagens com OCR), URLs/sitemaps, Google Drive, Notion, SharePoint.
- Sincronização incremental, busca híbrida (vetorial + texto), citações nas respostas.
- Permissões por fonte (o agente de RH não lê o financeiro).
- Detecção de lacunas: perguntas sem resposta viram sugestões de conteúdo; agentes sinalizam conhecimento faltante ou errado e o **Curador** mantém skills, wiki e guias de acesso a dados (fábrica de conhecimento, doc [24](24-cerebro-wiki-viva.md)).

### P5 · Canais
- **MVP:** WhatsApp Cloud API (oficial), webchat embutível, e-mail, Telegram, API/SDK.
- **v0.2:** Instagram DM, Slack, Microsoft Teams, Google Chat.
- **v1:** voz (telefonia/SIP e WebRTC), SMS/RCS, Meta Business Agent como canal/provider. O que é pedido numa ligação continua rodando depois, e a transcrição aparece na conversa.
- Recursos de WhatsApp: templates, janela de 24h, opt-in, mídia, botões/listas, catálogo, pagamentos.

### P6 · Skills e integrações
- **MCP como padrão**: consumir qualquer servidor MCP e expor o WWA+ como servidor MCP.
- Conectores nativos prioritários (Brasil primeiro, depois EUA e Europa, ver [14](14-global-idiomas-paises-moedas.md)): Google Workspace, Microsoft 365, HubSpot, RD Station, Pipedrive,
  Omie, Bling, Conta Azul, TOTVS (v1), Asaas/PIX, Mercado Pago, Stripe, NF-e, consulta CNPJ/CEP, Calendly/Google Calendar.
- Skill HTTP genérica (OpenAPI import) e skill de código (TypeScript/Python em sandbox).
- **Skill Registry verificado**: skills assinadas, permissões declaradas (rede, dados, ações), revisão antes de publicar.
- Credenciais em cofre por workspace, OAuth gerenciado. **O modelo nunca vê o segredo**: o runtime injeta credenciais
  na chamada ou digita direto no navegador.
- Long tail de apps via provedores agregadores (Composio, Pipedream), atrás de adaptadores; conectores nativos para sistemas brasileiros.
- **Gateway MCP do WWA+** e conexão plug and play de qualquer servidor MCP remoto com OAuth (doc [33](33-integracoes-e-mcp.md)).

### P7 · Inbox e humano no comando
- Inbox omnichannel: ver todas as conversas, filtrar, assumir (takeover), devolver ao agente.
- Regras de handoff: intenção, sentimento, valor do cliente, palavra-chave, falha do agente.
- **Aprovações (human-in-the-loop)**: ações sensíveis (desconto, reembolso, enviar proposta, pagar boleto) pedem aprovação
  com push no mobile/desktop, aprovar/editar/rejeitar em 1 toque.
- Notas internas, etiquetas, atribuição a filas/times.
- **Políticas de ação em linguagem natural** (inspirado no Open Dot): o cliente escreve regras como
  "pergunte antes de dar desconto acima de 10%" ou "nunca envie boleto sem confirmar o CPF"; um modelo pequeno
  revisa cada ação arriscada contra as regras e decide entre executar, pedir aprovação ou bloquear.
- Padrão dos packs: **leitura livre, escrita com permissão** (enviar, postar, pagar e alterar pedem aprovação até o cliente liberar).

### P8 · Observabilidade, qualidade e ROI
- Trace completo de cada execução (OpenTelemetry), replay.
- Dashboard por agente: volume, taxa de resolução, handoff, CSAT, tempo de resposta, custo, **horas economizadas e receita influenciada**.
- Evals: conjuntos de teste por agente, rodar antes de publicar nova versão (regressão).
- Avaliação automática de conversas (LLM-as-judge) + revisão humana por amostragem.
- Alertas: queda de qualidade, pico de custo, canal desconectado.

### P9 · Governança e segurança
- RBAC (owner, admin, builder, operador, viewer) e permissões por agente.
- Auditoria de tudo (quem mudou o quê, quais dados o agente acessou).
- Guardrails: redação de PII, tópicos proibidos, detecção de prompt injection, limites de ação.
- Limites de gasto por workspace/agente, BYOK, escolha de região (BR/EUA/UE).
- LGPD: retenção configurável, exportação/exclusão por titular, DPA.
- **v1:** SSO (SAML/OIDC), SCIM, IP allowlist, chaves gerenciadas pelo cliente, SOC 2.

### P10 · Multi-superfície
- **Web:** tudo.
- **Mobile:** inbox, aprovações, chat com os agentes ("pergunte ao agente financeiro"), dashboards, push.
- **Desktop:** tudo da web + **runtime local** (agente com acesso a arquivos, apps e rede interna, controlado pelo usuário),
  modo offline com modelos locais (Ollama/llama.cpp), bandeja do sistema e atalhos globais.
  **Browser persistente com takeover**: o agente opera sistemas legados sem API (portais de prefeitura, bancos, ERPs antigos);
  em login/captcha o humano assume e devolve.
- **CLI:** `wwa init`, `wwa dev` (roda o agente localmente com hot reload), `wwa test` (evals), `wwa deploy`, `wwa logs`, `wwa packs install`.
- **SDK:** criar e chamar agentes, embutir chat, receber webhooks.

### P11 · Marketplace de Packs
- A Galeria é a **vitrine única** de agentes, times, skills, apps, conexões, workflows e conduta (doc [23](23-galeria-skills-e-agentes.md)).
- Packs oficiais WWA, de parceiros e da comunidade, com instalação em 1 clique.
- Packs parametrizáveis (perguntas de setup) e atualizáveis (semver, changelog, migração).
- Monetização para parceiros (revenue share), selo de verificação.

### P12 · Multi-workspace para agências/parceiros
- Um implantador gerencia vários clientes, clona packs customizados entre workspaces, faturamento consolidado ou white-label (v1).

## Time base de agentes

Toda empresa nasce com um **time de agentes por área** (18 áreas do design system da WWA, coordenadas pelo Chefe) e três agentes
transversais (**Assistente pessoal**, **Tarefas em massa**, **Comunicações**). No MVP: Chefe, Atendimento, Comercial, Vendas, Marketing,
Finanças, Administrativo, RH e os transversais. Ver [26](26-time-base-de-agentes.md).

## Catálogo inicial de Packs (fluxos prontos)

> Tudo isto fica na **Galeria** ([23](23-galeria-skills-e-agentes.md)), junto com agentes prontos de conteúdo (vídeos curtos, posts,
> blog), social media, agendamento de conteúdo, prospecção, extração de leads na web, SDR e vendas, para a empresa testar e **replicar**.

| # | Pack | Área | Canais | Integrações-chave | Fase |
|---|---|---|---|---|---|
| 1 | **Atendente 24/7** (FAQ + base de conhecimento + handoff) | Atendimento | WhatsApp, webchat, e-mail | Base de conhecimento, inbox | MVP |
| 2 | **SDR / Qualificação de leads** (BANT, agenda reunião, registra no CRM) | Vendas | WhatsApp, webchat, Instagram | HubSpot, RD Station, Pipedrive, Google Calendar | MVP |
| 3 | **Agendamento** (marca, confirma, lembra, remarca) | Serviços / saúde / beleza | WhatsApp | Google Calendar, agendas setoriais | MVP |
| 4 | **Cobrança amigável** (lembretes, 2ª via, PIX, negociação com aprovação) | Financeiro | WhatsApp, e-mail | Asaas, Mercado Pago, Omie, Bling | v0.2 |
| 5 | **Pós-venda e NPS** (pesquisa, reativação, avaliação) | CX / Marketing | WhatsApp, e-mail | CRM, Google Reviews | v0.2 |
| 6 | **Helpdesk interno** (TI e RH: dúvidas, políticas, abertura de chamados) | Operações / RH | Slack, Teams, WhatsApp | Notion, Drive, Jira/Glpi | v0.2 |
| 7 | **Triagem de currículos e recrutamento** | RH | E-mail, WhatsApp | Gupy, LinkedIn (via export), Drive | v0.2 |
| 8 | **Contas a pagar / documentos fiscais** (lê NF/boleto do e-mail, lança no ERP, pede aprovação) | Financeiro | E-mail, desktop | NF-e, Omie, Conta Azul | v1 |
| 9 | **Vendedor de catálogo / e-commerce** (recomenda, monta carrinho, link de pagamento) | Varejo | WhatsApp, Instagram | Shopify, Nuvemshop, VTEX, PIX | v1 |
| 10 | **Analista de dados conversacional** ("quanto vendemos ontem?") | Gestão | Mobile, Slack, WhatsApp | ERP, planilhas, BI | v1 |
| 11 | **Copiloto jurídico/contratos** (revisão contra playbook) | Jurídico | Desktop, web | Drive, DocuSign/Clicksign | v1 |
| 12 | **Conteúdo e social** (calendário, posts, respostas a comentários) | Marketing | Web, Slack | Meta, LinkedIn, ferramentas de social | v1 |

> A WWA trabalha com um modelo de "time de agentes por área de negócio". O catálogo deve crescer
> até cobrir todas essas áreas, mantendo a mesma estrutura de Pack.

## Roadmap

### Como vamos construir (decidido em 29/11/2026)

- **Time:** o dono do produto e o Claude. Sem data fixa: **evolução etapa a etapa**, cada etapa termina **utilizável, testada e revisada**,
  com padrão de código de empresa de grande porte (ADR 075).
- **MVP núcleo primeiro**, depois o MVP completo.

| Etapa | Entrega | Specs principais |
|---|---|---|
| **E1 · Fundação** | Monorepo, contratos, CI, i18n trilíngue, tenancy, auth, funções e roles, **diretório de membros (pessoas e agentes)** | 001–004, 133 (modelo) |
| **E2 · Plataforma** | Planos Free + USD, conexão da conta de modelo do cliente, model gateway, API + sandbox, **servidor MCP do WWA+** (controlar agentes e a plataforma, doc [29](29-servidor-mcp.md)), backoffice básico | 005–008, 054, 092, 107, 116 |
| **E3 · Harness e Cérebro** | WWA+ Harness básico, execuções duráveis, Cérebro (wiki viva + motor de recuperação), contrato de conclusão e de tarefa, portões pelo preço de desfazer, fábrica de conhecimento (sinalizar + Curador), **times de modelos e revisão cruzada** | 010, 041–045, 097, 101, 110, 111, 117, 131, 132 |
| **E4 · Agentes de negócio** | Integração Uniq (WhatsApp e canais), **transcrição de áudios pelo motor de fala próprio**, inbox e aprovações, **fila de atenção**, conexões e sites, **Gateway MCP, Composio e MCP com OAuth plug and play** | 014, 015, 057, 059, 063, 127–129, 135, 154 |
| **E5 · Time base e Galeria** | Chefe + 7 áreas do MVP + transversais, Galeria com replicar, onboarding que sugere o time, **artefatos de tipo** (documento, apresentação, planilha, painel), **agentes como membros** (Feito para mim, Meus agentes, página do time), **criação em conversa, adicionar skill e busca única, Batedor sob demanda** | 094, 102, 103, 105, 121, 133, 134, 138, 148, 149 |
| **E6 · Web completa** | Agent Studio, painéis de ROI e consumo, Mapa Vivo básico, constituição da empresa, **mini apps** com capacidades e publicação externa com aprovação, **Time ao vivo** (Órbita, Lista e modo TV) | 073, 100, 122, 123, 125 |
| *Depois do núcleo* | Desktop (frente A), celular e controle remoto (frente D), multiplayer, adaptadores | 030–040, 077–082 |

### MVP completo (referência): três frentes em paralelo sobre a mesma fundação

Decisão de 29/11/2026: **Desktop, Web e agentes de negócio na nuvem avançam em paralelo**, com a **Frente D (mobile e controle remoto)**
entrando junto para que o usuário controle os agentes de qualquer lugar desde o MVP. Todas compartilham a fundação
(tenancy, auth, funções e roles, billing, model gateway, contratos) e o mesmo design system em React.

```
                 ┌──────────────────────── Frente 0 · Fundação (compartilhada) ─────────────────────────┐
                 │ monorepo · contratos · tenancy · auth próprio · funções/roles · times/departamentos ·  │
                 │ billing multi-provedor e créditos · model gateway · API + sandbox · backoffice ·       │
                 │ white-label · design system · runtime de agentes compartilhado                         │
                 └───────────────┬───────────────────────────┬──────────────────────────┬──────────────┘
                                 ▼                           ▼                          ▼
                   Frente A · WWA+ Desktop       Frente B · Web app            Frente C · Agentes de negócio
                   (workspace local-first)       (app.wwa.plus)                na nuvem
```

**Frente 0 · Fundação (compartilhada, começa primeiro e destrava as outras)**
- **Todas as fundações F1–F9** em versão enxuta (ver [06](06-fundacao-plataforma.md#impacto-no-roadmap)): Enterprise/organizações/workspaces,
  usuários com funções e roles customizados, times e departamentos, planos com créditos, **pagamentos multi-provedor**, API + sandbox,
  backoffice, white-label, personalização de agentes, model gateway agnóstico, **auth próprio**
- Design system React compartilhado por desktop e web; runtime de agentes compartilhado entre cloud e desktop
- Região BR

**Frente A · WWA+ Desktop** (ver [08](08-workspace-desktop.md#ordem-de-construção))
- Drivers Claude, Codex e ACP (Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin, Copilot, Mistral Vibe, Hermes), runtime WWA+
- Workspace e conversa por agente, criação por prompt, filas locais, arquivos, navegador embutido, mensagens entre agentes
- Login na organização e políticas básicas

**Frente B · Web app**
- Administração do cliente: Enterprise, organizações, workspaces, usuários, funções, roles, times, departamentos, billing e créditos
- Agent Studio (criar, personalizar, testar e publicar agentes), conhecimento, integrações, inbox com takeover e aprovações
- Traces, dashboard de ROI e consumo, chaves de API e ambiente sandbox
- Acesso aos agentes do Desktop (status, conversa) quando o relay estiver pronto

**Frente C · Agentes de negócio na nuvem**
- **Contexto da empresa v1**: perfil (site + CNPJ), planilhas, conectores nuvem (Omie, Bling, HubSpot, RD Station, Google), Modelo Canônico v1
- Canais: WhatsApp Cloud API, webchat, e-mail, Telegram
- Skills: HTTP/OpenAPI, Google Calendar, HubSpot, RD Station, consumo de MCP
- Wizard de onboarding + 3 Packs (Atendente, SDR, Agendamento)
- Execuções duráveis na cloud (Postgres + NATS), handoff e aprovações

**Frente D · Mobile e controle remoto** (ver [09](09-orquestracao-e-controle-remoto.md))
- `client-runtime` compartilhado, relay WWA, pareamento por QR/LAN, sessões com escopo e aprovação de dispositivo
- App mobile (Expo): ambientes, roster de agentes, conversa, caixa de aprovações, parar agente, push

**Frente H · WWA+ Harness** (ver [10](10-harness-wwa.md))
- Kernel em TS + Effect portado do desenho do Hermes, Context Manager com cache preservado, Governor, Supervisor básico, servidor ACP
- Memória com escopo, exemplos de ouro, candidatos de skill/regra com revisão humana e ledger de aprendizado
- Usado pela cloud desde o início; no desktop o Hermes empacotado é o padrão até a v0.2

**Transversal · Harness, local e credencial** (ver [12](12-harness-local-credencial.md))
- Escolha de harness (WWA+ ou terceiros), local (desktop, servidor, WWA+ Cloud) e credencial (créditos, BYOK, assinatura) em desktop, web e celular
- WWA+ Cloud com ambientes gerenciados e hibernação; cofre de chaves; matriz de termos configurável

**Transversal · Conexões e global** (ver [13](13-conexoes-canais.md) e [14](14-global-idiomas-paises-moedas.md))
- Hub de conexões: WhatsApp oficial (Embedded Signup + coexistência) e **não oficial por QR (whatsmeow, opt-in)**, webchat, plugin WordPress, site como conhecimento, e-mail, Telegram
- Produto em **pt-BR, inglês e espanhol**; organizações por país (BR, US, UE); **multimoeda** (BRL, USD, EUR) no billing e nos dados

**Superfícies no MVP:** desktop + web + **mobile** + CLI (`init/dev/deploy`) + SDK TS

**Marcos sugeridos**
| Marco | Entrega | Frentes |
|---|---|---|
| M0 | Monorepo, contratos, CI, tenancy, auth, funções/roles, design system | 0 |
| M1 | Model gateway, runtime compartilhado, billing com créditos, API + sandbox | 0 |
| M2 | Desktop com drivers e workspace por agente · Web com administração e Agent Studio · Cloud com WhatsApp/webchat e conhecimento | A, B, C |
| M3 | Filas, arquivos, navegador e mensagens entre agentes · Inbox, aprovações e ROI · Contexto v1 e 3 Packs · Mobile com roster, conversa, aprovações e push via relay | A, B, C, D |
| M4 | Backoffice, white-label, pagamentos multi-provedor em produção, hardening e pentest · beta com clientes WWA | todas |

**Organização do time (sugestão):** um núcleo de fundação (plataforma, auth, billing, gateway) e um responsável por frente; contratos
e design system revisados pelo núcleo para que as três frentes não divirjam.

### v0.2: "operar e escalar"
- **WWA Connector** (bancos on-prem sem abrir firewall), auto-descoberta, Context Packs Protheus e Sankhya
- Flow Builder visual completo, gatilhos por evento/cron, execução durável com esperas longas
- **App mobile** (inbox, aprovações, push, chat com agentes)
- Packs 4–7, marketplace (apenas oficiais), Instagram, Slack, Teams
- Evals e regressão antes de publicar, avaliação automática de conversas
- Multi-workspace para parceiros
- Conectores: Omie, Bling, Asaas, Pipedrive, Notion

### v1.0: "enterprise e qualquer lugar"
- Desktop nas lojas (Mac App Store, Microsoft Store), modelos locais, computer use, host gerenciado
- **Self-host** (Docker Compose / Helm) e nuvem dedicada
- Auditoria avançada, chaves do cliente, residência de dados (SSO e SCIM foram antecipados para a v0.2)
- Voz, Meta Business Agent, Packs 8–12, marketplace aberto a parceiros, white-label
- SDK Python, compatibilidade com skills do formato OpenClaw (verificadas); o servidor MCP do WWA+ foi antecipado para a etapa E2

## Métricas de sucesso

| Métrica | Meta inicial |
|---|---|
| Tempo até o primeiro agente publicado | < 15 min (mediana) |
| % de workspaces com agente em produção em 7 dias | > 60% |
| Taxa de resolução sem humano (Pack Atendente) | > 60% |
| Custo de modelo / receita | < 25% |
| Churn mensal logo | < 3% |

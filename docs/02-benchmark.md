# 02 · Benchmark de mercado

Pesquisa feita em nov/2026. Preços mudam rápido e várias fontes são blogs de fornecedores:
**validar nas páginas oficiais antes de usar em pricing ou pitch.**

## Mapa do mercado

O mercado de "plataformas de agentes" se divide em cinco grupos. O WWA+ fica entre eles.

```
                    Pronto para usar (packs, no-code)
                               ▲
          Zenvia / Blip /      │       Copilot Studio /
          Infobip AgentOS      │       Agentforce / Gemini Ent.
          (mensageria/CX)      │       (suítes big tech)
                               │
                       ┌───────┴───────┐
  Pessoal / local  ◄───┤     WWA+      ├───►  Empresa / governado
                       └───────┬───────┘
                               │
          OpenClaw             │       Dify / n8n / Botpress /
          (agente pessoal)     │       Langflow / Flowise (builders)
                               │
                               ▼
                 Construa você mesmo (dev / low-code)

  Camada de infra, por baixo de todos: Claude Managed Agents, OpenAI Agents SDK/Frontier,
  Google ADK / Vertex Agent Engine, AWS AgentCore
```

## Concorrentes analisados

### 1. OpenClaw (referência de conceito)
- **O que é:** agente pessoal open source (MIT), roda no seu hardware e conversa por WhatsApp, Telegram,
  Slack, Discord, Teams, iMessage, Signal, webchat, macOS/iOS/Android. Nasceu em jan/2026 (Clawdbot → Moltbot → OpenClaw),
  hoje governado por uma fundação.
- **Pontos fortes:** adoção explosiva (centenas de milhares de estrelas no GitHub); modelo de **skills**
  com registro público (ClawHub, milhares de skills); roteamento multiagente por canal/conta; plugins para
  canais, providers, voz; o agente pode escrever as próprias skills.
- **Fraquezas para empresa:** desenhado para uma pessoa, não para uma organização; sem RBAC, auditoria ou
  multi-tenant; **inseguro por padrão** e com risco de supply chain no marketplace (incidente *ClawHavoc*, fev/2026);
  sem fluxos de negócio prontos, sem métricas de ROI.
- **O que copiar:** canais como interface, skills como unidade de extensão, local-first, instalação trivial.
- **O que fazer diferente:** skills assinadas e verificadas, sandbox, permissões por skill, multiusuário, packs de negócio.

### 1b. Rakazo e Open Dot (agentes pessoais/de equipe open source)
- **Rakazo:** bots persistentes com memória, rotinas e computador próprio; self-hosted, Apache-2.0, web/desktop/iOS/Android.
- **Open Dot:** versão aberta dos Dots da OpenAI, app desktop para Mac com browser persistente e aprovações por regras.
- Mesmo espaço conceitual do OpenClaw, com mais foco em trabalho de fundo. Nenhum dos dois é multi-tenant B2B nem traz packs de negócio.
- São **referências técnicas** do WWA+; análise detalhada em [05-referencias-open-source.md](05-referencias-open-source.md).

### 2. Builders open source / low-code: Dify, n8n, Botpress, Langflow, Flowise
- **Dify:** pipelines de RAG e agentes, cloud e self-host. Bom para devs, UX de builder.
- **n8n:** automação com nós de IA; controle total no self-host ao custo de complexidade. Preço em euros.
- **Botpress:** builder conversacional low-code, forte em chatbots.
- **Langflow / Flowise:** canvas visual sobre LangChain, voltados a protótipos.
- **Fraquezas:** exigem alguém técnico para montar tudo; quase não trazem casos de negócio prontos;
  governança enterprise fica no plano pago ou não existe; WhatsApp oficial e integrações BR são "faça você".
- **Lição:** o canvas visual é esperado pelo mercado, mas **não é o produto**. O produto é o resultado pronto.

### 3. Suítes big tech: Microsoft Copilot Studio, Salesforce Agentforce, Google Gemini Enterprise, OpenAI Frontier
- **Copilot Studio:** ~US$ 200/mês por pacote de 25 mil créditos; integra M365, Power Platform, Dataverse.
  Ótimo se o cliente já vive no Microsoft.
- **Agentforce:** preço sob consulta; estimativas de terceiros de ~US$ 2 por conversa, normalmente exigindo
  Service Cloud + Data Cloud (dezenas de milhares de dólares por ano).
- **Gemini Enterprise:** GA em abr/2026, a partir de ~US$ 21/assento/mês + uso.
- **OpenAI:** AgentKit (out/2025) está sendo descontinuado em partes a partir de 30/nov/2026, com migração para o
  Agents SDK; o foco enterprise agora é o **Frontier** (fev/2026) e os **Workspace Agents** (preview).
- **Fraquezas:** lock-in de ecossistema e de modelo; caro para PME; setup ainda depende de consultoria;
  WhatsApp e sistemas brasileiros (Omie, Bling, TOTVS, RD Station, PIX, NF-e) são cidadãos de segunda classe.
- **Lição:** o comprador enterprise espera SSO, auditoria, DLP, residência de dados e controle de custo. Isso vai para o roadmap da v1.
- **Risco a monitorar:** plataformas de modelo mudam de produto rápido (caso AgentKit). Mais um motivo para o WWA+ ser **agnóstico de modelo**.

### 4. Mensageria / CX no Brasil: Zenvia, Blip (Take), Infobip
- **Zenvia Agents:** builder no-code de agentes conectado a ERP/CRM via REST, webhooks e **MCP**; BizAI dentro do WhatsApp.
  Case Agro Amazônia (um dos 6 pilotos mundiais do Meta Business Agent).
- **Blip:** parceria com Claro Empresas para PMEs no WhatsApp; multicanal (WhatsApp, webchat, SMS, voz).
- **Infobip AgentOS:** orquestração de agentes autônomos em 15+ canais.
- **Fraquezas:** focados em **atendimento e marketing conversacional**; pouco para áreas internas
  (financeiro, RH, operações, TI); sem modo local/desktop; o modelo de cobrança é por mensagem.
- **Lição:** WhatsApp é o canal nº 1 do Brasil e precisa ser excelente (Embedded Signup, templates,
  janela de 24h, opt-in, Meta Business Agent). Esse é o **requisito mínimo** para competir aqui, não o diferencial.

### 5. Infra de agentes (parceiros, não concorrentes)
- **Claude Managed Agents** (beta pública em abr/2026), **OpenAI Agents SDK**, **Google ADK / Vertex Agent Engine**, **AWS AgentCore**.
- Os SDKs são gratuitos; o custo real é token + hospedagem gerenciada.
- **Decisão:** o WWA+ usa essas peças por baixo via uma camada de abstração (ver [arquitetura](04-arquitetura.md))
  e nunca depende de uma só.

## Matriz comparativa

Legenda: ● forte · ◐ parcial · ○ fraco/inexistente

| Critério | OpenClaw | Dify / n8n | Botpress | Copilot Studio | Agentforce | Zenvia / Blip | **WWA+ (alvo)** |
|---|---|---|---|---|---|---|---|
| Fluxos de negócio prontos | ○ | ◐ (templates genéricos) | ◐ | ◐ | ● (CRM) | ◐ (CX) | **●** (packs por área) |
| Setup sem time técnico | ◐ | ○ | ◐ | ◐ | ○ | ● | **●** |
| WhatsApp oficial excelente | ◐ | ◐ | ◐ | ○ | ○ | ● | **●** |
| Integrações BR (ERP/CRM/PIX/NF-e) | ○ | ◐ | ○ | ○ | ○ | ◐ | **●** |
| Multi-modelo / BYOK | ● | ● | ◐ | ○ | ○ | ◐ | **●** |
| Self-host / on-prem | ● | ● | ◐ | ○ | ○ | ○ | **●** (v1) |
| Desktop / runtime local | ● | ○ | ○ | ○ | ○ | ○ | **●** |
| Mobile (aprovação, inbox) | ◐ | ○ | ○ | ◐ | ● | ◐ | **●** |
| CLI / agents as code | ● | ◐ | ◐ | ○ | ◐ | ○ | **●** |
| Governança (RBAC, auditoria, SSO) | ○ | ◐ | ◐ | ● | ● | ◐ | **●** |
| Handoff humano / inbox | ○ | ○ | ◐ | ◐ | ● | ● | **●** |
| Métricas de ROI | ○ | ○ | ◐ | ◐ | ● | ◐ | **●** |
| Preço acessível para PME | ● (grátis) | ● | ◐ | ○ | ○ | ◐ | **●** |

## Lacunas que o WWA+ ocupa

0. **Contexto da empresa sem fricção**: conectar ERPs brasileiros e bancos on-premise sem abrir firewall, com Modelo Canônico e
   Context Packs, para os agentes operarem com os dados reais. Nenhum concorrente analisado entrega isso pronto (ver [07](07-contexto-empresarial.md)).
1. **"OpenClaw para empresas"**: o conceito de agente que vive nos canais e ganha skills, com governança,
   multiusuário e segurança. Ninguém ocupa isso de forma clara hoje.
2. **Packs por área, não só atendimento**: financeiro, RH, operações, TI, jurídico e vendas, além do CX.
3. **Brasil como base, global desde o início**: WhatsApp, PIX, NF-e, ERPs brasileiros e LGPD como cidadãos de primeira classe, com produto em
   pt-BR, inglês e espanhol, empresas dos EUA e da Europa (GDPR, VAT, SEPA, QuickBooks, Xero) e multimoeda (ver [14](14-global-idiomas-paises-moedas.md)).
4. **Cloud + self-host + desktop com a mesma definição**: atende da PME ao banco.
5. **Software + serviço**: a WWA implanta e opera. Builders puros não fazem isso, e as big techs só fazem via parceiros caros.

## Riscos competitivos

| Risco | Mitigação |
|---|---|
| Meta lança agente nativo no WhatsApp Business (Meta Business Agent) | Integrar como canal/provider; diferenciar em áreas internas, integrações e governança |
| Big techs descem para PME com preço agressivo | Força no Brasil e na América Latina, multi-modelo, serviço WWA, preço em moeda local |
| Zenvia/Blip adicionam packs internos | Velocidade, modo local/desktop, marketplace aberto a parceiros |
| OpenClaw ganha camada enterprise da fundação | Considerar **compatibilidade com o formato de skills do OpenClaw** para herdar o ecossistema (com verificação) |

## Fontes

- OpenClaw: [awesome-openclaw](https://github.com/rohitg00/awesome-openclaw), [TechRadar](https://techradar.com/pro/what-is-openclaw), [Feature Atlas](https://it-huset.github.io/openclaw-guide/docs/feature-atlas), [integrações](https://openclaw.ai/integrations/?lang=en), [Agentic AI docs](https://agentic-ai.readthedocs.io/en/latest/AgentPlatforms/openclaw/)
- Plataformas enterprise: [Agentforce vs Copilot Studio (DEV)](https://dev.to/mr_manushukla/agentforce-vs-copilot-studio-2026-pricing-math-for-enterprise-ai-agents-3n27), [Tray.ai](https://tray.ai/blog/best-ai-agent-builders/), [Rasa](https://rasa.com/blog/11-best-ai-agent-platforms-for-enterprise-in-2026), [Tech Insider](https://tech-insider.org/copilot-studio-vs-agentforce-vs-gemini-enterprise-2026/), [Enterprise Agentic AI Platforms 2026](https://agentic-ai.readthedocs.io/en/latest/AgentPlatforms/enterprise-platforms-2026/)
- Infra de agentes: [TEKsystems: Gemini Enterprise vs AgentKit](https://www.teksystems.com/en/insights/article/first-impressions-gemini-enterprise-vs-openai-agentkit), [InfoWorld](https://www.infoworld.com/article/4162871/the-agentic-ai-frenzy-increases-as-more-vendors-stake-their-claims.html), [Agent platform comparison](https://arivero.github.io/agentbook/book/chapters/085-agent-platform-comparison.html)
- Brasil: [Zenvia: agente de IA para WhatsApp](https://zenvia.com/blog/agente-de-ia-para-whatsapp/), [Agro Amazônia (EM)](https://www.em.com.br/mundo-corporativo/2026/08/7474611-agroamazonia-triplica-conversas-com-agente-de-ia.html), [Claro Empresas + Blip (Teletime)](https://teletime.com.br/10/08/2026/claro-empresas-pmes/), [Infobip](https://www.infobip.com/pt/blog/agentes-de-ia-para-whatsapp), [Meta: Economia Agêntica (PDF)](https://whatsappbusiness.com/wp-content/uploads/2026/07/FINAL-Meta-AI-Vision-Report-Agentic-Economy-pt_BR.pdf)

# 15 · Uniq.chat no fluxo do WWA+

> Análise do repositório `pedroitalobn/uniq-chat` (commit `814d13a`, 29/11/2026).
>
> **Decisão (29/11/2026): opção A.** A Uniq é uma **plataforma externa integrada** ao WWA+, nunca um substituto e **nunca fundida**:
> sem código, banco, repositório ou deploy compartilhados. O WWA+ constrói a própria plataforma em TypeScript; a documentação da Uniq
> serve de referência para criar e replicar features no WWA+.

## O que é a Uniq hoje

Plataforma multi-tenant de mensageria multicanal, madura (~9.800 arquivos, 321 ADRs, 128 migrations), com CRM, inbox, jornadas,
campanhas, agentes de IA, billing e backoffice.

| Camada | Stack |
|---|---|
| Backend | **Go 1.26** · Fiber v2 · GORM · **whatsmeow** · monolito (`server`) + `worker` de crons |
| Dados e filas | PostgreSQL 16 (pgbouncer) · **RabbitMQ** (fila de envio **por canal**, com atraso anti-ban) · Redis · MinIO |
| Frontend | Next.js 16 · App Router · TanStack Query · Tailwind · i18n **pt, en, es** |
| Desktop | Electron (app do Mac) + **Uniq Code** (binário no computador do cliente, pareado por código, com extensão de navegador) |
| Mobile | Expo (React Native) |
| Sidecars | `uniq-ai` (Python: LLM/copiloto), OCR, scrape, pesquisa web, ASR (VibeVoice), KYC facial, Graphiti, MemPalace, `instagram-bridge`, **Hermes** (opt-in) |
| Integrações | MCP próprio (com OAuth e pareamento), Composio, Smithery, APIs do cliente (REST/GraphQL) plugadas aos agentes |

## Mapa: requisito do WWA+ → o que a Uniq já tem

| Requisito do WWA+ | Na Uniq | Lacuna |
|---|---|---|
| **Canais** (doc 13) | WhatsApp via **whatsmeow**, **WABA/Cloud API com coexistência**, canal **`whatsapp_hybrid`** (os dois no mesmo número), Instagram (inclusive híbrido), Facebook, Telegram, LinkedIn, Kwai, webchat embutível, e-mail, RCS, Zenvia; templates, Flows, **proxy por canal**, **fila anti-ban por canal** | Plugins de CMS/lojas e "site como fonte de conhecimento" a confirmar |
| **WhatsApp não oficial** (ADR 037) | Já implementado em Go com whatsmeow, pausa manual, anti-ban, proxies | Nenhuma: **a Uniq já é o sidecar** |
| **Multi-tenant** (F1) | Conta titular → **Organization** (empresa, documento fiscal) → **Workspaces**; bloqueio em cascata | Camada **Enterprise** acima de várias organizações; ambientes por workspace via sandbox |
| **Usuários, funções e roles** (F2) | Roles customizadas por workspace, herança de roles; RBAC do admin com várias funções, expiração e escopo de carteira | Conferir a camada "Função → Roles" e os escopos por departamento/time |
| **Times e departamentos** (F3) | `Department`, `Team`, cobertura por times/departamentos | Regras de visibilidade time → departamento a validar |
| **Plano atrelado ao usuário** | **Conta titular** é dona do plano; consumo por conta | — |
| **Créditos e cobrança** (F4) | **Uniq Tokens**: franquia por plano **por centro de consumo** (IA, voz, mensagens, enrich, geração, proxy, ferramentas), PAYG, ilimitado, excedente, pacotes de crédito, add-ons, régua de cobrança, trial | Pool consolidado na Enterprise com cotas por organização |
| **Pagamentos multi-provedor** (ADR 024) | Stripe, **Asaas** (PIX Automático, cartão transparente), AbacatePay, **roteados por país** | Failover entre provedores e troca de provedor sem migrar assinatura (a verificar) |
| **Multimoeda e multipaís** (doc 14) | Preços **por moeda** (BRL, USD; EUR por configuração), **tax ID internacional inclusive UE**, módulo fiscal, roteamento por país, valores nunca somados entre moedas | Região de dados UE; VAT/sales tax automatizados |
| **API + sandbox** (F5) | API pública versionada com OpenAPI, chaves de API, **pacote `sandbox`** (clonar, promover, resetar, membros, canais) | Conferir chaves por ambiente e versionamento por data |
| **Backoffice** (F6) | Painel admin completo: funções de staff, revisão de acessos, impersonação, finanças (MRR/ARR), monitor de clientes, planos, preços, provedores | — |
| **White-label** (F7) | Modo white-label e modo Lite (**em build**), marca pública por workspace, remoção do selo por plano, **programa de parceiros** (licenciado e afiliado, planos custom, comissões) | Multimarca **em tempo de execução** por domínio de parceiro |
| **Personalização de agentes** (F8) | Studio de agentes com rascunho/publicação, modos, pausa por função | — |
| **Agnóstico de LLM** (F9) | Provedores de LLM no `uniq-ai`, incluindo o Hermes como provedor | Catálogo por capacidades, gateways e BYOK conforme doc 12 |
| **Agentes de negócio** (Frente C) | Agentes do workspace em N canais, memória de agente e de contato, skills, **runs de aprendizado**, tool grants, MCP, APIs do cliente, jornadas, follow-ups | Ciclo de aprendizado verificado (doc 10) |
| **Contexto da empresa** (doc 07) | Integrações de CRM (HubSpot), APIs do cliente com cofre, Uniq Code no computador do cliente | **Modelo Canônico**, auto-descoberta de ERP e **WWA Connector** on-prem |
| **Desktop de colegas de IA** (doc 08) | App Electron (painel) + Uniq Code (pareamento por código) | Workspace com drivers Claude Code/Codex/ACP, filas locais, navegador embutido, mensagens entre agentes |
| **Mobile / controle remoto** (doc 09) | App Expo do produto | Controle remoto dos agentes do desktop/host (relay, sessões com escopo) |
| **Harness autogerenciável** (doc 10) | Runtime de agentes + `uniq-ai` + aprendizado inicial | WWA+ Harness com autogestão, autonomia conquistada e aprendizado verificado |

**Leitura:** a Uniq já cobre **a maior parte da fundação (F1–F9), das conexões e dos agentes de negócio**. O que é genuinamente novo no
WWA+ é: **Desktop de colegas de IA, WWA+ Harness, Camada de Contexto/Connector, controle remoto, ambientes gerenciados para harnesses
de terceiros e a camada Enterprise**.

## Decisão: Uniq integrada, nunca fundida

| Regra | O que significa |
|---|---|
| **Integração só por interfaces públicas** | API pública, webhooks e MCP da Uniq. Nada de acessar o banco da Uniq, importar código dela ou compartilhar infraestrutura |
| **Produtos independentes** | Repositórios, bancos, deploys, releases e roadmaps separados. Uma queda da Uniq degrada os canais que dependem dela, mas não derruba o WWA+ |
| **Fronteira de adaptador** (ADR 011) | A Uniq é um **provedor** na família de adaptadores de canal (`packages/adapters/src/providers/channels/uniq/`). O nome "Uniq" não aparece em contratos, banco, rotas nem UI do WWA+ fora do catálogo de conexões |
| **Replicar, não copiar** | Features da Uniq que o WWA+ precisa nativamente (RBAC, créditos, pagamentos por país, multimoeda, sandbox, backoffice, white-label) são **reimplementadas** no WWA+ em TypeScript, usando a documentação da Uniq como especificação de referência |
| **Fundação própria** | Contas, organizações, RBAC, billing, créditos e backoffice do WWA+ são do WWA+ (specs 002–009 seguem como construção) |

## Desenho da integração

```
┌──────────────────────────── WWA+ (plataforma própria, TypeScript) ────────────────────────────┐
│ hub de conexões · gateway de canais · WWA+ Harness · inbox · créditos · RBAC · backoffice      │
│                                                                                               │
│   packages/adapters/src/providers/channels/uniq/  ◄── contrato neutro de canal (ADR 011)      │
│        │  uniq-client (SDK tipado da API/MCP)                                                  │
└────────┼──────────────────────────────────────────────────────────────────────────────────────┘
         │ API pública · webhooks assinados · MCP (OAuth)
┌────────▼──────────────────────────── Uniq (plataforma externa) ────────────────────────────────┐
│ WhatsApp oficial (coexistência) · canal híbrido · whatsmeow · Instagram · Facebook · Telegram   │
│ LinkedIn · Kwai · webchat · e-mail · RCS · proxies · fila anti-ban por canal                    │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

> O que uma conta Uniq conectada destrava além dos canais (contexto, ações, gatilhos, sinais de aprendizado, ROI, Packs) está em
> [16](16-conta-uniq-conectada.md).

### O que o WWA+ usa da Uniq

| Capacidade | Uso no WWA+ |
|---|---|
| **Canais** | WhatsApp (oficial com coexistência, híbrido e não oficial), Instagram, Facebook, Telegram, LinkedIn, Kwai, webchat, e-mail, RCS |
| **Entrada** | Webhooks da Uniq (mensagem recebida, status, eventos do canal) entram no gateway de canais do WWA+, que dispara o agente |
| **Saída** | O WWA+ Harness responde pela API da Uniq; a Uniq cuida de fila anti-ban, proxy, janela de atendimento e templates |
| **Ferramentas** | Agentes do WWA+ (cloud e desktop) podem usar o MCP da Uniq para ações de canal (enviar, consultar conversa, templates) |
| **Opcional** | CRM, jornadas e campanhas da Uniq, para clientes que já usam a Uniq e querem manter esses módulos lá |

### Dois modos de conexão (plug and play)

| Modo | Como | Para quem |
|---|---|---|
| **Gerenciado pelo WWA+** (padrão) | O WWA+ provisiona e administra, nos bastidores, o espaço do cliente na Uniq; o cliente só vê "Conectar WhatsApp" no WWA+. O consumo da Uniq é cobrado pela WWA+ em créditos | Quem não tem Uniq; fricção zero |
| **Traga sua conta Uniq** | O cliente conecta a conta Uniq que já usa via OAuth e escolhe quais canais o WWA+ pode usar | Clientes atuais da Uniq |

- **Mapeamento de tenancy**: cada organização/workspace do WWA+ aponta para um workspace da Uniq; credenciais (token OAuth ou chave de API)
  ficam no cofre do WWA+, por organização.
- **Consumo**: no modo gerenciado, o custo da Uniq entra no ledger do WWA+ como um centro de consumo "canais"; no modo "traga sua conta",
  a Uniq cobra o cliente diretamente.
- **Saúde e resiliência**: status das conexões da Uniq exibido no hub do WWA+; webhooks com assinatura, idempotência e reprocessamento;
  se a Uniq ficar indisponível, as mensagens de saída ficam no outbox do WWA+ e são reenviadas.
- **Independência**: o contrato neutro de canal permite ter outros provedores ao lado da Uniq (ex.: Cloud API direta da Meta) sem mudar o resto do WWA+.

### O que precisamos pedir à Uniq (como produto externo)

| Necessidade | Motivo |
|---|---|
| API de **provisionamento** de workspaces/canais para o modo gerenciado (provavelmente via programa de parceiros) | Plug and play sem o cliente criar conta na Uniq |
| Webhooks de eventos com assinatura e versão estável | Entrada confiável no gateway do WWA+ |
| Relatório de consumo por workspace via API | Repassar custo em créditos no modo gerenciado |
| OAuth para apps de terceiros | Modo "traga sua conta" |

## Documentação da Uniq como referência para o WWA+

Features que o WWA+ implementa **por conta própria**, lendo estes documentos da Uniq como especificação de referência:

| Feature no WWA+ | Documentos da Uniq |
|---|---|
| RBAC, funções de staff, escopo de carteira | `AGENTS.md` (RBAC), `docs/RBAC_AUDIT.md`, `docs/MCP_ROLE_GAPS.md` |
| Créditos por centro de consumo, PAYG, ilimitado | `AGENTS.md` (Uniq Tokens), `docs/AI_PRICING_V3_PLAN.md`, `docs/USAGE_BILLING_PROVIDERS.md`, `BILLING_ADVANCED_PLAN.md` |
| Pagamentos por país e multimoeda | `AGENTS.md` (Country routing and currency), `docs/FX_FLOW_AUDIT.md`, `docs/INTL_READINESS_AUDIT_2026-10.md`, `CHECKOUT_MODULE_PLAN.md` |
| Planos enterprise e parceiros | `docs/ENTERPRISE_CUSTOM_PLANS.md`, `UNIQ_PARTNER_PLAN.md` |
| White-label | `WHITE_LABEL.md`, `BRAND_MAP.md` |
| Backoffice e suporte | `docs/BACKOFFICE_SUPORTE_PLAN.md`, `docs/INSPECT_CENTRAL_SUCESSO_PLAN.md` |
| Sandbox | ADRs do pacote `sandbox` (ex.: `docs/adr/0319-canais-do-sandbox-email-como-evento-e-cli.md`) |
| Agentes (Studio, rascunho/publicação, modos, memória, aprendizado) | `AGENT_MODES.md`, `AGENT_FLOWS.md`, `docs/AGENT_CONTEXT_FIDELITY.md`, `docs/AUDITORIA_ARQUITETURA_AGENTIC.md`, `docs/MEMORY_NATIVE_MEMPALACE_PORT.md` |
| Ferramentas de agente (MCP, APIs do cliente) | `docs/AGENT_TOOLS_MCP_EVOLUTION.md`, `docs/agent-api-tools-plan.md`, `docs/MCP_SERVER.md` |
| i18n trilíngue | `docs/I18N_HARDCODED_AUDIT.md` |
| Postmortems e lições | `docs/POSTMORTEM-*.md` (ex.: agente respondendo depois de o humano assumir) |

## Impacto nas decisões e no backlog

| Item | Mudança |
|---|---|
| ADR 001 (TypeScript em tudo) | Mantida para todo o WWA+ |
| ADR 037 (WhatsApp não oficial) | Entregue pelo **provedor Uniq** (que já roda whatsmeow); o WWA+ não cria sidecar Go próprio |
| ADRs 023, 024, 038 | Mantidas: o WWA+ implementa auth, pagamentos e global por conta própria, usando a documentação da Uniq como referência |
| Specs 002–009 (fundação) | Continuam como construção própria, com os docs da Uniq listados acima como referência |
| Specs 057–060 (conexões) | O hub do WWA+ usa o provedor Uniq para WhatsApp, redes e webchat |
| Nova spec 063 | **Integração Uniq**: `uniq-client`, provedor de canal, modos gerenciado e "traga sua conta", webhooks, consumo, saúde |

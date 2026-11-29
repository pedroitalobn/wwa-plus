# 15 · Uniq.chat no fluxo do WWA+

> Análise do repositório `pedroitalobn/uniq-chat` (commit `814d13a`, 29/11/2026) para decidir como aproveitar a infraestrutura da Uniq
> no WWA+: conexões (WhatsApp, redes, sites) e, possivelmente, boa parte da fundação da plataforma.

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

## Opções

| Opção | Como | Prós | Contras |
|---|---|---|---|
| **A. Uniq como provedor de canais** | O hub de conexões do WWA+ delega WhatsApp, redes e webchat à Uniq via API pública, webhooks e MCP; o resto do WWA+ é construído do zero em TypeScript | Integração rápida e isolada | Duas plataformas de contas, billing, RBAC e backoffice: fricção para o cliente e trabalho dobrado para o time |
| **B. Uniq como plataforma de negócio do WWA+** (recomendado) | A Uniq é o **plano de controle e a plataforma de negócio** (contas, organizações, workspaces, RBAC, planos, Uniq Tokens, pagamentos, multimoeda, parceiros, white-label, backoffice, canais, CRM, inbox, jornadas, API, MCP). O WWA+ constrói **só as camadas novas** em TypeScript e as conecta à Uniq por API, OAuth e MCP | Reaproveita anos de trabalho; um único cadastro, billing e RBAC; time foca no diferencial | Backend principal em Go (revisar ADR 001 para a cloud); acoplamento ao roadmap da Uniq |
| **C. Fundir os produtos** | WWA+ vira a evolução da Uniq, no mesmo repositório | Uma base só | Mistura stacks e ritmos; o desktop/harness em TS dentro de um monolito Go |

### Recomendação: opção B

```
┌─────────────────────────── Uniq (plataforma de negócio, Go) ───────────────────────────┐
│ contas · organizações · workspaces · RBAC · planos · Uniq Tokens · pagamentos por país │
│ multimoeda · parceiros · white-label · backoffice · canais (WhatsApp oficial/híbrido/  │
│ whatsmeow, Instagram, Facebook, Telegram, LinkedIn, Kwai, webchat, e-mail, RCS)         │
│ CRM · inbox · jornadas · campanhas · API pública · MCP · sandbox                        │
└───────────────▲───────────────────────▲───────────────────────────▲───────────────────┘
                │ OAuth / API / MCP      │ webhooks de eventos        │ consumo em Uniq Tokens
┌───────────────┴───────────────────────┴───────────────────────────┴───────────────────┐
│                         Camadas novas do WWA+ (TypeScript + Effect)                     │
│ WWA+ Desktop (base t3code) · WWA+ Harness · Camada de Contexto + WWA Connector          │
│ client-runtime + relay + controle remoto · WWA+ Cloud (ambientes gerenciados)            │
│ camada Enterprise e políticas                                                           │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Identidade única**: login na Uniq; desktop, harness e mobile do WWA+ usam OAuth/tokens da Uniq (o MCP da Uniq já tem OAuth e pareamento).
- **Billing único**: harness, ambientes gerenciados e Tool Gateway registram consumo como **Uniq Tokens** num centro de consumo próprio.
- **Canais**: o WWA+ Harness atende conversas dos canais da Uniq (como mais um runtime/provedor de agente), e os agentes do desktop podem
  enviar e receber por eles via API/MCP.
- **Lacunas viram contribuições na Uniq**: camada Enterprise, multimarca em tempo de execução, failover de pagamento, região UE,
  ambientes por API.

## O que muda nas decisões e no backlog (se B for aprovada)

| Item | Mudança |
|---|---|
| ADR 001 (TypeScript em tudo) | Vale para as **camadas novas do WWA+**; a plataforma de negócio na cloud é a Uniq em Go |
| ADR 037 (whatsmeow) | Já implementado pela Uniq; o WWA+ não cria sidecar próprio |
| ADRs 023 (auth próprio), 024 (pagamentos), 038 (global) | Atendidos pela Uniq; lacunas viram trabalho no repositório da Uniq |
| Specs 002–009 (fundação) e 057–062 (conexões e global) | Viram **análise de lacunas + integração com a Uniq**, não construção do zero |
| Specs 010–020 (agentes de negócio) | O WWA+ Harness integra-se ao runtime de agentes da Uniq em vez de recriar canais, inbox e jornadas |
| Spec 001 (monorepo do WWA+) | Continua, para as camadas novas, incluindo um pacote `uniq-client` (SDK tipado da API/MCP da Uniq) |

## Perguntas para decidir

1. **Opção A, B ou C?** (recomendação: B)
2. **Relação de negócio**: o WWA+ é um produto da mesma empresa da Uniq, ou um **parceiro licenciado / white-label** da Uniq?
3. **Desktop e mobile**: o WWA+ Desktop e o app de controle remoto são **apps separados** ou evoluções dos apps da Uniq?

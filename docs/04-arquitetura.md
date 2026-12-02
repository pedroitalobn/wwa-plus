# 04 · Arquitetura

## Requisitos que mandam na arquitetura

1. **Seis superfícies**: web, desktop (macOS/Windows/Linux nas lojas), iOS, Android, CLI e código (SDK/self-host).
2. **Mesma definição de agente em qualquer runtime**: cloud multi-tenant, dedicado, self-host e local (desktop/CLI).
3. **Execuções longas e confiáveis**: fluxos que esperam horas ou dias (pagamento, aprovação) sem perder estado.
4. **Multi-tenant hierárquico e seguro**: Enterprise → Organizações → Workspaces, com isolamento de dados, credenciais e execução de código
   (detalhes em [06-fundacao-plataforma.md](06-fundacao-plataforma.md)).
7. **Contexto da empresa**: conectar ERPs, bancos e dados internos com o mínimo de fricção, inclusive on-premise sem abrir firewall
   (detalhes em [07-contexto-empresarial.md](07-contexto-empresarial.md)).
5. **Agnóstico de modelo e de canal.**
6. **Time pequeno, entrega rápida**: o mínimo de linguagens e de peças para operar.

## Decisão de linguagem

### Recomendação: **TypeScript de ponta a ponta**, com Python só como worker especializado.

| Camada | Linguagem | Por quê |
|---|---|---|
| Web, desktop (UI), mobile, CLI, SDK | **TypeScript** | Única linguagem que cobre todas as superfícies com o mesmo código e os mesmos tipos |
| API e runtime de agentes | **TypeScript (Node.js LTS)** | SDKs de agente de primeira linha (Claude Agent SDK, OpenAI Agents SDK, Vercel AI SDK, MCP SDK) e tipos compartilhados com o front: um contrato só, sem drift |
| Workers de documento/RAG/ML | **Python** (opcional) | Parsing de PDF/OCR, embeddings locais, evals, onde o ecossistema Python é melhor |
| Shell desktop nativo | **TypeScript** (Electron) | Mesma linguagem; o runtime local roda no processo principal |

**Alternativas consideradas:**
- *Go no backend*: melhor performance bruta e binários pequenos, mas duplica tipos e contratos e tem
  SDKs de agentes menos maduros. O gargalo de um agente é a latência do modelo, não a CPU. Rejeitado para o MVP;
  dá para reavaliar para componentes específicos (ex.: gateway de canais) se a escala pedir.
- *Python no backend inteiro*: ótimo ecossistema de IA, mas obriga duas linguagens (front TS + back Python),
  e a CLI e o runtime local ficam mais pesados de distribuir. Rejeitado como linguagem principal.
- *Flutter / Kotlin Multiplatform para os apps*: não compartilham código com a web React. Rejeitado.

## Decisão de frontend por superfície

| Superfície | Escolha | Motivo | Alternativa descartada |
|---|---|---|---|
| **Web app** | React 19 + Vite + TanStack Router/Query (SPA) | A mesma SPA roda dentro do desktop sem servidor; build estático simples | Next.js: SSR é desnecessário num painel autenticado e complica o empacotamento no desktop |
| **Site/marketing/docs** | Astro (ou Next.js) separado | SEO e conteúdo, ciclo de deploy separado do app | |
| **Desktop** | **Electron** hospedando a mesma SPA + runtime local em Node no processo principal | O runtime de agentes é TypeScript/Node: no Electron ele roda nativo, sem sidecar; controle de browser (Playwright/CDP) e sistema de arquivos sem atrito; é a escolha das duas referências estudadas (Rakazo e Open Dot); publica em Mac App Store, Microsoft Store e Linux; auto-update com electron-updater | Tauri 2: binário bem menor, mas exigiria empacotar o Node como sidecar, o que complica a sandbox da Mac App Store e o controle de browser. Reavaliar se o tamanho do app virar problema |
| **Mobile** | **Expo (React Native)** | UX nativa, push, biometria, OTA updates, EAS Build para lojas; reaproveita lógica TS | Tauri mobile: ainda mais novo que o desktop, com menos plugins; WebView piora a UX de inbox/push |
| **Design system** | **Design system WWA** (modos Roxo e Papel) sobre Tailwind v4 + shadcn/ui (web/desktop) e NativeWind (mobile), tokens compartilhados; 21st.dev curado e AI Elements como fonte de estrutura; agentes animados com renderer próprio (ver [30](30-interface-e-design.md)) | Mesmo visual e mesmos tokens em todas as superfícies | Adotar o visual padrão do shadcn ou de um kit pronto |
| **Flow builder** | React Flow (xyflow) | Padrão de mercado para canvas de nós | |

> O mobile não precisa replicar o Studio. Ele é o app do **operador e do gestor**: inbox, aprovações,
> chat com agentes, alertas e dashboards. O desktop replica a web inteira e soma o runtime local.

## Visão geral

```
                ┌──────────────────────────── Clientes ────────────────────────────┐
                │  Web SPA   Desktop (Electron) Mobile (Expo)  CLI `wwa`   SDK/MCP  │
                └─────┬──────────┬─────────────────┬────────────┬──────────┬───────┘
                      │          │ runtime local   │            │          │
                      │          ▼ (in-process)    │            │          │
                      │   ┌──────────────┐         │            │          │
                      │   │ Agent Runtime│◄── sync de definições/segredos ─┤
                      │   │   (local)    │         │            │          │
                      │   └──────────────┘         │            │          │
                      ▼                            ▼            ▼          ▼
          ┌──────────────────────────────── API Gateway (Hono) ─────────────────────────┐
          │ auth · tenant resolution · rate limit · OpenAPI · webhooks de canais         │
          └──┬─────────────┬───────────────┬─────────────────┬───────────────┬──────────┘
             │             │               │                 │               │
     ┌───────▼──────┐ ┌────▼───────┐ ┌─────▼────────┐ ┌──────▼──────┐ ┌──────▼────────┐
     │ Control plane│ │ Channel    │ │ Run executor │ │ Knowledge   │ │ Billing &     │
     │ workspaces,  │ │ gateway    │ │ (runs)       │ │ ingest + RAG│ │ metering      │
     │ agentes,     │ │ WhatsApp,  │ │ fluxos       │ │ (TS + Python│ │ créditos,     │
     │ packs, RBAC  │ │ email, ... │ │ (Postgres)   │ │  workers)   │ │ planos        │
     └───────┬──────┘ └────┬───────┘ └─────┬────────┘ └──────┬──────┘ └──────┬────────┘
             │             │               ▼                 │               │
             │             │       ┌──────────────┐          │               │
             │             └──────►│ Agent Runtime│◄─────────┘               │
             │                     │ (cloud)      │                          │
             │                     │ loop, skills,│──► Model Gateway ──► Anthropic / OpenAI /
             │                     │ guardrails   │    (roteamento,       Google / locais
             │                     └──────┬───────┘     fallback, custo)  (vLLM, Ollama)
             │                            ▼
             │                     Sandbox de código (Firecracker/gVisor/E2B) · MCP servers
             ▼
   Postgres (+pgvector, RLS, runs) · S3 · Vault/KMS · [depois: Valkey, ClickHouse]
   OpenTelemetry → Langfuse (traces LLM) + Grafana/Loki/Tempo
```

## Componentes

### 1. API Gateway e Control Plane
- **Hono** sobre Node.js: leve, roda em Node, Bun e edge; contratos com **Zod** e **OpenAPI** gerado automaticamente
  (base para SDKs em TS e Python e para a CLI).
- Camada de RPC tipado para os próprios clientes (**oRPC** ou **tRPC**) com o mesmo schema Zod.
- Responsável por workspaces, membros, RBAC, agentes, versões, packs, credenciais, auditoria.

### 2. Agent Runtime (o coração)
- Pacote `@wwa/runtime`, **isomórfico**: o mesmo código roda na cloud, no self-host, dentro do Electron e na CLI (`wwa dev`).
- Base candidata para o loop: `pi-agent-core`/`pi-ai` (usada pelo Rakazo) ou loop próprio sobre Vercel AI SDK. Decidir na spec 004 com um spike comparativo.
- Loop de agente próprio e fino sobre uma abstração de modelos (Vercel AI SDK core ou adaptador próprio), com suporte a:
  tool calling, streaming, memória (curta = conversa; longa = fatos do contato no Postgres), sub-agentes, MCP client.
- **Não acoplar** a um framework de agentes de um fornecedor (lição AgentKit). Usar os SDKs dos fornecedores como
  *providers* plugáveis, inclusive Claude Managed Agents / Vertex Agent Engine como runtimes remotos opcionais.
- **Guardrails** como middleware: PII, injection, tópicos proibidos, limite de ações, aprovação humana.
- **Skills**: manifesto declarando permissões (`network`, `data`, `actions`), executadas via MCP, conector nativo ou sandbox.

### 2b. Adaptadores de fornecedor
- Toda integração com terceiros (modelos, canais, sandboxes, integrações, billing, storage, voz, segredos) implementa
  um contrato neutro e vive em `packages/adapters/src/providers/<família>/<id>/`.
- Fora dos adaptadores, o id do provedor é uma string opaca: nada de `if (provider === "x")`. Capacidades são declaradas
  num *descriptor* que o servidor envia à UI (labels, campos de configuração, defaults).
- Lint de fronteiras de import garante a regra; cada família tem testes de conformidade offline e determinísticos.
- Provedores raramente usados são carregados via `import()` dinâmico só quando configurados.

### 3. Execução durável: **Run executor no Postgres**
- Cada execução (turno de agente, passo de fluxo, rotina) é uma linha no Postgres. O processo que a torna
  "devida" (mensagem recebida, webhook, timer) a inicia na hora; um **lease atômico com fencing** garante que ela
  roda uma única vez, com heartbeats enquanto executa.
- Workers varrem execuções órfãs (processo morreu, lease expirou) a cada poucos segundos e as retomam.
  Em deploy, o processo que sai drena o turno atual e devolve as execuções. Padrão comprovado no Rakazo.
- Esperas longas (aguardar pagamento, aprovação) são execuções com `wake_at` futuro, sem ninguém bloqueado.
- **Vantagem:** self-host precisa só de Postgres (sem Temporal, Kafka ou Redis obrigatórios).
- Tudo atrás da interface `RunExecutor`: se o Flow Builder exigir orquestração complexa (sagas, fan-out grande),
  plugar **Temporal** como implementação alternativa sem mudar os contratos.
- O Flow Builder compila o grafo visual para uma definição JSON interpretada pelo executor, então criar fluxo não exige deploy.

### 4. Channel Gateway
- Adaptadores por canal normalizando para um modelo único de `Message` / `Conversation` / `Contact`.
- Webhooks entram, vão para a fila, são deduplicados (idempotência por `message_id`) e disparam o fluxo.
- WhatsApp: Cloud API oficial (padrão) + Embedded Signup com coexistência + gestão de templates; respeito à janela de atendimento no próprio gateway.
  WhatsApp (oficial com coexistência, híbrido e não oficial via whatsmeow), Instagram, Facebook, Telegram, LinkedIn, Kwai e webchat chegam pelo
  **provedor de canais Uniq** (ADR 040), atrás do contrato neutro de canal. Hub completo em [13](13-conexoes-canais.md).

### 5. Knowledge
- Ingestão assíncrona: extração (Python worker: unstructured/docling/OCR) → chunking → embeddings → **pgvector** + índice de texto (busca híbrida).
- Conectores de sincronização incremental (Drive, Notion, SharePoint, sites).
- ACL por fonte, herdada na busca.
- Escala futura: mover vetores para um serviço dedicado (Qdrant/Turbopuffer) atrás da interface `VectorStore`.

### 5b. Context Service e WWA Connector
- **Context Service**: modelo semântico por organização (entidades canônicas, métricas, glossário, regras), planejador de consultas
  (entidade → SQL do dialeto ou chamada de API), políticas de mascaramento e filtro por linha, eventos (CDC/polling) e geração de skills tipadas.
- **WWA Connector**: binário instalado na rede do cliente, com túnel **só de saída**, drivers de banco locais, cofre local de credenciais,
  execução local das consultas e cache DuckDB. O app desktop pode atuar como Connector.
- **Context Packs**: mapeamentos versionados de cada ERP para o Modelo Canônico de Negócios.
- Desenho completo em [07-contexto-empresarial.md](07-contexto-empresarial.md).

### 6. Model Gateway (agnóstico de LLM)
- Adaptadores para **qualquer** origem de modelo: provedores diretos (Anthropic, OpenAI, Google, Mistral, Cohere, xAI, DeepSeek, Groq…),
  nuvens (Azure OpenAI/Foundry, AWS Bedrock, Vertex AI), gateways (OpenRouter, LiteLLM, Portkey, Vercel AI Gateway, Cloudflare AI Gateway),
  self-hosted (Ollama, vLLM, llama.cpp, TGI, NIM) e **qualquer endpoint compatível com OpenAI ou Anthropic**.
- Todas as modalidades: chat, visão, raciocínio, tools, saída estruturada, embeddings, rerank, STT, TTS, voz em tempo real, imagem.
- **Catálogo de modelos** com capacidades e preços (mantido no backoffice); o runtime escolhe e degrada por capacidade.
- **Runtimes de agente externos** como drivers: agentes via **ACP** (Claude Code, Codex, Gemini CLI…) e runtimes gerenciados remotos.
- Roteamento por agente (modelo primário + fallback), por política (custo/latência/qualidade) e por tarefa; cache de prompt; BYOK por organização ou parceiro;
  restrição de modelos e regiões herdada da Enterprise.
- **Metering** de tokens e custo por execução → eventos de uso → billing.
- Modelos locais (Ollama/llama.cpp/vLLM) para desktop offline e self-host air-gapped.

### 7. Billing e metering
- **Motor de billing próprio**: planos, assinaturas, faturas, dunning, créditos e ledger ficam no nosso banco. O provedor nunca é a fonte da
  verdade da assinatura, o que permite trocar de provedor sem migrar assinaturas.
- **Orquestrador de pagamentos** com adaptadores (Stripe, Asaas, Pagar.me, Mercado Pago, Efí…). Interface única: cliente, tokenizar cartão,
  cobrar, PIX, **Pix Automático**, boleto, estorno, webhook. Cada provedor declara capacidades (PIX, boleto, cartão recorrente, split, internacional).
- **Roteamento por regra** (método, moeda, parceiro, valor) e **failover** quando um provedor falha, com idempotência para nunca cobrar duas vezes.
  Parceiros white-label podem usar a própria conta de provedor (definir *merchant of record* com o jurídico).
- **Portabilidade de cartão**: tokens são presos ao provedor; opções são tokenizar em dois provedores, usar cofre agnóstico/network tokens ou
  priorizar Pix Automático na recorrência brasileira.
- Eventos de uso idempotentes (execução, mensagem, token, ferramenta) → agregação → ledger; conciliação diária com o extrato de cada provedor; NFS-e por adaptador.

### 8. Observabilidade
- **OpenTelemetry** em tudo; traces de LLM no **Langfuse** (self-hostable); métricas e logs no Grafana/Loki/Tempo.
- Cada execução tem `trace_id` exposto no Studio (replay, custo, latência por passo).

## Multi-tenancy

Hierarquia: **Parceiro → Enterprise → Organização → Workspace → ambiente (live/test)**; pessoas em Departamentos → Times dentro da organização.
Usuário → Funções → Roles → Permissões, com escopo e herança. O plano sempre pertence a um usuário titular.

| Modo | Isolamento | Para quem |
|---|---|---|
| **Cloud compartilhada** | Schema compartilhado com `organization_id` + `workspace_id` + `environment` nas tabelas + **Postgres RLS** como rede de segurança (`FORCE ROW LEVEL SECURITY`, app conecta com role não-superuser) | PME, mid-market |
| **Cloud dedicada** | Banco e workers dedicados, mesma base de código | Clientes grandes, compliance |
| **Self-host** | Tudo no cliente (Helm/Compose), licença offline | Bancos, saúde, governo |
| **Local** | Runtime no desktop/CLI, dados locais; sincroniza definições e, se permitido, traces | Usuários avançados, offline |

Regras:
- Filtro por tenant na aplicação **e** RLS no banco (defesa em profundidade). Migrations rodam com role separada.
- Credenciais de integrações com **envelope encryption** por organização (KMS/Vault); credenciais de bancos on-prem ficam no Connector.
- Código de usuário e skills de terceiros **sempre em sandbox** (microVM), sem acesso à rede interna.
- Região de dados por organização (BR por padrão, `sa-east-1` ou equivalente), com política herdada da Enterprise.

## "Agents as code"

Toda configuração feita na UI é serializável e versionável. Exemplo:

```ts
// wwa.config.ts
import { defineAgent, defineFlow, pack } from "@wwa/sdk";

export const atendente = defineAgent({
  name: "Atendente Loja X",
  model: { primary: "anthropic:claude-sonnet", fallback: "openai:gpt" },
  instructions: "./prompts/atendente.md",
  knowledge: ["kb:site", "kb:politicas"],
  skills: ["calendar.book", "hubspot.upsertContact"],
  guardrails: { pii: "redact", handoff: { onSentiment: "negative" } },
});

export default pack("atendente-24-7", {
  agents: [atendente],
  flows: [
    defineFlow({
      trigger: { channel: "whatsapp" },
      steps: [{ agent: atendente }, { approval: { when: "discount > 10%" } }],
    }),
  ],
});
```

- `wwa dev` roda localmente com o runtime isomórfico; `wwa test` roda os evals; `wwa deploy --env prod` publica.
- A UI e o código editam a **mesma** definição (JSON canônico validado por Zod), o que permite GitOps.

## Monorepo

**pnpm workspaces + Turborepo.**

```
wwa-plus/
├── apps/
│   ├── web/          # SPA React (Vite): app do cliente
│   ├── admin/        # backoffice da plataforma (staff WWA e parceiros)
│   ├── desktop/      # Electron: hospeda a SPA + runtime local
│   ├── mobile/       # Expo
│   ├── cli/          # `wwa` (compilado com bun build --compile → binários por OS)
│   ├── api/          # Hono: gateway + control plane
│   ├── worker/       # executor de execuções, canais, ingestão, recuperação
│   ├── connector/    # WWA Connector (on-prem, túnel só de saída)
│   ├── ingest-py/    # worker Python de documentos (opcional)
│   └── site/         # marketing + docs
├── packages/
│   ├── core/         # domínio, schemas Zod, tipos (fonte única da verdade)
│   ├── runtime/      # agent runtime isomórfico
│   ├── sdk/          # @wwa/sdk (público)
│   ├── api-client/   # cliente tipado para web/mobile/desktop/cli
│   ├── contracts/    # contratos oRPC/Zod compartilhados por todas as superfícies
│   ├── adapters/     # contratos de provedor + providers/<família>/<id>/
│   ├── db/           # ORM, migrations, políticas RLS
│   ├── packs/        # packs oficiais
│   ├── context/      # modelo canônico, modelo semântico, compilador de consultas
│   ├── context-packs/# mapeamentos de ERPs (Protheus, Sankhya, Omie, Bling...)
│   ├── authz/        # usuários, funções, roles, permissões, escopos
│   ├── billing/      # planos, contas de cobrança, ledger de créditos, tarifas
│   ├── ui/           # design system web
│   ├── ui-native/    # design system mobile
│   └── config/       # tsconfig, eslint, tailwind presets
├── specs/            # especificações (Spec-Driven Development)
├── infra/            # Docker Compose, Helm, Terraform
└── docs/
```

## Distribuição

| Superfície | Como chega ao usuário |
|---|---|
| Web | CDN (Cloudflare) |
| Desktop | Mac App Store + DMG notarizado; Microsoft Store + MSI/winget; Linux AppImage/deb/rpm/Snap; electron-updater fora das lojas |
| Mobile | App Store / Google Play via EAS Build; OTA updates para JS |
| CLI | `npm i -g @wwa/cli`, Homebrew, winget/Scoop, binários no GitHub Releases |
| SDK | npm (`@wwa/sdk`), PyPI (`wwa`) |
| Self-host | Imagens OCI + Helm chart + Docker Compose |

## Infra inicial (cloud)

- Containers em Kubernetes gerenciado (ou Railway/Render/Fly.io no MVP para velocidade; migrar quando precisar).
- Postgres gerenciado (com pgvector), S3; Valkey e ClickHouse entram quando a escala pedir.
- IaC com Terraform; CI/CD no GitHub Actions; ambientes `dev`, `staging`, `prod`.

## Stack resumida

| Área | Escolha |
|---|---|
| Linguagem | TypeScript (Python em workers específicos) |
| Monorepo | pnpm + Turborepo |
| API | Hono + Zod + OpenAPI + oRPC/tRPC |
| Banco | PostgreSQL 17 + pgvector + RLS, Drizzle ou Prisma (decidir na spec 001) |
| Execução durável e filas | Lease + fencing no Postgres (estilo Rakazo) + pg-boss/Graphile Worker para jobs; NATS para tempo real; Temporal só se fluxos complexos exigirem |
| Cache/pubsub | Valkey (Redis) |
| Auth | **Auth próprio** sobre Better Auth self-hosted (sessões, OAuth, passkeys, 2FA, organizações); SAML/OIDC/SCIM na v1 |
| IA | Abstração própria sobre Vercel AI SDK + MCP SDK; providers Anthropic/OpenAI/Google/locais |
| Sandbox | E2B / Firecracker / gVisor |
| Observabilidade | OpenTelemetry, Langfuse, Grafana |
| Web | React 19, Vite, TanStack (Router, Query, Table, Virtual, Form), Tailwind v4, shadcn/ui, AI Elements, Motion, React Flow, `@wwa/agents-render` |
| Desktop | Electron (+ electron-updater) |
| Mobile | Expo (React Native), NativeWind, Reanimated, React Native Skia |
| CLI | TypeScript + Bun compile |
| Billing | Motor de billing próprio + **orquestrador multi-provedor** (Stripe, Asaas, Pagar.me, Mercado Pago, Efí…), Pix Automático |
| Testes | Vitest, Playwright, evals próprios |

## Registro de decisões (ADRs)

| # | Decisão | Status |
|---|---|---|
| 001 | **TypeScript em tudo**: backend cloud, host/desktop, web, mobile, CLI, SDK e Connector (binário único via `bun build --compile`). Python só em workers de documento/RAG. Go foi avaliado e descartado: o ecossistema de agentes (OpenBot, Claude Agent SDK, SDK ACP) é TypeScript e o runtime é compartilhado entre cloud e desktop | **Decidida (29/11/2026)** |
| 002 | Monorepo pnpm + Turborepo | **Aprovada (29/11/2026)** |
| 003 | Web como SPA (Vite), não Next.js; site separado | **Aprovada (29/11/2026)** |
| 004 | Desktop com **Electron**: host local no processo principal e navegador embutido com Chromium + CDP (Tauri descartado: WebView do sistema não dá o mesmo controle) | **Decidida** |
| 005 | Mobile com Expo, focado em operador/gestor | **Aprovada (29/11/2026)** |
| 006 | Runtime de agentes próprio e isomórfico; SDKs de fornecedores como providers | **Aprovada (29/11/2026)** |
| 007 | Execução durável no próprio Postgres (lease, fencing, heartbeat, recuperação) atrás da interface `RunExecutor`; Temporal só se fluxos complexos exigirem (revisado) | **Aprovada (29/11/2026)** |
| 011 | Código de fornecedor só em `packages/adapters/src/providers/<família>/<id>/`, com testes de conformidade offline | **Aprovada (29/11/2026)** |
| 012 | Integrações long-tail via provedores agregadores (Composio, Pipedream) + conectores nativos para sistemas BR | **Aprovada (29/11/2026)** |
| 013 | Agnóstico de agente: drivers Claude (Agent SDK), Codex (App Server) e ACP (Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin, Copilot, Mistral Vibe, Hermes) + runtime próprio; ver [08](08-workspace-desktop.md) | **Aprovada (29/11/2026)** |
| 014 | Open-core: entitlements por plano na cloud e chave de licença no self-host; pasta `enterprise/` source-available (modelo OpenMausBot) | **Aprovada (29/11/2026)** |
| 015 | Hierarquia Enterprise → Organização → Workspace; Usuário → Funções → Roles → Permissões; plano pertence a um usuário titular | **Aprovada (29/11/2026)** |
| 016 | Camada de Contexto: Modelo Canônico + modelo semântico + WWA Connector com túnel só de saída; escrita só via API do sistema | **Aprovada (29/11/2026)** |
| 017 | Filas e tempo real: **Postgres** como fila durável na cloud (executor de runs com lease/fencing + jobs com pg-boss ou Graphile Worker), **NATS** (JetStream) para streaming de tokens, eventos e cancelamento, **SQLite** no host local; sem Redis/RabbitMQ como fila; Valkey opcional para cache e rate limit | **Aprovada (29/11/2026)** |
| 023 | **Auth próprio**: tabelas, domínio e UX nossos, construído sobre bibliotecas auditadas (Better Auth self-hosted como base: sessões, OAuth, passkeys, 2FA, organizações; SAML/OIDC/SCIM na v1); nunca criptografia própria; pentest antes do GA | **Aprovada (29/11/2026)** |
| 024 | **Pagamentos multi-provedor**: assinaturas, faturas, créditos e ledger são nossos; provedores (Stripe, Asaas, Pagar.me, Mercado Pago, Efí…) são só trilhos de cobrança atrás de adaptadores, com roteamento por regra, failover e troca de provedor; Pix Automático para recorrência no Brasil | **Aprovada (29/11/2026)** |
| 025 | **MVP em três frentes paralelas** sobre a mesma fundação: Desktop, Web e agentes de negócio na nuvem (ver [03](03-features.md#roadmap)) | **Decidida (29/11/2026)** |
| 019 | WWA+ Desktop local-first com paridade funcional com o OpenBot (workspace e conversa por agente, filas locais, arquivos, navegador embutido, mensagens entre agentes) + camada empresarial | **Aprovada (29/11/2026)** |
| 020 | Termos de provedores: Claude em organizações via chave de API/Bedrock/Vertex/Foundry; login por assinatura só individual, pelo fluxo oficial, nunca compartilhado; WWA+ nunca guarda credenciais de provedor | **Aprovada (29/11/2026)**, sujeita à validação jurídica |
| 021 | **Hermes Agent (MIT)**: base do desenho do WWA+ Harness; empacotado como agente padrão do Desktop **só no MVP**, até o WWA+ Harness assumir na v0.2 | **Decidida (29/11/2026)** |
| 022 | **Tool Gateway** cobrado em créditos (busca web, imagem, TTS, navegador na nuvem) e regra de **cache de prompt intocável** no meio da conversa | **Aprovada (29/11/2026)** |
| 026 | **t3code (MIT) como base técnica** de orquestração e controle remoto: reaproveitar pacotes de protocolo/provedor e `client-runtime` com atribuição e marca própria; seguir sua arquitetura (ver [09](09-orquestracao-e-controle-remoto.md)) | **Decidida (29/11/2026)**: só os pacotes (protocolo/provedor e `client-runtime`), sem fork do app |
| 027 | **Effect** como espinha dorsal dos serviços TypeScript (host e cloud), como no t3code e no OpenBot | **Aprovada (29/11/2026)** |
| 028 | **Orquestrador com event sourcing**: decisão pura, eventos + projeções + recibos + outbox numa transação, efeitos após o commit | **Aprovada (29/11/2026)** |
| 029 | **WWA+ Harness próprio**, autogerenciável e com aprendizado efetivo, em TS + Effect, **portado do desenho do Hermes** (MIT, com atribuição), rodando na cloud e no host e falando ACP; Claude Code, Codex e agentes ACP seguem como harnesses orquestrados (ver [10](10-harness-wwa.md)) | **Decidida (29/11/2026)** |
| 031 | **Learning Engine**: ciclo observar → refletir → propor → verificar → aprovar → canary → medir → manter/reverter; ledger de aprendizado; aprendizado agnóstico de harness (SKILL.md + servidor MCP de memória) | **Aprovada (29/11/2026)** |
| 032 | **Autonomia conquistada** por tipo de tarefa (N0–N3), limitada pela política da organização | **Aprovada (29/11/2026)** |
| 030 | **Controle remoto**: ambiente executa e emite sessões com escopo; relay WWA como broker fora do caminho dos dados; DPoP, aprovação de dispositivo, push selado; `client-runtime` compartilhado; mobile no MVP | **Aprovada (29/11/2026)** |
| 033 | **Plug and play como requisito verificável**: orçamento de fricção por spec, detecção automática, `wwa doctor`, downloads assinados e verificados, atualização silenciosa com rollback, caminhos de ouro em máquinas limpas bloqueando release (ver [11](11-instalacao-e-friccao.md)) | **Aprovada (29/11/2026)** |
| 034 | **Harness × local × credencial independentes**, em desktop, web e celular (ver [12](12-harness-local-credencial.md)) | **Aprovada (29/11/2026)** |
| 035 | **WWA+ Cloud com ambientes gerenciados**: o mesmo host do desktop em sandbox isolado por usuário/agente, volume criptografado, hibernação, rede controlada; roda qualquer harness | **Aprovada (29/11/2026)** |
| 036 | **Credenciais**: créditos WWA+, BYOK em cofre injetado só no ambiente do agente, login de assinatura só pelo fluxo oficial com token guardado pelo CLI no ambiente do usuário; **matriz de termos** por provedor × modo × local × compartilhamento | **Aprovada (29/11/2026)**, sujeita à validação jurídica |
| 037 | **WhatsApp não oficial opcional** (whatsmeow), entregue pelo **provedor de canais Uniq** (ADR 040), sem sidecar Go no WWA+; desligado por padrão, ligado pelo admin com aceite de riscos, uso conversacional, migração para a API oficial em 1 clique | **Decidida (29/11/2026, revisada)** |
| 038 | **Global desde o nascimento**: pt-BR, en e es no dia 1; organizações por país (BR, US, UE) com regras fiscais, de privacidade e pagamento em adaptadores; multimoeda (valor + ISO 4217, câmbio datado); créditos com preço por moeda; regiões de dados BR, US e UE (ver [14](14-global-idiomas-paises-moedas.md)) | **Decidida (29/11/2026)** |
| 039 | **Hub de conexões**: WhatsApp (oficial e não oficial), Meta, outras redes, e-mail, sites e plugins de CMS/lojas, com modos atender/publicar/ouvir/aprender (ver [13](13-conexoes-canais.md)) | **Aprovada (29/11/2026)** |
| 040 | **Uniq.chat integrada, nunca fundida (opção A)**: a Uniq é plataforma externa e **provedor de canais** do WWA+ (WhatsApp oficial/híbrido/não oficial, redes, webchat) via API, webhooks e MCP; modos "gerenciado pelo WWA+" e "traga sua conta"; o WWA+ mantém fundação própria em TS e usa os docs da Uniq como referência para replicar features; sem código, banco, repositório ou deploy compartilhados (ver [15](15-uniq-no-fluxo.md)) | **Decidida (29/11/2026)** |
| 041 | **Conta Uniq conectada como multiplicador**: provedor `uniq` em várias famílias de adaptador (canais, contexto, ferramentas, eventos, resultados); conexão por OAuth ou código; regra de um dono por conversa (ver [16](16-conta-uniq-conectada.md)) | **Aprovada (29/11/2026)** |
| 042 | **Camada de colaboração entre agentes**: coordenador × orquestrador separados; delegação por **ferramentas MCP** (`delegate_task`, `ask`, `reply`, `report_done`, estilo T3 Code) e por **CLI + skill** (estilo Orca) sobre o mesmo motor; Run → Task (DAG) → Dispatch (fencing de tentativas obsoletas) → Worker; mailbox persistida que acorda o destinatário; **AppThread × ProviderThread** com cursor e handoff portátil; isolamento de negócio (workspace, rascunho transacional, travas por recurso, revisor obrigatório); Runs determinísticos, agênticos ou híbridos (ver [09](09-orquestracao-e-controle-remoto.md)) | **Aprovada (29/11/2026)** |
| 043 | **Bots em ferramentas de trabalho** (Slack, Teams, Linear, GitHub, Google Chat) como canais internos dos colegas de IA, executando com a identidade do dono e respondendo como bot; conteúdo lido é dado, nunca instrução | **Aprovada (29/11/2026)** |
| 044 | **Context Fabric**: fonte única de contexto entregue a qualquer provedor (ponte de instruções AGENTS.md/CLAUDE.md/GEMINI.md, ponte de skills SKILL.md, servidor MCP de memória com escopos, MCP de contexto da empresa) (ver [17](17-contexto-compartilhado-entre-provedores.md)) | **Aprovada (29/11/2026)** |
| 045 | **Roteamento por papel** (Explorador, Bibliotecário, Oráculo, Planejador, Executor, Revisor) com modelo, ferramentas e orçamento por papel, em paralelo, aprendido pelo Learning Engine | **Aprovada (29/11/2026)** |
| 046 | **Robustez do host**: observar → atualizar fatos → derivar status; host destacado por sessão; ciclo de feedback para o agente dono; revisor antes da pessoa | **Aprovada (29/11/2026)** |
| 047 | **Harness personalizável pela empresa**: constituição em camadas (plataforma → Enterprise → organização → time → agente → usuário, só aperta), compilada em instruções, regras determinísticas do Governor, juiz de política e suíte de testes; vale também para agentes de terceiros (ver [18](18-harness-personalizavel.md)) | **Aprovada (29/11/2026)** |
| 048 | **Laboratório de conduta**: cenários gerados da constituição (inclusive adversariais), comparação de versões, bloqueio de regressão, canary e monitoramento de adesão; piloto com 3–5 clientes para validar a hipótese | **Aprovada (29/11/2026)** |
| 049 | **Adaptadores de harness** (LoRA treinado com RL em tarefas verificáveis dentro do WWA+ Harness, padrão Hugging Face): níveis plataforma, Pack e empresa (opt-in), ambientes de RL a partir do Laboratório de conduta, serviço multi-LoRA por tenant, super-adaptador; aprendizado em três níveis (contexto, procedimento, pesos) | **Aprovada (29/11/2026)** |
| 050 | **Multiplayer e compartilhamento em equipe** (modelo Polaris): sessões compartilhadas (assistir/dirigir), passar a posse com troca de credenciais, autoria e identidade por mensagem, threads privadas, @menção, takeover do admin, bifurcar, consumo por pessoa; agentes, skills, Runs e constituições compartilhados por time/departamento (ver [19](19-multiplayer-e-compartilhamento.md)) | **Aprovada (29/11/2026)** |
| 051 | **Segredos inseridos na saída**: chaves nunca chegam ao ambiente (marcador + proxy de rede), chaves do time com escolha de quem usa, credenciais curtas e aprovação de colega para alterar produção, pool de contas com failover | **Aprovada (29/11/2026)** |
| 052 | **Entregáveis e artefatos**: entregável em aba ao lado da sessão, comentários por trecho que voltam ao agente, rastreabilidade, aba de artefatos, transcript visual (HTML clicável, gráficos, tabelas, diagramas) | **Aprovada (29/11/2026)** |
| 053 | **O agente opera o WWA+**: comandos de app em linguagem natural, cartões de confirmação para chaves/MCP/skills, scripts de preparação, relato de bug | **Aprovada (29/11/2026)** |
| 054 | **Agentes como atores**: cada instância de agente é um ator (caixa de entrada, estado, um turno por vez) num runtime isolado por harness; extensões escritas pelo agente rodam isoladas; separação definição × instância × sessão; spike de biblioteca de atores em TS (ver [20](20-plataforma-2027.md)) | **Aprovada (29/11/2026)** |
| 055 | **Filesystem da organização com RBAC**, montável em qualquer ambiente, separado do computador; versão por diretório (git/jj); permissões por agente, por quem iniciou o turno ou interseção; segredos nunca em arquivos | **Aprovada (29/11/2026)** |
| 056 | **Conversa separada da sessão**: conversa é objeto de primeira classe onde agentes publicam por ferramenta; sessão é inspeção/depuração | **Aprovada (29/11/2026)** |
| 057 | **Listeners e monitores** criados sob demanda por agentes (webhook, e-mail, Uniq, Connector, Kafka, WebSocket, CDC, cron) com filtros determinísticos ou por modelo; superconjunto de check-ins e vigiar eventos | **Aprovada (29/11/2026)** |
| 058 | **Workflows como código** gerados e editados por agentes; o Flow Builder visual vira visualização e ajuste (revisa o pilar P3) | **Aprovada (29/11/2026)** |
| 059 | **Tudo é app**: telas do produto como apps padrão forkáveis por organização/usuário, modificados por agentes sob comando; apps gerados (revisão, painéis, portais); contêineres múltiplos; apps isolados acessando dados só pelas APIs | **Aprovada (29/11/2026)** |
| 060 | **Sistema de plugins** com núcleo pequeno: manifesto versionado, permissões declaradas, worker em qualquer linguagem via JSON-RPC por stdio, páginas e configurações contribuídas, ligar/desligar com elevação | **Aprovada (29/11/2026)** |
| 061 | **Vocabulário canônico versionado** no contrato de drivers: núcleo entende só ACP + vocabulário WWA+, tradução específica fora do núcleo, primitivas com lease/idempotência/ordenação, falha fechada, verificador de conformidade no CI | **Aprovada (29/11/2026)** |
| 062 | **Principal tipado e elevação**: toda requisição ao host tem Principal tipado; multiusuário vem do plano de controle; ações sensíveis exigem confirmação forte de curta duração; modo somente leitura | **Aprovada (29/11/2026)** |
| 063 | **Glossário de domínio** mantido como fonte única de termos para pessoas e agentes de código ([21](21-glossario.md)) | **Aprovada (29/11/2026)** |
| 064 | **Esforço e interruptores do provedor como configuração gerenciada**: roteamento por (modelo, esforço); catálogo de padrões por provedor; registro do modelo que respondeu; política de fallback por papel para conteúdo não confiável (ver [22](22-configuracao-dos-modelos.md)) | **Aprovada (29/11/2026)** |
| 065 | **Constituição base da plataforma** (diretivas de qualidade: resultado primeiro, intenção legítima explícita, verificar antes de entregar, marcar suposições, voz simples) e **contrato de conclusão** ENTREGUE · PRECISA CONFERIR · BLOQUEADO | **Aprovada (29/11/2026)** |
| 066 | **Linter da constituição** no Laboratório de conduta: aponta padrões que pioram o modelo (personas sem regras, mensagens de sistema falsas, texto codificado, pressão, extração de raciocínio, regras antigas) | **Aprovada (29/11/2026)** |
| 067 | **Galeria** de skills, agentes, Packs, workflows, apps, listeners, constituições e Context Packs; **replicar** = fork para o filesystem da organização + setup + conexões + constituição + sandbox + canary; selos Oficial/Parceiro/Comunidade/Da sua empresa (ver [23](23-galeria-skills-e-agentes.md)) | **Aprovada (29/11/2026)** |
| 068 | **Open source como skill/plugin só com licença compatível** (MIT, Apache-2.0, BSD), em sandbox, com versão fixada e revisão de segurança | **Aprovada (29/11/2026)** |
| 069 | **Cérebro da Empresa como wiki viva** em markdown (raw/wiki/projects, uma página por entidade, recibos), busca texto + links com vetores como complemento, segundo cérebro por pessoa (ver [24](24-cerebro-wiki-viva.md)) | **Aprovada (29/11/2026)** |
| 070 | **Modelos de decisão** (Jev e similares) como tipo de provedor: perguntas tipadas para filtros de listeners, juiz de política, roteamento, triagem e gates; LLM juiz com justificativa em amostras | **Aprovada (29/11/2026)** |
| 071 | **Higiene de avaliação**: treino + conjunto separado, juiz sozinho não certifica upgrade, runtime decide a parada, compactação sem resumo de resumo, diagnóstico de memória em três falhas | **Aprovada (29/11/2026)** |
| 072 | **Mapa Vivo**: engenharia de grafos sem especialista, com lentes de conhecimento e de trabalho no mesmo canvas, modelos por setor, propostas de agentes com recibo, revisão em cartas, missões, modo jardim, simulação e replay; ontologia = Modelo Canônico; travessia sem LLM por salto; visão em lista equivalente; **motor**: ROUTER.md (< 500 tokens), index.md (uma linha por nó), nós de uma ideia, ligações só para dependências, state.md, recuperação como lógica antes do modelo, prova de economia (tokens, tempo, acerto) (ver [25](25-grafos-faceis-e-ludicos.md)) | **Aprovada (29/11/2026)** |
| 073 | **Time base de agentes**: 18 áreas do design system WWA (uma área, um agente, uma forma, uma cor) coordenadas pelo Chefe, cada uma com especialistas, constituição da área, skills, workflows, apps, listeners, conexões sugeridas e métricas; transversais Assistente pessoal, Tarefas em massa e Comunicações (ver [26](26-time-base-de-agentes.md)) | **Aprovada (29/11/2026)** |
| 074 | **Modelo comercial**: o custo de modelo é do cliente (conta própria: chave de API ou login na assinatura do provedor); o WWA+ cobra a plataforma em **planos em dólar** (Free + pagos); créditos WWA+ ficam para consumo da plataforma (WWA+ Cloud, Tool Gateway) e o gateway de modelos com créditos vira opcional (ver [01](01-visao-produto.md) e [12](12-harness-local-credencial.md)) | **Decidida (29/11/2026)** |
| 075 | **Processo de construção**: time de duas partes (o dono do produto e o Claude), evolução etapa a etapa, cada etapa termina utilizável, testada e revisada, com padrão de código de empresa de grande porte | **Decidida (29/11/2026)** |
| 076 | **Engenharia de contexto do repositório** (três camadas: regras globais enxutas, regras por caminho, referência sob demanda; `examples/`; portões de validação e nota de confiança nos planos; `progress.md`; `/prime-*` e `/validate`) para o time de duas partes trabalhar entre sessões (ver [27](27-engenharia-de-contexto.md)) | **Decidida (29/11/2026)** |
| 077 | **Contexto em três camadas nos agentes dos clientes** (constituição base + router sempre, regras da área sob demanda, referências pelo Bibliotecário) e **brief do agente** com nota de prontidão antes de publicar | **Aprovada (29/11/2026)** |
| 078 | **Compatibilidade com o Unified Harness Protocol (UHP)**: a API pública de tarefas de agente segue o UHP (formato da OpenAI Responses API com `harness_id`/`agent_id`, SSE, `previous_response_id`, arquivos, cancelamento, falhas tipadas, idempotência e trace W3C) e passa na suíte de conformidade dele no CI; um **driver UHP genérico** permite usar servidores UHP do cliente (ex.: HarnessRouter, Apache-2.0) como harness. Alternativa descartada: depender do HarnessRouter como camada de execução (Python, single-tenant, sem RBAC/créditos/constituição) (ver [05](05-referencias-open-source.md) e [09](09-orquestracao-e-controle-remoto.md)) | **Aprovada (30/11/2026)** |
| 079 | **Doutrina harness, loop e grafo** e **portões pelo preço de desfazer**: toda tarefa tem "concluído quando"; ENTREGUE exige evidência determinística ou observável; o mesmo resultado duas vezes escala; toda ferramenta declara o preço de desfazer (desconhecido = sem desfazer); para ações sem desfazer a autonomia vem de regra assinada por pessoa + histórico, e toda ação com efeito gera recibo assinado. Alternativa descartada: liberar ações por limiar de confiança do modelo (ver [28](28-harness-loop-grafo.md)) | **Aprovada (30/11/2026)** |
| 080 | **Fonte única de agentes e skills com adaptadores gerados por harness** (aliases de modelo, tradução de permissões, limite de tamanho com transbordo, matriz de capacidades, ida e volta nos CLIs reais). Alternativa descartada: manter uma versão escrita à mão por ferramenta (ver [17](17-contexto-compartilhado-entre-provedores.md)) | **Aprovada (30/11/2026)** |
| 081 | **Selo Verificado com juiz determinístico** (casos públicos e ocultos, armadilha, parar e perguntar, várias rodadas por harness × modelo, intervalo de Wilson, falha do harness à parte). Alternativa descartada: certificar com juiz por modelo ou com lint estático (ver [23](23-galeria-skills-e-agentes.md)) | **Aprovada (30/11/2026)** |
| 082 | **Servidor MCP do WWA+ desde o v0 (etapa E2)**: tools geradas dos mesmos contratos da API (paridade testada no CI), OAuth com registro dinâmico, código de pareamento e chaves escopadas, conjuntos de tools com padrão pequeno e busca, escrita pelo preço de desfazer com pedido de aprovação, **o MCP nunca aprova nem toca credenciais**, guarda de resposta; os agentes internos usam as mesmas tools. Alternativa descartada: deixar o MCP para a v1, depois da API (ver [29](29-servidor-mcp.md)) | **Aprovada (30/11/2026)** |
| 083 | **Fábrica de conhecimento**: agentes e pessoas sinalizam conhecimento faltante ou errado; um **Curador** em segundo plano mantém skills, wiki e guias de acesso a dados a partir de sinais, fontes brutas e rastros, com a régua de aprovação por tipo de mudança; dado que muda rápido é lido ao vivo, não copiado. Alternativas descartadas: manutenção manual e agentes editando o conhecimento que usam (ver [24](24-cerebro-wiki-viva.md)) | **Aprovada (30/11/2026)** |
| 084 | **Interface**: o design system WWA (Roxo e Papel, uma palavra em itálico por título, losangos, grão, transição de foco) é a única fonte visual; componentes do shadcn, do 21st.dev (só com licença compatível, registrada) e do AI Elements entram como código nosso redesenhado com os tokens; os mascotes são os agentes do time, desenhados por um renderer procedural próprio (web: Canvas/WebGL; mobile: Skia) com expressões ligadas aos estados reais; UI gerada por agentes só a partir de um catálogo tipado. Alternativas descartadas: visual padrão de um kit pronto e mascotes em Rive/Lottie no produto (ver [30](30-interface-e-design.md)) | **Aprovada (30/11/2026)** |
| 085 | **Artefatos e mini apps em três níveis**: blocos do catálogo tipado na conversa; artefatos de tipo (o tipo cuida do visual, o agente escreve os dados) com exportação para formatos de escritório; mini apps escritos pelo agente num **runtime isolado** (origem própria, sandbox, sem rede direta, ponte com a plataforma) com **capacidades declaradas e aprovadas** (dados com as permissões de quem vê, banco, sala, agente, ações pelo preço de desfazer, arquivos, agenda); publicação externa sempre com aprovação e checagem de dados sensíveis. Alternativas descartadas: só UI tipada (limita o que o agente entrega) e HTML livre com acesso direto a dados e rede (inseguro) (ver [31](31-artefatos-e-mini-apps.md)) | **Aprovada (30/11/2026)** |
| 086 | **Time ao vivo**: uma projeção do log de eventos alimenta três visões sincronizadas (Órbita, Escritório isométrico com chão de losangos e Lista), modo TV sem conteúdo e replay; só eventos reais se mexem; RBAC e régua de visibilidade aplicados. Alternativas descartadas: imagens decorativas de rede neural e reproduzir o visual de um jogo existente (ver [32](32-time-ao-vivo.md)) | **Aprovada (30/11/2026)** |
| 087 | **Gateway MCP único** para toda ferramenta de todo agente (nativos, Composio e Pipedream atrás de um adaptador, MCP remoto e local, OpenAPI, Uniq): credenciais injetadas na saída e nunca vistas pelo agente, RBAC, preço de desfazer por tool, conjuntos por agente, **fixação das definições com quarentena**, conteúdo de tool tratado como dado; cliente MCP remoto conforme a especificação de autorização (RFC 9728, Client ID Metadata Document, registro dinâmico como alternativa, PKCE, RFC 8707); Composio com apps OAuth próprios para white-label. Alternativas descartadas: cada harness falar direto com cada servidor (credenciais espalhadas, sem governança) e um único agregador sem adaptador (ver [33](33-integracoes-e-mcp.md)) | **Aprovada (30/11/2026)** |
| 088 | **Times de modelos e revisão cruzada**: presets Econômico, Equilibrado e Máxima qualidade definem modelo e esforço por papel (coordenador, conselheiro, executores, revisão) em classes resolvidas pelo catálogo da organização, com custo e taxa de sucesso medidos; revisão cruzada com revisores de fornecedores diferentes entre si e do executor, em contextos separados, obrigatória em ações sem desfazer, com consenso (discordância vira PRECISA CONFERIR, sem desempate por terceiro modelo). Alternativas descartadas: escolha manual de modelo por papel como único caminho e revisão por um único modelo ou por modelos do mesmo fornecedor (ver [22](22-configuracao-dos-modelos.md)) | **Aprovada (30/11/2026)** |
| 089 | **Agentes como membros**: diretório único de membros (pessoas e agentes) desde a E1; cada agente tem departamento, time, função pelo mesmo sistema de roles, **pessoa responsável obrigatória**, gestor e "trabalha para"; ações registradas com agente, quem pediu, quem aprovou e responsável; visões Feito para mim, Meus agentes e página do time com pessoas e agentes; passagem automática ao gestor quando o responsável sai. Alternativa descartada: agente apenas como recurso possuído por um time (sem responsável, cargo nem convivência visível) (ver [34](34-agentes-como-membros.md)) | **Aprovada (30/11/2026)** |
| 090 | **Fila de atenção e Ilha do desktop**: uma projeção por pessoa com tudo o que precisa dela (aprovações, perguntas, passos no navegador, falhas, entregas) alimenta a Ilha do desktop, a pílula da web, o inbox, o push, o Live Activity do iOS e as notificações do Android; resolver em um lugar some de todos; ações rápidas pelos mesmos portões, com Touch ID ou Windows Hello nas ações sem desfazer acima do limite e proteção contra captura de tela. Alternativa descartada: cada superfície com a própria lista de pendências (ver [35](35-ilha-e-fila-de-atencao.md)) | **Aprovada (30/11/2026)** |
| 091 | **Galeria como vitrine única**: agentes, times, skills, apps, conexões (o mesmo catálogo do doc 33), workflows e conduta numa só vitrine, organizada pelas áreas da empresa; versões como pacotes fechados com hash e revisão, recibos de instalação, atualização com "manter a minha ou trocar", experimentar antes de instalar e páginas públicas com cartão de compartilhamento. Alternativa descartada: catálogos separados por tipo (ver [23](23-galeria-skills-e-agentes.md)) | **Aprovada (30/11/2026)** |
| 092 | **Criação fluida**: agentes e workflows nascem de uma frase, com cartão de prévia, até 3 perguntas com sugestão, teste ou simulação sem efeitos e publicação; workflows em código mostrados como cartões verticais editáveis em linguagem de negócio; terminal, logs e JSON só no modo desenvolvedor; orçamento de fricção nos portões de release. Alternativas descartadas: editor de formulário vazio e canvas de nós como caminho padrão; interfaces que imitam terminal (ver [36](36-criacao-fluida.md)) | **Aprovada (30/11/2026)** |
| 093 | **Ajustes por hierarquia e telas de gestão**: seções Pessoal, Workspace, Organização, Enterprise, Cobrança, Desenvolvedores e Recursos em teste conforme as permissões; padrões dos agentes, memória, agenda, uso de modelos separado dos créditos, biblioteca de arquivos e armazenamento, cofre ampliado e perfis de navegador, importação de outras plataformas, exportação da organização sem credenciais e tela remota de ambientes. Alternativa descartada: ajustes por servidor, como no OpenBot (ver [37](37-ajustes-e-telas-de-gestao.md)) | **Aprovada (30/11/2026)** |
| 094 | **Sala limpa para funcionalidades de terceiros**: código MIT, Apache ou BSD pode ser reaproveitado com atribuição; código não comercial ou source-available (OpenBot, `enterprise/` do OpenMausBot) e produtos fechados viram só especificação funcional escrita por nós; REA (MIT) usado apenas onde os termos permitem, com saída em especificação, nunca código reconstruído. Alternativa descartada: reconstruir código de produtos com licença restritiva (ver [05](05-referencias-open-source.md)) | **Aprovada (30/11/2026)** |
| 095 | **OpenMausBot (núcleo Apache-2.0) como segunda base candidata do desktop**, ao lado dos pacotes do t3code: o spike da spec 030 decide módulo a módulo entre reaproveitar, adaptar ou construir; `enterprise/` e as marcas ficam de fora. Alternativa descartada: reconstruir do zero o que já existe em código Apache (ver [05](05-referencias-open-source.md)) | **Aprovada (30/11/2026)** |
| 096 | **Busca única, adicionar skill em segundos e o Batedor**: uma busca em linguagem natural sobre agentes, times, skills, apps, conexões e workflows (empresa, Galeria e mercado), em que fama não passa na frente de qualidade verificada; skill entra por pedido, link, arquivo ou Galeria e cai no mesmo cartão; o Batedor garimpa o mercado com licença, segurança, conversão, testes e **curadoria humana obrigatória** antes da Galeria pública, e busca sob demanda para cada organização conforme a política dela. Alternativa descartada: importar automaticamente o que está em alta sem curadoria (ver [38](38-buscar-adicionar-e-batedor.md)) | **Aprovada (30/11/2026)** |
| 097 | **Lições do OpenBot mapeado** (sala limpa): protocolo entre clientes e host com versões congeladas, negociação de capacidades e janela de suporte de 60 dias; **cadeia de quem pediu** limitando delegações ao direito de quem começou; conteúdo remoto bloqueado por padrão nas respostas; fila de mensagens editável com direcionar ou enfileirar; tabelas da organização; SSO e SCIM na v0.2; guardas no CI (migrações congeladas, preservação de dados, orçamento de contexto). Alternativas descartadas: copiar o desenho de uma instância por cliente e o acesso total por padrão (ver [39](39-openbot-mapeado.md)) | **Aprovada (30/11/2026)** |
| 098 | **Motor de fala próprio**: transcrição com Whisper (MIT) na nossa GPU e síntese com modelos abertos de licença permissiva, cobrados em créditos de plataforma com franquia por plano; a pessoa pode escolher usar a **conta de modelo conectada ao agente** (custo na conta do cliente, respeitando os termos de cada assinatura) ou o **Whisper no aparelho** no desktop; motor próprio como reserva. Alternativa descartada: depender só de APIs de voz de terceiros (custo por minuto, privacidade e provedores de texto sem áudio) (ver [40](40-voz-e-motor-de-fala.md)) | **Aprovada (30/11/2026)** |
| 099 | **Raspagem e navegação com proxies personalizados**: motor padrão **Crawl4AI** (Apache-2.0) usado como biblioteca num **worker Python próprio** (`apps/scraper`, única exceção ao TypeScript), porque o servidor pronto do Crawl4AI só aceita um proxy por servidor; porta `WebScraper` no core e provedor em `adapters/providers/scraping/`; **perfis de proxy por workspace** com credenciais no cofre; guarda SSRF na API e no worker; `robots.txt` e limites por domínio por padrão; **CloakBrowser** como navegador furtivo opcional, desligado por padrão e com a chave do cliente. Alternativas descartadas: um servidor Crawl4AI por perfil de proxy (pesado), reimplementar o Crawl4AI em TypeScript (custo e atraso) e furtividade ligada por padrão (risco jurídico) (ver [41](41-raspagem-navegacao-e-proxies.md)) | **Proposta (30/11/2026)** |
| 100 | **Hosts da organização compartilhados, VPS plug and play e Auditoria e Uso**: o host (doc 09) pode ser **da organização**, com pessoa responsável, e é compartilhado com pessoas, times e departamentos pelos papéis usar, operar e administrar, decididos por `authz.can()`; acesso remoto por **túnel só de saída** e relay que não lê o conteúdo; credenciais dos provedores no **cofre local do host**; hosts por comando de instalação, por **VPS criada na conta do cliente** (cloud-init) ou na WWA+ Cloud, com vários harnesses e modelos no mesmo host; módulo **Auditoria e Uso** que junta atividade, uso por pessoa, consumo por modelo, agente, time e host, alertas e exportação para SIEM. Alternativas descartadas: VPN ou porta aberta no cliente (atrito e risco), relay que guarda conteúdo (privacidade) e hospedar só na nuvem da WWA (não atende quem precisa rodar perto dos dados) (ver [42](42-hosts-compartilhados-vps-e-auditoria.md)) | **Proposta (01/12/2026)** |
| 101 | **Rotas e identificadores públicos em inglês (WWA+ multi-país)**: caminhos de URL do web e do backoffice (`/sign-in`, `/settings/defaults`, `/billing`), parâmetros de URL, nomes da API (áreas, procedimentos, campos e valores), eventos de webhook, códigos de erro, comandos e opções da CLI e nomes de arquivo das telas ficam em inglês; o que a pessoa lê vem dos catálogos de idioma (pt-BR, en, es). O `check:routes` recusa rota fora do vocabulário em inglês do harness. A primeira troca (02/12/2026): `/entrar` → `/sign-in`, `/seguranca` → `/security`, `/acessos` → `/access`, `/desenvolvedores` → `/developers`, `/agentes` → `/agents`, `/conexoes` → `/connections`, `/galeria` → `/gallery`, `/para-mim` → `/done-for-me`, `/meus-agentes` → `/my-agents`, `/time` → `/team`, `/tabelas` → `/tables`, `/ajustes` → `/settings`, `/nova-organizacao` → `/new-organization`, `/artefatos` → `/artifacts`, `/painel` → `/dashboard`, `/biblioteca` → `/library`, `/mapa` → `/map`, `/ao-vivo` → `/live`, `/cobranca` → `/billing`; na API, `skills.batedor` → `skills.scout`; na CLI, `contexto`, `eu`, `raspar` e `permissoes` → `context`, `me`, `scrape` e `permissions`. Alternativa descartada: rotas traduzidas por idioma (links quebram ao trocar de idioma e a API deixa de ser estável para integrações) | **Aprovada (02/12/2026)** |
| 018 | Separação plano de controle (cloud WWA: contas, organizações, billing, sinalização) × plano de dados (host da organização: agentes, conversas, filas, contexto), com o host no pool compartilhado, dedicado ou on-premise (inspirado no OpenBot) | **Aprovada (29/11/2026)** |
| 008 | Postgres compartilhado + RLS como padrão; dedicado/self-host para enterprise | **Aprovada (29/11/2026)** |
| 009 | MCP como padrão de skills e integrações | **Aprovada (29/11/2026)** |
| 010 | Spec-Driven Development (GitHub Spec Kit) como processo de construção | **Aprovada (29/11/2026)** |

## Processo de construção: Spec-Driven Development

O WWA+ será construído com **Spec-Driven Development** usando o [GitHub Spec Kit](https://github.github.com/spec-kit/),
que funciona com Claude Code. Cada feature passa por:

1. **Constitution** (uma vez): princípios que toda spec e todo código devem respeitar. Ver `.specify/memory/constitution.md`.
2. **Specify**: o *o quê* e o *porquê* (histórias, critérios de aceite), sem tecnologia.
3. **Plan**: o *como* (arquitetura, contratos, modelo de dados), seguindo este documento.
4. **Tasks**: quebra em tarefas pequenas e testáveis.
5. **Implement**: execução das tarefas, com testes.
6. **Analyze**: checagem de consistência entre spec, plano, tarefas e constitution.

As specs ficam em `specs/NNN-nome-da-feature/` (`spec.md`, `plan.md`, `tasks.md`, contratos).
Ordem sugerida das primeiras specs: veja [`specs/README.md`](../specs/README.md).

## Referências

- WWA+ Desktop (workspace local-first de colegas de IA): [08-workspace-desktop.md](08-workspace-desktop.md)
- Orquestração, harness e controle remoto (mobile): [09-orquestracao-e-controle-remoto.md](09-orquestracao-e-controle-remoto.md)
- WWA+ Harness autogerenciável com aprendizado efetivo: [10-harness-wwa.md](10-harness-wwa.md)
- Qualquer harness, em qualquer lugar, com a credencial do usuário: [12-harness-local-credencial.md](12-harness-local-credencial.md)
- Hub de conexões (WhatsApp, redes sociais, sites): [13-conexoes-canais.md](13-conexoes-canais.md)
- Global: idiomas, países e moedas: [14-global-idiomas-paises-moedas.md](14-global-idiomas-paises-moedas.md)
- Uniq.chat no fluxo (o que já existe e o que falta): [15-uniq-no-fluxo.md](15-uniq-no-fluxo.md)
- Contexto compartilhado entre provedores (Context Fabric e papéis): [17-contexto-compartilhado-entre-provedores.md](17-contexto-compartilhado-entre-provedores.md)
- Harness personalizável com a conduta da empresa: [18-harness-personalizavel.md](18-harness-personalizavel.md)
- Multiplayer e compartilhamento em equipe: [19-multiplayer-e-compartilhamento.md](19-multiplayer-e-compartilhamento.md)
- Plataforma de agentes 2027 (atores, filesystem, conversas, listeners, workflows, apps): [20-plataforma-2027.md](20-plataforma-2027.md)
- Glossário de domínio: [21-glossario.md](21-glossario.md)
- Configuração dos modelos (esforço, interruptores, constituição base): [22-configuracao-dos-modelos.md](22-configuracao-dos-modelos.md)
- Galeria de skills e agentes prontos: [23-galeria-skills-e-agentes.md](23-galeria-skills-e-agentes.md)
- Cérebro da Empresa como wiki viva: [24-cerebro-wiki-viva.md](24-cerebro-wiki-viva.md)
- Mapa Vivo (engenharia de grafos fácil e lúdica): [25-grafos-faceis-e-ludicos.md](25-grafos-faceis-e-ludicos.md)
- Time base de agentes: [26-time-base-de-agentes.md](26-time-base-de-agentes.md)
- Engenharia de contexto (projeto e agentes): [27-engenharia-de-contexto.md](27-engenharia-de-contexto.md)
- Conta Uniq conectada (o que destrava): [16-conta-uniq-conectada.md](16-conta-uniq-conectada.md)
- Repositórios open source estudados (OpenBot é a referência principal, com licença não comercial): [docs/05-referencias-open-source.md](05-referencias-open-source.md)

- Multi-tenancy em Postgres: [ClickHouse: multi-tenant SaaS on Postgres](https://clickhouse.com/resources/engineering/multi-tenant-saas-postgres-architecture), [RLS camada a camada](https://dev.to/bilelsalemdev/multi-tenancy-layer-by-layer-from-row-level-security-to-whole-cluster-isolation-4650), [API multi-tenant em Node com RLS](https://dev.to/1xapi/how-to-build-a-multi-tenant-api-in-nodejs-with-postgresql-rls-2026-guide-3253), [Multi-tenant SaaS 2026: isolamento e billing](https://dev.to/buildbyravirai/multi-tenant-saas-architecture-in-2026-data-isolation-per-tenant-billing-and-scaling-a-2ak9)
- Tauri vs Expo: [Tauri v2: one codebase for all?](https://medium.com/andamp/tauri-v2-one-codebase-4-all-909a07e9c827), [Tauri 2 em 2026](https://blog.codercops.com/blog/tauri-2-desktop-mobile-apps-rust-web-2026), [Comparativo de frameworks mobile 2026](https://dev.to/_6638a39c349d7e9c85ee20/best-mobile-frameworks-2026-react-native-vs-flutter-vs-swiftui-vs-expo-vs-tauri-mobile-3mbo), [Expo + Tauri (Netguru)](https://netguru.com/blog/react-native-expo-tauri)
- Spec-Driven Development: [GitHub Spec Kit](https://github.github.com/spec-kit/), [Microsoft: Spec Kit](https://developer.microsoft.com/blog/spec-driven-development-spec-kit), [Microsoft Learn: Spec Kit](https://learn.microsoft.com/en-us/training/modules/spec-driven-development-github-spec-kit-enterprise-developers/3-examine-github-spec-kit)

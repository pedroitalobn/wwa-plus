---
description: "Tarefas da spec 001 · Fundação do monorepo do WWA+"
---

# Tasks: Fundação do monorepo do WWA+

**Input**: `specs/001-monorepo-foundation/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: pedidos pela spec (cenários independentes de cada história) e pela constitution (art. VIII: contratos e adaptadores com testes).

**Organization**: por história de usuário, na ordem de prioridade da spec.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência pendente)
- **[Story]**: história da spec (US1 a US6)

---

## Phase 1: Setup (estrutura compartilhada)

**Purpose**: o esqueleto do workspace com todos os apps e pacotes da FR-001, passando nas checagens.

- [x] T001 Ligar `erasableSyntaxOnly`, `jsx: react-jsx` e `lib` DOM opcional por pacote em `tsconfig.base.json`; criar `packages/config` com `tsconfig.node.json` e `tsconfig.react.json` que estendem a base (`packages/config/package.json`, `packages/config/tsconfig.*.json`)
- [x] T002 [P] Criar os esqueletos dos apps `admin`, `mobile`, `worker` e `connector` com `package.json` (`@wwa/app-<nome>`, `description`, `wwa.owner`, `wwa.kind: app`, scripts `typecheck` e `test`), `tsconfig.json` e `src/index.ts` mínimo (`apps/admin/`, `apps/mobile/`, `apps/worker/`, `apps/connector/`) — data-model.md AppManifest.description, AppManifest.wwa.owner
- [x] T003 [P] Criar os esqueletos dos pacotes `runtime`, `authz`, `billing`, `context` e `db` no mesmo formato (`packages/<nome>/`) — data-model.md PackageManifest.description, PackageManifest.wwa.owner
- [x] T004 [P] Criar os pacotes base `packages/contracts`, `packages/core`, `packages/adapters` (com `src/providers/` e `src/shared/`), `packages/i18n`, `packages/ui` e `packages/sdk` com manifest, `tsconfig.json` e `src/index.ts`
- [x] T005 Criar os apps base `apps/api`, `apps/web`, `apps/desktop` e `apps/cli` com manifest e `tsconfig.json`
- [x] T006 Rodar `pnpm install` e confirmar que `pnpm typecheck` e `pnpm test` passam com todos os esqueletos (`pnpm-lock.yaml`)

---

## Phase 2: Foundational (pré-requisitos de todas as histórias)

**⚠️ CRITICAL**: nenhuma história começa antes desta fase.

- [x] T007 Implementar `check-manifests` em `tools/harness/src/check-manifests.ts` (todo app e pacote com `description` e `wwa.owner`; FR-002) com testes em `tools/harness/src/manifests.test.ts` e script `check:manifests` no `package.json` da raiz
- [x] T008 [P] Implementar o núcleo do i18n em `packages/i18n/src/` (`catalog.pt-BR.ts` como referência e tipo, `catalog.en.ts`, `catalog.es.ts`, `createTranslator(locale)` com interpolação `{nome}`, plural `{one, other}`, fallback pt-BR, `resolveLocale(input)` para `pt-BR`/`en`/`es`, `formatDate` e `formatNumber` com `Intl`) — data-model.md MessageCatalog
- [x] T009 [P] Testes do i18n em `packages/i18n/src/i18n.test.ts` (interpolação, plural, fallback, resolução de locale, datas por locale)
- [x] T010 [P] Tokens do design system WWA em `packages/ui/src/tokens.css` (modos Roxo `data-theme="dark"` e Papel `data-theme="light"`, tipografia, raios, sombras, movimento, doc 30) e `packages/ui/src/index.ts`

**Checkpoint**: workspace verde, manifests verificados, i18n e tokens disponíveis.

---

## Phase 3: User Story 1 - Ambiente local completo com um comando (Priority: P1) 🎯 MVP

**Goal**: clonar, rodar um comando e ver API, web, desktop e CLI mostrando o mesmo status vindo da API.

**Independent Test**: `pnpm dev` (ou `pnpm dev --sem-servicos`) sobe tudo; web, desktop e `pnpm wwa status` mostram o mesmo status em pt-BR.

### Tests for User Story 1

- [x] T011 [P] [US1] Teste do programa de status com portas falsas em `packages/core/src/status.test.ts` (todas ok → `ok`; uma fora → `degraded`; todas fora → `down`; dependência lenta vira `unavailable` em 2 s) — data-model.md SystemStatus.overall, DependencyHealth.state, DependencyHealth.latencyMs
- [x] T012 [P] [US1] Testes de conformidade offline dos provedores em `packages/adapters/src/providers/database/postgres/postgres.test.ts` e `packages/adapters/src/providers/messaging/nats/nats.test.ts` (endereço inexistente → `unavailable` sem lançar exceção)
- [x] T013 [P] [US1] Teste da API em `apps/api/src/app.test.ts` chamando `system.status` pelo app Hono em memória com portas falsas

### Implementation for User Story 1

- [x] T014 [US1] Contrato `system.status` em `packages/contracts/src/system.ts` com Zod e `@orpc/contract` — data-model.md SystemStatus.name, SystemStatus.version, SystemStatus.environment, SystemStatus.checkedAt, SystemStatus.dependencies, DependencyHealth.kind
- [x] T015 [US1] Portas `DatabaseHealth` e `MessagingHealth` e o programa Effect `checkSystemStatus` em `packages/core/src/status.ts` (tempo limite de 2 s por dependência)
- [x] T016 [P] [US1] Provedor Postgres (`pg`, `SELECT 1`) em `packages/adapters/src/providers/database/postgres/index.ts`
- [x] T017 [P] [US1] Provedor NATS (conectar e `flush`) em `packages/adapters/src/providers/messaging/nats/index.ts`
- [x] T018 [US1] API em `apps/api/src/app.ts` (Hono + `RPCHandler` do oRPC em `/rpc`, `GET /health`) e `apps/api/src/main.ts` (configuração por variáveis de ambiente com padrões, porta 4310, logs estruturados)
- [x] T019 [US1] Cliente tipado em `packages/sdk/src/client.ts` (`createWwaClient({ baseUrl })` com `RPCLink`)
- [ ] T020 [US1] Web em `apps/web/` (Vite, `index.html`, `src/main.tsx`, `src/router.tsx` com TanStack Router, `src/routes/status.tsx` com TanStack Query e o cliente do SDK, gancho `useT` de `packages/ui`, tokens WWA, seletor de idioma e de modo; porta 5310)
- [ ] T021 [US1] CLI em `apps/cli/src/main.ts` (`wwa status`, `--json`, `--api`, `--lang`, códigos de saída do contrato em `contracts/cli.md`) e script `wwa` na raiz
- [ ] T022 [US1] Desktop em `apps/desktop/` (`src/main/index.ts` como host com `BrowserWindow` seguro, `src/preload/index.ts` expondo `DesktopBridge` via `contextBridge`, carregando o servidor do Vite do web em desenvolvimento) e contrato em `packages/contracts/src/desktop.ts` — data-model.md DesktopBridge
- [ ] T023 [US1] `compose.yaml` (Postgres 16 na 5433, NATS 2 com JetStream na 4223, volumes nomeados)
- [ ] T024 [US1] Comando de desenvolvimento em `tools/dev/src/dev.ts` (verifica Node, Docker e portas; gera `.env` com padrões; sobe o compose; roda `turbo run dev`; pula o desktop sem tela; `--sem-servicos`), `tools/dev/src/stop.ts` e `tools/dev/src/reset.ts`, com mensagens do `packages/i18n` e scripts `dev`, `dev:stop`, `dev:reset` na raiz
- [ ] T025 [US1] Ponta a ponta em `apps/web/e2e/status.spec.ts` com Playwright (sobe API e web, confere o status vindo da API) e script `e2e` na raiz

**Checkpoint**: US1 funcionando sozinha.

---

## Phase 4: User Story 2 - Contratos como fonte única da verdade (Priority: P1)

**Goal**: contrato definido uma vez; consumidor incompatível apontado antes do merge; entrada inválida recusada com erro padronizado.

**Independent Test**: renomear um campo só no contrato faz `pnpm typecheck` falhar na API, no web e na CLI; entrada inválida no `system.echo` recebe 400.

- [ ] T026 [P] [US2] Contrato `system.echo` em `packages/contracts/src/system.ts` (entrada `{ message }` de 1 a 200 caracteres) e implementação em `apps/api/src/app.ts`
- [ ] T027 [P] [US2] Testes de contrato em `apps/api/src/contract.test.ts` (entrada inválida → `BAD_REQUEST` padronizado sem chegar ao handler; saída fora do esquema é recusada)
- [ ] T028 [US2] Teste de compatibilidade em `packages/contracts/src/contract-usage.test-d.ts` que falha a checagem de tipos se o formato do status mudar sem atualizar os consumidores (usado pelo `typecheck`)
- [ ] T029 [US2] Garantir que web, desktop e CLI usam só `@wwa/sdk` (nenhum tipo de status redeclarado) e documentar em `packages/contracts/AGENTS.md`

**Checkpoint**: US1 e US2 funcionando.

---

## Phase 5: User Story 3 - Fronteiras de arquitetura verificadas automaticamente (Priority: P1)

**Goal**: as cinco regras de `contracts/boundaries.md` bloqueiam violações, com arquivo, regra e correção.

**Independent Test**: cada exemplo que viola uma regra é recusado; o código real passa sem falso positivo.

- [ ] T030 [P] [US3] Testes com exemplos que violam e que passam em `tools/harness/src/boundaries.test.ts` (uma regra por vez) — data-model.md BoundaryRule.id, BoundaryRule.message, BoundaryRule.fix
- [ ] T031 [US3] Verificador em `tools/harness/src/boundaries.ts` (leitura de imports estáticos e dinâmicos, resolução de `@wwa/*` para pastas, regras e lista de pacotes de fornecedor) e `tools/harness/src/check-boundaries.ts` com script `check:boundaries`
- [ ] T032 [US3] Rodar no repositório e confirmar zero violações; incluir no `validate`

**Checkpoint**: US1 a US3.

---

## Phase 6: User Story 4 - Qualidade verificada localmente e em todo PR (Priority: P2)

**Goal**: o mesmo `pnpm validate` local e no CI, com só o afetado reverificado nos PRs, segredos bloqueados e dependências conferidas.

**Independent Test**: um PR com erro de formatação, de tipo ou teste falhando é bloqueado; um PR que muda um pacote só reverifica ele e os dependentes.

- [ ] T033 [P] [US4] `check-deps` em `tools/harness/src/check-deps.ts` com testes (recusa `*`, `latest` e URLs soltas nos `package.json`) e script `check:deps`
- [ ] T034 [P] [US4] Configuração do Turborepo para `typecheck`, `test` e `dev` com dependências entre pacotes e cache em `turbo.json`
- [ ] T035 [US4] Workflow `.github/workflows/ci.yml`: matriz Linux, macOS e Windows; `pnpm install --frozen-lockfile`; `pnpm validate` (com `--affected` nos PRs); Gitleaks; `pnpm audit --audit-level high`; Playwright no Linux
- [ ] T036 [US4] Atualizar `validate` na raiz para incluir todos os verificadores (`check:manifests`, `check:boundaries`, `check:i18n`, `check:deps`, `check:context`)

**Checkpoint**: US1 a US4.

---

## Phase 7: User Story 5 - Multilíngue desde o primeiro dia (Priority: P2)

**Goal**: todo texto visível vem dos catálogos pt-BR, en e es; textos soltos e chaves faltando são apontados.

**Independent Test**: um `<p>Olá</p>` num componente é apontado com arquivo e linha; apagar uma chave do `es` falha nos tipos e no verificador; trocar o idioma muda todos os textos e o formato de data.

- [ ] T037 [P] [US5] Testes do verificador em `tools/harness/src/i18n-check.test.ts` (texto entre tags, atributos `title`, `aria-label`, `placeholder` e `alt` com texto, chaves faltando entre catálogos)
- [ ] T038 [US5] Verificador em `tools/harness/src/i18n-check.ts` e `tools/harness/src/check-i18n.ts` com script `check:i18n`
- [ ] T039 [US5] Completar os catálogos en e es para todas as telas e mensagens da CLI e do `pnpm dev` em `packages/i18n/src/catalog.*.ts`
- [ ] T040 [US5] Teste ponta a ponta trocando o idioma da tela de status em `apps/web/e2e/status.spec.ts` (pt-BR, en, es)

**Checkpoint**: US1 a US5.

---

## Phase 8: User Story 6 - Convenções para pessoas e agentes de código (Priority: P3)

**Goal**: instruções na raiz e por área, exemplos canônicos, comandos de contexto e validação, verificação de deriva.

**Independent Test**: um agente cria um pacote novo só com as instruções e passa em todas as checagens na primeira tentativa.

- [ ] T041 [P] [US6] Instruções por área: `packages/adapters/AGENTS.md`, `apps/desktop/AGENTS.md`, `packages/contracts/AGENTS.md` e regras com `paths:` em `.claude/rules/adapters.md`, `.claude/rules/desktop.md`, `.claude/rules/contracts.md`, `.claude/rules/i18n.md`, `.claude/rules/testing.md`
- [ ] T042 [P] [US6] Exemplos canônicos em `examples/` (contrato, provedor, programa Effect, teste, texto i18n) com `examples/README.md`
- [ ] T043 [P] [US6] Comandos `/prime-backend`, `/prime-web`, `/prime-desktop` e `/validate` em `.claude/commands/`
- [ ] T044 [US6] `check-context` em `tools/harness/src/check-context.ts` com testes (AGENTS.md da raiz até 500 linhas, por área até 150) e script `check:context`
- [ ] T045 [US6] Atualizar `AGENTS.md` da raiz com a estrutura real, os comandos novos e o fluxo de specs

**Checkpoint**: todas as histórias.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T046 [P] `specs/001-monorepo-foundation/progress.md` com o que foi feito, o que falta e decisões (FR-029)
- [ ] T047 Rodar o `quickstart.md` inteiro e registrar o que foi verificado aqui e o que só o CI ou uma máquina com Docker e tela verificam
- [ ] T048 Atualizar `features.json` (E1-001, E1-002, E1-003) só com verificação real e o `progress.md` da raiz

---

## Dependencies & Execution Order

- **Setup (Phase 1)** → **Foundational (Phase 2)** → histórias.
- **US1** depende só da fundação. **US2** estende o contrato e a API da US1. **US3** é independente (pode rodar em paralelo à US1).
- **US4** depende de US3 (inclui o verificador de fronteiras no CI). **US5** depende da US1 (telas e mensagens a traduzir).
- **US6** pode começar depois da US1; fecha por último porque descreve a estrutura real.

## Parallel Example: User Story 1

```text
T011 status.test.ts · T012 testes dos provedores · T013 app.test.ts      (em paralelo)
T016 provedor Postgres · T017 provedor NATS                               (em paralelo, depois de T015)
```

## Implementation Strategy

1. Setup e fundação (T001–T010).
2. **MVP = US1** (T011–T025): ambiente e as quatro superfícies mostrando o status. Validar com o quickstart (passos 1 a 3).
3. US2 e US3 (contratos e fronteiras), depois US4 (CI), US5 (idiomas completos) e US6 (convenções).
4. Cada fase termina com `pnpm validate` verde e um commit.

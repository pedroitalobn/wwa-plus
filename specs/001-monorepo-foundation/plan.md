# Implementation Plan: Fundação do monorepo do WWA+

**Branch**: `001-monorepo-foundation` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-monorepo-foundation/spec.md`

## Summary

Montar a base de engenharia do WWA+: um monorepo pnpm + Turborepo com os 8 apps e os 11 pacotes da FR-001 (mais `packages/i18n`),
contratos oRPC + Zod como fonte única, API Hono com lógica em Effect e portas para banco e mensageria implementadas só em
`packages/adapters/src/providers/`, web React + Vite + TanStack com os tokens WWA, desktop Electron que carrega a mesma SPA com ponte
tipada, CLI `wwa status`, i18n pt-BR/en/es sem dependências, verificadores de fronteira, i18n, dependências e contexto no harness, ambiente
local com um comando e CI em Linux, macOS e Windows. Ver [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0 (estrito, sintaxe apagável) sobre Node.js ≥ 22.18; React 19.3 no web e no desktop

**Primary Dependencies**: Hono 4.13 + `@hono/node-server` 2.1, oRPC 1.17 (`contract`, `server`, `client`), Zod 4.6, Effect 4.1, React 19.3,
Vite 8.4, TanStack Router 1.170 e Query 5.108, Tailwind 4.3, Electron 45 + electron-vite 6, `pg` 8.23, `nats` 2.29

**Storage**: Postgres 16 (só a checagem de saúde nesta spec); NATS 2 com JetStream (só a checagem de saúde)

**Testing**: Vitest 5 (unidade e contrato), Playwright 1.65 (ponta a ponta do web), verificadores do harness com testes de exemplos

**Target Platform**: macOS, Windows e Linux para desenvolvimento e desktop; Linux para a API

**Project Type**: monorepo com web, desktop, CLI e serviço web

**Performance Goals**: status da API em menos de 2,5 s mesmo com uma dependência fora (tempo limite de 2 s por checagem)

**Constraints**: zero configuração para subir (art. I); nenhum texto fora dos catálogos (art. X); nenhum fornecedor fora de adapters (art. IV)

**Scale/Scope**: 8 apps (4 com exemplo ponta a ponta, 4 esqueletos) e 12 pacotes; feedback do PR em menos de 10 minutos

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Artigo | Como o plano cumpre | Situação |
|---|---|---|
| I · Pronto antes de configurável | `pnpm dev` gera `.env` com padrões, detecta Docker, portas e falta de tela; erros com solução no idioma do sistema | ✅ |
| II · Um produto, todas as superfícies | Contrato único consumido por API, web, desktop e CLI | ✅ |
| III · Backend dono da verdade | Validação e checagens no servidor; telas só exibem | ✅ |
| IV · Agnóstico, atrás de adaptadores | Portas no core; `pg` e `nats` só em `providers/`; regra automática | ✅ |
| V · Multi-tenant | Fora do escopo (spec 002); nada aqui cria dado de negócio | ✅ (n/a) |
| VI · Humano no comando | Sem ações sensíveis nesta spec | ✅ (n/a) |
| VII · Execuções duráveis | Sem execuções nesta spec | ✅ (n/a) |
| VIII · Spec antes de código | Spec → este plano → tasks; testes em contrato, adaptadores e verificadores | ✅ |
| IX · Observável | Logs estruturados na API; OpenTelemetry entra com o runtime (specs 010+) | ✅ (parcial, justificado: sem execuções ainda) |
| X · Global | Catálogos pt-BR, en, es; datas e números por `Intl`; verificador de textos | ✅ |
| XI · Contexto | n/a | ✅ (n/a) |
| XII · Agnóstico de modelo | n/a | ✅ (n/a) |
| XIII · Aprendizado verificado | n/a | ✅ (n/a) |
| XIV · Simplicidade | i18n e fronteiras com código próprio pequeno em vez de bibliotecas grandes; CLI sem dependência de argumentos | ✅ |

Reavaliação pós-design: sem violações novas; uma exceção registrada em Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-monorepo-foundation/
├── plan.md              # Este arquivo
├── research.md          # Decisões R1–R11
├── data-model.md        # SystemStatus, manifests, regras, catálogos, ponte
├── quickstart.md        # Roteiro de validação ponta a ponta
├── contracts/           # system-status, desktop-bridge, cli, boundaries
├── progress.md          # Registro de progresso da spec (FR-029)
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/
├── api/          # Hono + oRPC: /rpc (system.status, system.echo), /health; Effect no core            [ponta a ponta]
├── web/          # React + Vite + TanStack; tela de status; seletor de idioma e modo                  [ponta a ponta]
├── desktop/      # Electron: src/main (host), src/preload (ponte), carrega a SPA do web                [ponta a ponta]
├── cli/          # wwa status (texto traduzido e --json)                                              [ponta a ponta]
├── admin/        # esqueleto
├── mobile/       # esqueleto
├── worker/       # esqueleto
└── connector/    # esqueleto
packages/
├── contracts/    # oRPC + Zod: system, desktop bridge, erros
├── core/         # portas (DatabaseHealth, MessagingHealth) e o programa Effect do status
├── adapters/     # src/providers/database/postgres, src/providers/messaging/nats, src/shared
├── i18n/         # catálogos pt-BR/en/es, t(), formatação Intl
├── ui/           # tokens WWA (Roxo e Papel), componentes base, useT
├── sdk/          # cliente oRPC tipado para apps e terceiros
├── config/       # tsconfig e presets compartilhados
└── runtime/ authz/ billing/ context/ db/   # esqueletos
tools/
├── harness/      # check-features, check-links, check-boundaries, check-i18n, check-deps, check-manifests, check-context
└── dev/          # pnpm dev, dev:stop, dev:reset (pré-requisitos, .env, compose, turbo)
examples/         # um exemplo canônico por padrão (contrato, provedor, programa Effect, teste, texto i18n)
compose.yaml      # Postgres 16 e NATS 2
.github/workflows/ci.yml
.claude/rules/    # regras por área (adapters, desktop, contracts, i18n, testes)
.claude/commands/ # /prime-backend, /prime-web, /prime-desktop, /validate
```

**Structure Decision**: monorepo com `apps/*`, `packages/*` e `tools/*` (já registrados no `pnpm-workspace.yaml`); nomes `@wwa/<nome>` para
pacotes e `@wwa/app-<nome>` para apps.

## Portões de validação (executáveis)

| Portão | Comando | Passa quando |
|---|---|---|
| Tudo | `pnpm validate` | Termina com código 0 |
| Lint e formatação | `pnpm lint` | Biome sem erros |
| Tipos | `pnpm typecheck` | `tsc` sem erros em todos os pacotes |
| Testes | `pnpm test` | Vitest verde (contrato, core, adapters, i18n, verificadores) |
| Fronteiras | `pnpm check:boundaries` | Zero violações; os exemplos que violam são recusados nos testes |
| i18n | `pnpm check:i18n` | Zero textos fora do catálogo e zero chaves faltando |
| Dependências | `pnpm check:deps` | Sem especificadores soltos |
| Manifests e contexto | `pnpm check:manifests`, `pnpm check:context` | Todo app e pacote com propósito e dono; arquivos de contexto no limite |
| Ponta a ponta | `pnpm e2e` | Playwright verde nos três idiomas |
| Caminho de ouro | `./init.sh` e `pnpm dev` (ou `--sem-servicos`) | API, web e CLI mostram o mesmo status |

## Documentação e armadilhas

- oRPC: o cliente usa `RPCLink` com a URL da API; contrato com `oc.output(...)` e implementação com `implement(contract)`.
- Effect 4: usar só `Effect.gen`, `Effect.tryPromise`, `Effect.timeout`, `Effect.all`, `Effect.runPromise`; não depender de APIs de camadas
  que mudaram entre versões maiores.
- TypeScript 7 com remoção de tipos do Node: imports com `.ts`, sem `enum`; `erasableSyntaxOnly` ligado.
- Electron: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; nada de `ipcRenderer` exposto direto.
- Vite servindo pacotes do workspace em `.ts`: os pacotes exportam o código-fonte; não precisa de build dos pacotes no desenvolvimento.
- Docker ausente nesta sessão de nuvem: o caminho de ouro com containers fica verificável no CI e na máquina de desenvolvimento; aqui usa-se
  `--sem-servicos` e o Postgres 16 local para a checagem do adaptador.

## Nota de confiança

**7/10** de implementar em uma passada. Riscos: Electron (download do binário e ausência de tela neste ambiente), mudanças de API do
Effect 4 e do TypeScript 7, e o CI em Windows. Mitigação: começar por um esqueleto mínimo que roda (tarefas de setup), depois
contratos e API, e deixar o desktop e o CI multiplataforma para o fim, cada um com verificação própria.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Pacote `packages/i18n` além da lista da FR-001 | Catálogos e `t()` precisam ser usados pela API, pela CLI, pelo web e pelo desktop sem depender de React | Colocar em `packages/ui` obrigaria a CLI e a API a dependerem de React; em `packages/core` misturaria texto de interface com lógica de domínio |

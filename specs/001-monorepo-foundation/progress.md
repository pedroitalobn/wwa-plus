# Progresso da spec 001 · Fundação do monorepo

## Feito (T001–T048)
- Monorepo pnpm + Turborepo com 8 apps (api, web, desktop, cli com exemplo ponta a ponta; admin, mobile, worker, connector esqueletos)
  e 12 pacotes, cada um com propósito e dono (`check:manifests`).
- Contratos oRPC + Zod (`system.status`, `system.echo`, ponte do desktop), API Hono com core em Effect, provedores Postgres e NATS só em
  `packages/adapters/src/providers/`, SDK tipado, web React + TanStack, desktop Electron com ponte tipada, CLI `wwa status`.
- i18n pt-BR/en/es sem dependências; tokens WWA (Roxo e Papel).
- Verificadores: `check:boundaries`, `check:i18n`, `check:deps`, `check:context`, `check:manifests`, `check:features`, `check:links`, todos no
  `pnpm validate`, cada achado com arquivo, regra e correção.
- Ambiente local: `compose.yaml`, `pnpm dev` (com `--sem-servicos`), `dev:stop`, `dev:reset`; CI em `.github/workflows/ci.yml`.
- Contexto: AGENTS.md por área, `.claude/rules/` com `paths:`, `examples/README.md`, comandos `/prime-*` e `/validate`.

## Quickstart (T047), 2026-11-30, Linux sem Docker
| Passo | Resultado |
|---|---|
| 1. `./init.sh` num clone limpo | ✅ instala pelo lockfile e `validate` verde |
| 2. `pnpm dev --sem-servicos` no clone limpo | ✅ API em 4310, web em 5310, desktop pulado sem tela (aviso traduzido) |
| 2. `pnpm dev` com Docker | ⏳ não verificado aqui (sem Docker); fica para o CI e uma máquina de desenvolvimento |
| 3. Web e desktop (Xvfb) mostram o status da API | ✅ com Postgres 16 real: banco ok, mensageria indisponível, geral degradado; ponte responde, `require` ausente |
| 3. `wwa status`, `--json`, `--lang es` | ✅ mesmo status; código 1 degradado (2 sem API conferido na sessão anterior) |
| 4. Idiomas | ✅ `pnpm e2e` troca pt-BR, en e es e os dois modos |
| 5. Contrato incompatível | ✅ renomear `version` quebra o typecheck nos contratos, no core e na API |
| 5. Entrada inválida em `system.echo` | ✅ 400 `BAD_REQUEST` padronizado |
| 5. Cinco regras de fronteira | ✅ cada uma aponta arquivo, linha, regra e correção |
| 5. Texto fora do catálogo e chave faltando | ✅ `check:i18n` aponta arquivo e linha; `typecheck` aponta a chave |
| 6. `pnpm e2e` | ✅ 2 testes (com `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, porque o navegador pré-instalado aqui é de outra versão) |
| 7. `dev:stop`, `dev:reset` | ✅ sem Docker: mensagens traduzidas; parar a API e o web é Ctrl+C no terminal do `pnpm dev` |
| macOS e Windows | ⏳ só no CI |

## Decisões tomadas durante a implementação
- `interface-importa-host` vale para `apps/web/src/**`, `apps/desktop/src/renderer/**` e `packages/ui/src/**`; arquivos de ferramenta
  (`vite.config.ts`, `e2e/`) rodam no Node e ficam de fora (atualizado em `contracts/boundaries.md`).
- `examples/` aponta para arquivos reais do repositório (compilados e testados) em vez de cópias que envelhecem.
- `check:deps` também recusa faixas abertas (`>=1.0.0` sem limite superior), além de `*`, `latest` e URLs.
- CI roda os passos do `validate` separadamente para usar `turbo --affected` nos PRs.

## Falta
- Ver o CI verde nos três sistemas e recusando uma violação (E1-002, E1-003 passo 2).

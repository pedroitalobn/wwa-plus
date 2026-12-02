# AGENTS.md

Instruções para agentes de código neste repositório. O README é para pessoas; este arquivo é para quem programa aqui.

## Comandos
- Instalar: `pnpm install --frozen-lockfile` (Node ≥ 22.18, pnpm 10 via `corepack enable`)
- Tudo de uma vez (o que o CI e o hook de parada rodam): `pnpm validate`
- Lint e formatação: `pnpm lint` (corrigir: `pnpm lint:fix`), com Biome
- Tipos: `pnpm typecheck` (Turborepo roda `tsc` em cada pacote)
- Testes: `pnpm test` (Vitest em cada pacote); um arquivo: `pnpm --filter <pacote> exec vitest run <arquivo>`
- Verificadores do harness (todos dentro do `validate`, cada achado com "como corrigir"):
  `check:manifests` (propósito e dono) · `check:boundaries` (fronteiras) · `check:i18n` (textos e catálogos) ·
  `check:deps` (versões fixáveis) · `check:context` (tamanho destes arquivos) · `check:features` · `check:links` ·
  `check:routes` (rotas e nomes públicos em inglês)
- Subir o ambiente: `pnpm dev` (Postgres e NATS por Docker; sem Docker: `pnpm dev --sem-servicos`) · parar: `pnpm dev:stop` · zerar: `pnpm dev:reset`
- Banco: `pnpm db:migrate` · `pnpm db:seed` (o `pnpm dev` roda os dois) · testes com Postgres real: `WWA_TEST_DATABASE_URL=... pnpm --filter @wwa/adapters test`
- CLI: `pnpm wwa status [--json] [--lang en]` · `pnpm wwa context --as <id>` · ponta a ponta: `pnpm e2e` (Playwright)
- Início determinístico de uma sessão: `./init.sh` · contexto por área: `/prime-backend`, `/prime-web`, `/prime-desktop`, `/validate`

## Como trabalhamos
- Spec-Driven Development com Spec Kit: `specs/<nnn>/spec.md` → `/speckit-plan` (`plan.md`, `research.md`, `data-model.md`,
  `contracts/`, `quickstart.md`) → `/speckit-tasks` (`tasks.md`) → código, marcando `[x]` em cada tarefa feita. Nada de código de
  produto sem spec. Cada spec tem o próprio `progress.md`.
- Sessões longas seguem o roteiro do `progress.md`: ler `progress.md`, `features.json` e `git log --oneline -20`, rodar `./init.sh`,
  pegar **uma** feature com `"passes": false`, implementar, verificar como uma pessoa verificaria, commitar citando o id, anotar no `progress.md`.
- `features.json`: só se marca `"passes": true` com verificação real; **nunca** apagar uma feature (o `check:features` recusa).
- Plano completo do produto: `docs/00-plano-resumido.md` e os docs 01–40; decisões em `docs/04-arquitetura.md` (ADRs).

## Layout
- `apps/`: `api` (Hono + oRPC), `web` (React + Vite + TanStack), `desktop` (Electron com a mesma SPA), `cli` (`wwa`);
  esqueletos `admin`, `mobile`, `worker`, `connector`
- `packages/`: `contracts` (oRPC + Zod, fonte única), `core` (portas e programas Effect), `adapters` (fornecedores em
  `src/providers/<família>/<id>/`), `i18n`, `ui` (tokens WWA, Roxo e Papel), `sdk` (cliente tipado), `config`; esqueletos `runtime`,
  `authz`, `billing`, `context`, `db`
- Instruções por área: `packages/contracts/AGENTS.md`, `packages/adapters/AGENTS.md`, `packages/db/AGENTS.md`, `apps/desktop/AGENTS.md`; regras com `paths:` em
  `.claude/rules/`; exemplos canônicos em `examples/README.md`
- `tools/harness`: verificadores do processo · `tools/dev`: `pnpm dev`, `dev:stop`, `dev:reset` · `compose.yaml`: Postgres 16 e NATS 2
- `docs/`: desenho do produto (pt-BR) · `specs/`: specs do Spec Kit · `.specify/`: constituição e modelos

## Convenções
- Multi-tenant (spec 002): toda tabela de negócio segue o molde de `notes` com RLS `FORCE`; a API usa o papel `wwa_app`; acesso de
  tenant só por `TenancyStore.inTenant`.
- Fronteiras: fornecedor só em `packages/adapters/src/providers/`; contratos sem plataforma; interface sem `electron`/`node:*`; pacote não
  importa app. Superfícies consomem a API só pelo `@wwa/sdk`.
- TypeScript estrito em tudo (Node roda `.ts` direto: imports com `.ts`, sem `enum`); textos visíveis em pt-BR, en e es pelos catálogos de i18n (nunca texto solto na interface).
- Produto multi-país (ADR 101): rotas, parâmetros de URL, nomes da API, eventos, comandos da CLI e arquivos de tela em inglês; o
  `check:routes` confere.
- Código de terceiros só com licença MIT, Apache-2.0 ou BSD, com atribuição; OpenBot e produtos fechados só como ideia (sala limpa, doc 05).
- A Uniq é integrada por API, webhooks e MCP; nunca copiar nem fundir código dela.

## Nunca
- Commitar `.env`, credenciais ou dumps; colar segredos em prompts ou logs.
- Apagar ou enfraquecer testes para ficar verde.
- `git push --force`, `git reset --hard` em trabalho compartilhado, deploy ou migração de produção a partir de uma sessão de agente.
- Mesclar automaticamente branches de agentes.

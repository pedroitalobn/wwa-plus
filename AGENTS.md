# AGENTS.md

Instruções para agentes de código neste repositório. O README é para pessoas; este arquivo é para quem programa aqui.

## Comandos
- Instalar: `pnpm install --frozen-lockfile` (Node ≥ 22.18, pnpm 10 via `corepack enable`)
- Tudo de uma vez (o que o CI e o hook de parada rodam): `pnpm validate`
- Lint e formatação: `pnpm lint` (corrigir: `pnpm lint:fix`), com Biome
- Tipos: `pnpm typecheck` (Turborepo roda `tsc` em cada pacote)
- Testes: `pnpm test` (Vitest em cada pacote); um arquivo: `pnpm --filter <pacote> exec vitest run <arquivo>`
- Lista de features: `pnpm check:features` · links dos docs: `pnpm check:links`
- Início determinístico de uma sessão: `./init.sh`

## Como trabalhamos
- Spec-Driven Development com Spec Kit: `specs/<nnn>/spec.md` → `plan.md` → `tasks.md` → código. Nada de código de produto sem spec.
- Sessões longas seguem o roteiro do `progress.md`: ler `progress.md`, `features.json` e `git log --oneline -20`, rodar `./init.sh`,
  pegar **uma** feature com `"passes": false`, implementar, verificar como uma pessoa verificaria, commitar citando o id, anotar no `progress.md`.
- `features.json`: só se marca `"passes": true` com verificação real; **nunca** apagar uma feature (o `check:features` recusa).
- Plano completo do produto: `docs/00-plano-resumido.md` e os docs 01–40; decisões em `docs/04-arquitetura.md` (ADRs).

## Layout
- `apps/*`, `packages/*`: código do produto (ainda vazio; nasce na spec 001)
- `tools/harness`: verificações do próprio processo (lista de features, links)
- `docs/`: desenho do produto (pt-BR) · `specs/`: specs do Spec Kit · `.specify/`: constituição e modelos

## Convenções
- TypeScript estrito em tudo; textos visíveis em pt-BR, en e es pelos catálogos de i18n (nunca texto solto na interface).
- Código de terceiros só com licença MIT, Apache-2.0 ou BSD, com atribuição; OpenBot e produtos fechados só como ideia (sala limpa, doc 05).
- A Uniq é integrada por API, webhooks e MCP; nunca copiar nem fundir código dela.

## Nunca
- Commitar `.env`, credenciais ou dumps; colar segredos em prompts ou logs.
- Apagar ou enfraquecer testes para ficar verde.
- `git push --force`, `git reset --hard` em trabalho compartilhado, deploy ou migração de produção a partir de uma sessão de agente.
- Mesclar automaticamente branches de agentes.

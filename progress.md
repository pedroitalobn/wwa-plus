# progress.md

Diário do trabalho longo de construção do WWA+. Cada sessão acrescenta uma entrada no fim; nada é apagado.

## Objetivo (suposição registrada)

O pedido de inicialização chegou com o objetivo em branco (`{GOAL}`). Assumido, pelo contexto da conversa: **construir o WWA+ conforme o
plano em `docs/00-plano-resumido.md` (docs 01–40 e ADRs 001–097 aprovadas), começando pelo MVP núcleo, etapas E1 a E6**. Se o objetivo for
outro, corrigir esta seção e o `features.json` antes da próxima sessão de código.

## Roteiro de cada sessão de código

1. `pwd` e conferir o repositório; ler este arquivo, `AGENTS.md` e `features.json`; `git log --oneline -20` e `git status`.
2. Rodar `./init.sh`. Se algo estiver quebrado, consertar isso antes de qualquer feature.
3. Pegar a feature de maior prioridade com `"passes": false` (ordem do arquivo, que segue as etapas E1→E6) e seguir o fluxo do Spec Kit da
   spec correspondente (spec → plan → tasks → código).
4. Implementar só essa feature; verificar com os passos do item, como uma pessoa faria; só então marcar `"passes": true`.
5. Commitar citando o id da feature; acrescentar uma entrada aqui (o que fez, o que verificou, o que vem depois, o que surpreendeu).

## 2026-11-30 · Sessão de inicialização

**O que existe**
- Desenho completo do produto em `docs/` (40 documentos, resumo no doc 00), 98 ADRs em `docs/04-arquitetura.md` (001–097 aprovadas, 098
  proposta), backlog de 155 specs em `specs/README.md`, constituição do Spec Kit em `.specify/memory/constitution.md` e a spec 001 escrita
  (`specs/001-monorepo-foundation/spec.md`), ainda sem plano técnico.
- Esqueleto de ferramentas, sem nenhuma funcionalidade de produto: workspace pnpm (`apps/*`, `packages/*`, `tools/*`), Turborepo, TypeScript
  7, Biome 2, Vitest 5, todos já decididos no plano (ADRs 001 e 002, doc 04).
- `tools/harness`: `check-features` (formato, ids únicos e **proibição de apagar features** em relação ao último commit) e `check-links`
  (links relativos dos docs), com testes.
- `AGENTS.md` (e `CLAUDE.md` apontando para ele), `init.sh`, este arquivo, `features.json` com 47 features ponta a ponta do MVP núcleo, todas
  `"passes": false`.
- `.claude/settings.json`: regras que negam ler ou editar `.env`, force-push, `reset --hard` e deploy ou migração de produção; pedem
  confirmação para mexer no CI e nas próprias regras; hook de parada que exige `pnpm validate` verde; lembrete depois de compactação.

**Comandos verificados nesta sessão** (Linux, Node 22.23.5, pnpm 10.28.0)
- `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:features`, `pnpm check:links`, `pnpm validate` e `./init.sh`: rodaram
  e passaram aqui.
- **Não verificado**: macOS e Windows; o hook de parada e o lembrete pós-compactação em uso real (dependem do Claude Code ler o
  `.claude/settings.json` numa sessão nova); CI no GitHub (ainda não existe workflow).

**O que ainda é desconhecido**
- O plano técnico da spec 001 (estrutura exata de apps e pacotes, Effect, oRPC, Hono, banco local para desenvolvimento, Playwright) ainda vai
  ser feito com `/speckit-plan`; o esqueleto atual pode mudar nesse plano.
- Pendência do dono do produto (doc 99): merchant of record dos parceiros (a ADR 098 foi aprovada em 30/11/2026).
- A ordem fina dentro de cada etapa e as dependências entre features: seguir o `specs/README.md`.
- O CI no GitHub, segredos de ambiente e serviços externos (Postgres, NATS, provedores) não estão configurados.

**Próximo passo**
- Feature `E1-001`: rodar `/speckit-plan` na spec 001, depois `/speckit-tasks` e implementar o monorepo com os apps de exemplo.

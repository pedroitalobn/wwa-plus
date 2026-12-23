# Implementation Plan: Workflow descrito em uma frase (E6-001)

**Spec**: [spec.md](spec.md) · **Data**: 2026-12-22

## Resumo
A definição é um dado versionado (`WorkflowDefinition`). Uma função pura diz o próximo passo a partir da definição, dos dados de entrada e do que
já terminou; o motor e a simulação usam a mesma. Cada passo vira uma linha em `agent_runs`, então nada do harness muda.

## Decisões
- **R1 · Definição declarativa, código como a mesma coisa escrita.** O doc 20 pede workflow em TypeScript. Rodar código escrito por modelo exige
  um sandbox que ainda não existe; por isso, nesta fase, o código é uma chamada `defineWorkflow({...})` gerada da definição, sem perda. Quando
  o sandbox chegar, o formato já é o arquivo. Alternativa descartada: executar o texto no trabalhador.
- **R2 · O estado sai do que já rodou.** O trabalhador lê os passos terminados e calcula o seguinte. Criar o passo confere, com a linha trancada,
  que o número de passos é o que ele leu; dois trabalhadores ou uma queda não repetem passo.
- **R3 · O "se" é uma pergunta de sim ou não para um agente.** Cobre a frase da pessoa sem pedir campo nem operador. Resposta ambígua para.
- **R4 · Endereço secreto em `/api/hooks/<segredo>`.** Loja e formulário só sabem chamar um endereço. Guardamos só o SHA-256; `Idempotency-Key` ou
  `webhook-id` evita começar duas vezes; mais de 100 vezes abertas responde 429; corpo até 20 mil caracteres.
- **R5 · Simulação passo a passo.** A tela pede um cartão por vez e manda o que já saiu; o servidor não guarda nada além de "esta versão foi
  simulada até o fim". O modelo recebe as ferramentas do agente, mas quem responde a elas é a simulação.
- **R6 · Começa em nome de quem ativou**, com os direitos dessa pessoa; se ela saiu da organização, não começa.

## Constitution Check
I (nasce pronto de uma frase), V (tenant, RLS e auditoria), VI (aprovação continua no harness), VII (durável, sem repetir), X (três línguas): ok.
Exceção registrada: R1.

## Estrutura
- `packages/db/migrations/0040_workflows.sql`
- `packages/core/src/workflows/`: `types`, `plan` (próximo passo), `guide` (regras da frase), `code`, `simulate`, `programs`
- `packages/contracts/src/workflows.ts` · `apps/api/src/app.ts` · `apps/worker/src/main.ts`
- `apps/web/src/routes/workflows.tsx` e `workflow.tsx`

## Portões
`pnpm validate`; `tenancy.db.test.ts`; `apps/web/e2e/workflows.e2e.ts`.

**Confiança**: 8/10. Risco: a frase livre pelas regras erra a divisão; a pessoa corrige no cartão, e com modelo conectado ele escreve.

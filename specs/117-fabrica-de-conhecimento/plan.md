# Implementation Plan: Fábrica de conhecimento (E3-006)

**Spec**: `specs/117-fabrica-de-conhecimento/spec.md` · **Confiança**: 8/10 (falta provar a curadoria com um modelo de verdade)

## Decisões
- **R1. Uma execução por sinal**, como a leitura por parte: falha sozinha, tem custo próprio e pode ser refeita.
- **R2. A régua é uma função pura** (`judge`, em `packages/core/src/brain/curation.ts`): recebe o sinal, a página, os trechos e o que o modelo pediu, e devolve
  aplicado, proposto, mantido ou o que falta. O banco confere de novo só o que pode ter mudado entre ler e gravar.
- **R3. A proposta mora no sinal**, não em `map_facts`: aceitar uma correção troca um fato por outro, e a proposta comum do mapa só sabe
  acrescentar.
- **R4. A mesma função aplica** para o Curador e para a pessoa (`wwa_signal_apply`, com o papel de quem chama).
- **R5. Skill muda por passagem** (o trecho exato e o novo), nunca pelo texto inteiro: a pessoa vê o que muda, e voltar atrás é trocar de volta.
- **R6. A passada noturna é uma rotina da agenda** com outro propósito: mesma trava contra disparo duplo, mesma tela para ver e pausar.
- **Alternativas recusadas**: deixar o agente editar a página (doc 24: agentes sinalizam); um modelo juiz para a régua (o texto prova ou não).

## Armadilhas
- Fonte antiga relida traz o fato errado de volta: por isso o fato corrigido vira `rejected`, não `withdrawn`.
- Página muda entre ler e fechar: a gravação confere o estado do fato e pede para ler de novo.
- Duas pessoas decidem ao mesmo tempo: a troca de situação do sinal é condicional; a segunda recebe "não existe mais".

## Constitution Check
RLS e auditoria na mesma transação; menor privilégio para texto de terceiros; a pessoa decide o que não tem prova; tudo volta com um clique.

## Portões
`pnpm validate` · régua · o mesmo roteiro na memória e no Postgres real · e2e com o trabalhador.

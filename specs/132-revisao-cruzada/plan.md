# Plano: Revisão cruzada (E3-007)

## Decisões
- **R1 · Dentro da execução, não como agente à parte.** O kernel ganha o passo `review` antes de `request_approval` e antes de `finish`; o
  resultado é um evento do diário. Alternativa descartada: delegar a dois agentes revisores, que abriria conversa, fila e permissão para algo
  que é só uma pergunta com resposta fechada.
- **R2 · Um evento por rodada, com os dois pareceres.** Os revisores rodam ao mesmo tempo; uma queda no meio repete a rodada inteira.
- **R3 · O código conta o consenso.** `approved` só com dois pareceres de aprovação; o modelo não vê a regra.
- **R4 · Quem criou o modelo** vem do id do catálogo (`criador/modelo`), igual no fornecedor direto e no gateway.
- **R5 · Escolha dos revisores**: uma classe acima do executor quando existe, melhor modelo de cada criador, dois criadores diferentes.
- **R6 · Demonstração**: dois revisores de exemplo com regras simples e diferentes (um confere promessas, o outro confere valores), para a
  discordância ser vista sem chave.

## Portões
`pnpm validate`, mesmo roteiro na memória e no Postgres, `apps/web/e2e/review.e2e.ts` com o trabalhador real.

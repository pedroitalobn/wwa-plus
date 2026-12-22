# Plano: Time base com o Chefe (E5-001)

## Decisões
- **R1 · Dividir é um passo que espera.** `split_work` cria todas as partes numa transação e devolve a execução à fila marcada como
  `waiting_team`. O trabalhador fica livre. A última parte a terminar tira a marca, e a execução retoma pelo diário. Alternativa descartada:
  segurar o trabalhador consultando as partes, que trava com uma aprovação pendente.
- **R2 · Sem estado novo.** A execução continua `queued`, então cancelar, parar o agente e a fila da conversa valem sem mudança.
- **R3 · A parte é uma execução filha** ligada à chamada e à posição, com chave única: retomar não duplica.
- **R4 · Função é um texto do membro.** As permissões continuam vindo da pessoa que pediu e da autonomia do agente.
- **R5 · Conteúdo das áreas é código, não banco**, na língua de quem ativa. A Galeria (137) continua sendo o caminho para agentes prontos de fora.
- **R6 · Transversais são três áreas novas**, com a forma e a cor decididas no doc 26.

## Portões
`pnpm validate`, mesmo roteiro na memória e no Postgres, `apps/web/e2e/base-team.e2e.ts` com o trabalhador real.

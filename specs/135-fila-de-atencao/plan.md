# Plano: Fila de atenção (E4-004)

## Decisões
- **R1 · Projeção, não tabela de itens.** Cada item nasce de um dado que já existe. Alternativa descartada: gravar notificações e apagar ao
  resolver, que deixaria item morto quando a origem muda por outro caminho.
- **R2 · Só o "já vi" é gravado**, por pessoa e execução. Decisões não têm "já vi": somem quando alguém decide.
- **R3 · Leitura a cada 2 segundos** com a aba visível, como as outras telas. Alternativa descartada nesta fase: canal de eventos próprio, que
  pede infraestrutura nova sem mudar o que a pessoa vê.
- **R4 · Celular pelo navegador**: a mesma tela responsiva, instalável. O app nativo com push continua em docs/99 #16.
- **R5 · Um componente de aprovação** para a conversa e a fila (`apps/web/src/approval.tsx`).

## Portões
`pnpm validate`, mesmo roteiro na memória e no Postgres, `apps/web/e2e/attention.e2e.ts` com o trabalhador real.

# Progresso · Spec 117 (Fábrica de conhecimento, E3-006)

## 2026-12-21 · Sessão de código 20

**Feito**
- T001–T008. Migração 0036. Todo agente ganha `flag_knowledge`; pessoas sinalizam na tela, em cima do fato; outros sistemas, pelo MCP
  (`brain_signals`, `brain_flag`). O mesmo problema soma no sinal que já espera.
- O Curador resolve um sinal por execução e só enxerga `signal_read` e `signal_close`. Quem decide se entra sozinho é `judge`
  (`packages/core/src/brain/curation.ts`), não o modelo: precisa da frase exata de uma fonte, mais nova que a atual.
- Vira proposta: sem fonte, política, skill, fato de pessoa, retirada, fonte mais antiga e texto já recusado.
- Passada noturna às 3h, desligada de fábrica, como uma rotina da agenda.

**Verificado**
- O mesmo roteiro na memória e no Postgres real dá respostas iguais (`knowledge.db.test.ts`). Também no banco: isolamento, aluguel perdido,
  mudança que não vale mais sem gravar pela metade, disparo noturno uma vez só com dois processos.
- e2e `apps/web/e2e/knowledge.e2e.ts` com API, banco e trabalhador reais: SC-001, SC-002 e a passada noturna. SC-003 em `curation.test.ts`.
- Telas conferidas nos dois temas e em 390 px.

**Achado pelos testes e corrigido**
- No Postgres, sinalizar contava uma vez por linha já existente.
- O fato apontado na tela virava um segundo fato em vez de ser trocado, porque o texto não tinha rótulo antes dos dois pontos.

**Limites desta fase**
- E3-006 segue `false`: sem chave de modelo (docs/99 #18), quem resolve é o modelo de demonstração, que só acha a linha igual à sugestão.
- Fora: guias de acesso a dados, rastros sem sinal, verificação de skill pelo Learning Engine, aviso ao dono da área fora da tela.

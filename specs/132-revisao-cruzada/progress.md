# Progresso · Spec 132 (Revisão cruzada entre fornecedores, E3-007)

## 2026-12-22 · Sessão de código 21

**Feito**
- T001–T007. Migração 0037. A revisão é um passo da execução (`packages/core/src/harness/review.ts`), não um agente à parte.
- Ação sem desfazer sempre passa por dois modelos de criadores diferentes entre si e do executor, antes de o pedido chegar à pessoa. Não há como
  desligar, e a revisão nunca aprova no lugar dela.
- Entregas: liga-se no agente (`agents.setReview`, MCP `agents_set_review`) ou no workspace (`settings.setAgentDefaults`); vale o mais exigente.
- O custo entra no gasto da execução; no painel de uso aparece separado, com o que cada revisor pegou e o que só ele viu.

**Verificado**
- `review.test.ts`: escolha, consenso, parecer fora do formato, contexto separado, texto que manda aprovar, teto de gasto e fornecedor único.
- Roteiro no Postgres real (`tenancy.db.test.ts`, "Revisão cruzada"): gasto somado, uso separado, padrão do workspace e isolamento por ambiente.
- e2e `apps/web/e2e/review.e2e.ts` com API, banco e trabalhador reais: SC-001, SC-002 e a exigência do workspace. SC-003 em `review.test.ts`.

**Limites desta fase**
- E3-007 segue `false`: sem chave de fornecedor (docs/99 #18), quem revisa são dois modelos de demonstração com regras simples.
- São precisos três criadores conectados: o do executor e mais dois. Com menos, o pedido chega dizendo que não houve revisão, e a entrega que
  exigia revisão fecha como PRECISA CONFERIR.
- Fora: Conselheiro, política por assunto (E6-004) e devolver os apontamentos ao agente.

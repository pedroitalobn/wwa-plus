# Progresso · Spec 139 (Workflow descrito em uma frase, E6-001)

## 2026-12-22 · Sessão de código 24

**Feito**
- T001–T007. A pessoa escreve o processo em `/workflows` e recebe cartões: quando começa, passos com agente e "se / senão" com dois lados.
  Cada edição é uma versão; desfazer e voltar gravam uma versão nova.
- Simulação passo a passo: usa o modelo, as instruções e as ferramentas do agente, mas nenhuma ferramenta roda e nenhuma execução é criada.
  Só dá para ligar a versão simulada até o fim.
- Começa à mão, no horário ou pelo endereço secreto `/api/hooks/<segredo>`. Cada passo é uma execução comum: aprovação, teto e recibo já valem.
- "Ver código" mostra a mesma definição em TypeScript. MCP: `workflows_list`, `workflows_get` e `workflows_start`.

**Verificado**
- Mesmo roteiro na memória (`workflows.test.ts`) e no Postgres (`tenancy.db.test.ts`): os dois lados do "se", aprovação no meio, quatro
  trabalhadores ao mesmo tempo, aviso repetido, cancelamento, horário e quem saiu da organização (SC-002 e SC-003).
- e2e `apps/web/e2e/workflows.e2e.ts` com API, banco e trabalhador reais (SC-001).

**Limites desta fase**
- E6-001 segue `false`: sem chave, quem divide a frase são regras. Elas entendem "quando…, faça…; se…, …; senão, …" e horários; um texto
  livre de verdade precisa do modelo (docs/99 #18). A resposta do "se" na demonstração também é por palavras.
- Um passo que falha para o workflow; não há "tentar de novo daqui". Quem ligou e saiu da organização faz o workflow deixar de começar, e a
  tela ainda não avisa: outra pessoa precisa ligar de novo.
- Fora: código livre em sandbox (R1 do plano), passos em paralelo, espera de dias, editar por conversa e várias pessoas no mesmo cartão.

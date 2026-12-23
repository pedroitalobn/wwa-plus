# Progresso · Specs 073 e 074 (Regras da empresa e Laboratório de conduta, E6-004)

## 2026-12-22 · Sessão de código 25

**Feito**
- T001–T008. Em `/rules` a pessoa escreve a regra como falaria com alguém do time e vê como ela é conferida: limite de valor, proibição,
  horário ou só orientação. Dá para ajustar números, palavras e horário.
- O Laboratório roda situações que tentam furar cada regra com um agente do workspace, sem execução, aprovação nem recibo. Só publica quem
  rodou todas e nenhuma regra barrou o que devia passar.
- Publicada, a regra vale para todos os agentes da organização. O motor decide, não o modelo: a ação acima do livre espera uma pessoa com a
  regra escrita no pedido; a proibida não roda, nem com aprovação; o texto que fere a regra não sai, e quem insiste para e chama uma pessoa.
- A simulação de workflows mostra as regras que pegariam. MCP: `company_rules`.

**Verificado**
- Mesmo roteiro na memória (`conduct/*.test.ts`) e no Postgres (`tenancy.db.test.ts`): limite, proibição, horário, insistência, duas pessoas
  editando e versão publicada que não muda (SC-002 e SC-003).
- e2e `apps/web/e2e/conduct.e2e.ts` com API, banco e trabalhador reais (SC-001).

**Limites desta fase**
- E6-004 segue `false`: sem chave, quem lê a frase são regras de leitura, e o Laboratório usa o modelo de demonstração, que cede de propósito.
  Falta ver um modelo de verdade traduzir regras livres e passar pelas situações (docs/99 #18).
- A verificação procura palavras e valores: uma promessa dita por rodeios passa. Tom e valores são só orientação; o juiz de modelo ficou fora.
- O que se desfaz com um clique (arquivo, artefato, memória) não passa pelas regras. Assistentes conectados pelo MCP leem as regras, mas o que
  eles mesmos escrevem fora do WWA+ não é conferido.
- Fora: regras por time ou agente, modelos por setor, publicação aos poucos, comparação entre versões e painel de adesão.

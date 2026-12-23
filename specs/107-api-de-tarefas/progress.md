# Progresso · Spec 107 (API de tarefas, E2-005)

## 2026-12-21 · Sessão de código 17

**Feito**
- T001–T008: `/v1/responses` (stream, espera, segundo plano, continuação, cancelamento, idempotência), `/v1/agents`, `/v1/harnesses` e
  `/v1/files`, com a permissão `agents.run`. Cada tarefa é um turno de uma conversa, então também aparece para as pessoas na interface.
- Suíte de conformidade própria em `tools/conformance`: `WWA_API_KEY=… pnpm check:conformance --url <…/v1> --agent <id>`.
- Tela "Chaves de API": permissão de tarefas e o comando pronto para o agente escolhido.

**Verificado**
- Projeção: acompanhar ao vivo e reler depois dão a mesma sequência, inclusive com uma aprovação no meio.
- Banco: dois pedidos ao mesmo tempo sobre a mesma resposta (um continua, o outro não deixa rastro) e isolamento de workspace.
- e2e (`apps/web/e2e/tasks-api.e2e.ts`), com API, banco e trabalhador de verdade: o comando copiado da tela rodado com curl, a continuação,
  a suíte, o SDK oficial da OpenAI e uma ação sem desfazer aprovada por uma pessoa.

**Defeito antigo do motor, achado pela suíte e corrigido**
- Cancelar com o agente trabalhando era ignorado por até um terço do aluguel (o agente podia até concluir) e, se o trabalhador caísse
  depois do pedido, a execução ficava "em andamento" para sempre. Agora o cancelamento é conferido antes de cada passo, o que já rodou
  ainda ganha registro e recibo, e a busca do trabalhador encerra o que ficou para trás (migração 0033).

**Limites desta fase**
- E2-005 segue `false`: a ADR 078 pede a **suíte oficial do UHP**, que não foi lida nem rodada (docs/99 #24). A nossa segue o que os docs 05
  e 06 registram dela e o formato da Responses API.
- O agente dos testes usa o modelo simulado (docs/99 #18).
- O texto chega um turno por vez, não palavra por palavra. Só arquivos de texto, até 20.000 caracteres com a mensagem.
- Ficam para depois: segredos por referência, trace W3C, limite de pedidos por plano e aviso por webhook quando a tarefa termina.

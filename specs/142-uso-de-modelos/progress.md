# Progresso · Spec 142 (uso de modelos, E2-008)

## 2026-12-21 · Sessão de código 16

**Feito**
- T001–T006: consumo por fornecedor (com a parte de cada agente) e por modelo na aba Consumo do Painel, somado do diário das execuções,
  sem tabela nova. Cada tarefa conta no modelo que usou, mesmo se o agente trocou de modelo depois; quando o fornecedor responde com
  outro modelo, a tela mostra qual foi.
- No celular, o custo vem logo depois do nome, e o custo total deixou de passar do cartão.

**Verificado**
- Núcleo: soma por fornecedor, execução com dois modelos, modelo que respondeu e turno sem registro.
- Banco: dois fornecedores, troca de modelo entre tarefas, custo pelo preço do modelo, isolamento de workspace e de ambiente.
- API: a soma por fornecedor é igual ao total do período.
- Navegador (`apps/web/e2e/models.e2e.ts`): duas chaves conectadas, um agente em cada fornecedor, uma tarefa cada, tokens e custo por
  fornecedor, modelo e agente. Capturas no Roxo (computador) e no Papel (celular) conferidas.

**Limites desta fase**
- E2-008 segue `false`: os números vieram de um fornecedor de teste; falta uma tarefa com chave de verdade (docs/99 #18).
- Conta só as execuções: a proposta e o teste feitos ao criar um agente também gastam tokens e ainda não entram no painel.
- O custo usa o preço do modelo pedido, mesmo quando outro responde.
- Por pessoa, time e host, alertas, tetos e exportação ficam para a spec 159 (E6-009) e fases seguintes.

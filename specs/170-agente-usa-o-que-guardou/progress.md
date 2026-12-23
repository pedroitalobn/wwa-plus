# Progresso · Spec 170 (o agente usa o que guardou, E6-010)

## 2026-12-23

**Feito**
- T001 a T008. As anotações do agente entram nas instruções de cada tarefa; `remember` troca uma anotação antiga e não repete a que já existe;
  "Sempre lembrar" na tela de memória; `table_read` (filtra, conta e soma), `table_update` e `file_read`; passo "Lembrou de…" e os demais
  passos da casa em palavras, nas três línguas.

**Verificado**
- O mesmo roteiro na memória e no Postgres responde igual: lembrar, não repetir, trocar, respeitar a anotação de uma pessoa, limite do "sempre
  lembrar", tabela só com o acesso do agente e o de quem pediu, versão e auditoria da correção, arquivo mais novo, aluguel perdido.
- Navegador: dito numa conversa e sabido na outra; esquecido, não volta; pergunta e correção de linha pela conversa; arquivo lido em outra
  conversa. Telas conferidas a 1360 e a 390 px, sem rolagem lateral.

**Falta**
- T009: tudo acima usa o modelo de demonstração. Falta ver um modelo de verdade decidir o que guardar e usar bem o que recebeu
  (`docs/99`, item 18). Por isso a E6-010 fica com `passes: false`.

**Limites desta fase**
- Anotação é de cada agente: não há memória do time, da pessoa ou do contato (spec 044).
- Acima de 6.000 letras a escolha é por palavras iguais; "forma de pagamento" não acha "boleto".
- A biblioteca só tem arquivos que os agentes salvaram, em texto. Enviar arquivo pela conversa é da leva 2.
- O agente não apaga linha nem anotação.
- Simular um workflow e o Laboratório de regras não levam as anotações.

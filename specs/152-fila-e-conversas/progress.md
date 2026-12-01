# Progresso · Spec 152 (fila de mensagens, conversas paralelas e cadeia de quem pediu, E3-008)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0014_conversations.sql`: `agent_conversations` e `conversation_messages` (molde de `notes`; a aplicação só edita,
  reordena, apaga ou pede direcionamento de mensagem que está na fila), `agents.max_concurrency`, conversa, execução mãe e cadeia em
  `agent_runs` (a aplicação não forja: o banco começa a cadeia na pessoa do pedido), claim com limite por agente, justiça entre
  organizações e histórico da conversa, `wwa_run_take_steers`, `wwa_run_delegate` (auditada) e o gatilho do próximo turno da fila.
- T002–T003: kernel com histórico e `steer`; o runner grava os direcionamentos antes de chamar o modelo e confere a permissão da
  ferramenta para a pessoa que começou a cadeia (`authorize`); ferramentas `delegate` e `list_members` (exige `members.read`); modelo
  simulado que delega, lista membros e para quando direcionado com "pare"; memória e Postgres; trabalhador com a checagem.
- T004–T005: API `conversations.*` (`agents.run`), cadeia e conversa nas execuções; painel "Conversas" na tela "Agentes" com fila
  editável (subir, descer, editar, enviar agora, apagar), modo direcionar ou enfileirar e o motivo em palavras; cadeia na delegação.

**Verificado (como uma pessoa verificaria)**
- Core e banco: fila, próximo turno com histórico, direcionamento consumido pelo trabalhador, mensagem fora da fila imutável, cadeia
  não forjável, delegação para Ana (roda) e Caio (negada), limite de concorrência e justiça entre organizações no claim.
- Navegador (`apps/web/e2e/conversations.e2e.ts`): mensagens na fila com o agente ocupado, reordenar, editar, enviar agora (o agente
  para a pedido) e o próximo turno da fila concluído; a mesma delegação lista os membros para a Ana e é negada para o Caio, com a cadeia
  "A pedido de você → Coordenador".

**Limites desta fase**
- Transformar mensagem da fila em conversa nova, arquivo e busca de conversas e cotas por plano ficam para depois. Os nomes de pessoas
  na cadeia aparecem como "você" ou "outra pessoa" (o nome exige ver o diretório).

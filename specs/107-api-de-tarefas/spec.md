# Feature Specification: API de tarefas no formato Responses (fase E2-005)

**Feature Branch**: `107-api-de-tarefas` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: feature E2-005; doc 06 §F5 (ADR 078); doc 05 (Unified Harness Protocol). Base: API pública (spec 007), execuções duráveis
(spec 010), conversas (spec 152), portões (spec 111) e biblioteca (spec 143). Fora desta fase: segredos por referência com mascaramento,
trace W3C até o modelo, envio de arquivos binários, plugins, ambientes e memórias do UHP, e a conferência com a suíte oficial do UHP.

## Contexto
Quem já fala com a Responses API manda uma tarefa para um agente do WWA+ sem aprender outro formato. A unidade é a **tarefa**, que pode
durar minutos, usar ferramentas e esperar uma pessoa, e não um turno de modelo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mandar uma tarefa e acompanhar (Priority: P1)
**Acceptance Scenarios**:
1. **Given** uma chave com `agents.run`, **When** envia `POST /v1/responses` com `metadata.agent_id` e `stream: true`, **Then** recebe os
   eventos em ordem, com `sequence_number` sem buracos, e o último traz a resposta inteira.
2. **When** envia sem `stream`, **Then** recebe a resposta pronta; com `background: true`, recebe na hora o estado e consulta depois.
3. **When** a conexão cai no meio, **Then** a tarefa continua, e `GET /v1/responses/{id}?stream=true&starting_after=N` retoma dali.

### User Story 2 - Continuar (Priority: P1)
**When** envia outra tarefa com `previous_response_id`, **Then** o agente recebe o histórico. Continuar uma resposta que ainda roda, que já
foi continuada ou cuja conversa está com uma pessoa dá `409` com o motivo.

### User Story 3 - Arquivos (Priority: P1)
Arquivo de texto entra na mensagem (`input_file` com `file_data` ou `file_id` da biblioteca); o que o agente salva volta em `files`, com
download em `/v1/files/{id}/content`.

### User Story 4 - Ação sem desfazer (Priority: P1)
Quando o agente pede algo sem desfazer, a resposta fica `incomplete` com o motivo `approval_required` e o pedido na saída. A chave de API
nunca aprova: só uma pessoa, no WWA+. Depois da decisão, a mesma resposta continua e pode ser lida ou acompanhada de novo.

### User Story 5 - Repetir sem duplicar e cancelar (Priority: P2)
A mesma `Idempotency-Key` devolve a primeira tarefa, mesmo ainda rodando ou mudando só `stream`; corpo diferente dá `409`. Cancelar é
seguro de repetir.

### Edge Cases
- Pedido com algo que não é atendido (`tools`, `instructions`, imagem, papel diferente de `user`) é recusado com `400`, nunca ignorado.
- `model` é aceito e não muda nada: quem escolhe é a curadoria do agente; a resposta diz qual foi usado.
- Chave revogada com o stream aberto encerra o stream.
- Tarefa, agente ou arquivo de outro workspace ou ambiente é `404`.

## Requirements *(mandatory)*
- **FR-001**: Rotas `POST /v1/responses`, `GET /v1/responses/{id}`, `POST /v1/responses/{id}/cancel`, `GET /v1/agents`,
  `GET /v1/harnesses`, `GET /v1/files/{id}` e `/content`, no documento OpenAPI, com a permissão `agents.run`.
- **FR-002**: Os eventos saem do diário da execução: o mesmo diário gera sempre a mesma sequência.
- **FR-003**: Migração `0032` guarda `metadata` e a resposta anterior, com RLS; início e cancelamento entram na auditoria.
- **FR-004**: Suíte de conformidade própria, executável contra qualquer endereço e rodada no CI.
- **FR-005**: Falhas com código estável em `error.code` e o motivo em `incomplete_details.reason`.

## Success Criteria *(mandatory)*
- **SC-001**: Os passos da E2-005 por HTTP com o trabalhador e o banco de verdade.
- **SC-002**: O SDK oficial da OpenAI envia, acompanha e continua uma tarefa trocando só o endereço e a chave.

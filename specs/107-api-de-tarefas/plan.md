# Implementation Plan: API de tarefas (E2-005)

**Branch**: `107-api-de-tarefas` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
Contrato em `packages/contracts/src/tasks.ts`; núcleo em `packages/core/src/tasks/` (criar, ler, cancelar e a projeção pura do diário em
resposta e eventos); HTTP em `apps/api/src/tasks.ts`, antes do roteador REST por causa do SSE; suíte em `tools/conformance`.

## Decisões (research)
- **R1 · Tarefa = execução numa conversa.** A primeira tarefa abre uma conversa e `previous_response_id` manda a próxima mensagem dela:
  histórico, limites, fila e a tela já funcionam, e a pessoa vê no WWA+ o que chegou pela API.
- **R2 · Eventos são projeção do diário.** `taskEvents` é pura e só cresce no fim; retomar é gerar de novo e pular os já vistos. Enquanto
  espera aprovação, o evento final `response.incomplete` ocupa o número que, depois da decisão, é de `response.in_progress`.
- **R3 · Ferramentas do agente saem como `mcp_call`**, não `function_call`: no formato Responses, `function_call` manda o cliente executar.
- **R4 · Texto por turno, não por palavra.** O diário grava turnos inteiros; cada turno sai num `output_text.delta` só.
- **R5 · Idempotência só na criação.** A chave guarda o id da tarefa; repetir volta para ela, esperando ou acompanhando.
- **R6 · Consulta ao banco em vez de assinatura**, com intervalo que cresce e teto de esperas por chave. Troca por NATS se o volume pedir.
- **R7 · UHP**: seguimos o formato registrado nos docs 05 e 06. A suíte oficial não foi lida nesta sessão (docs/99 #24), então a API não se
  anuncia como certificada.

## Constitution Check
RLS e auditoria na mesma transação; permissão pela interseção chave ∩ pessoa; ação sem desfazer só com aprovação de uma pessoa.

## Portões
`pnpm validate` · projeção e núcleo · banco · suíte de conformidade em memória e contra o servidor real · SDK da OpenAI.

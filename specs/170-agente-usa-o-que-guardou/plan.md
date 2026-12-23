# Implementation Plan: O agente usa o que guardou (E6-010)

**Branch**: `170-agente-usa-o-que-guardou` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0042_stored_use.sql`: coluna `pinned` em `agent_memories` e funções do dono do banco, todas pelo aluguel da execução, para ler
anotações, tabelas, linhas e arquivos e para corrigir uma linha. Núcleo: `settings/notes.ts` escolhe e escreve as anotações nas
instruções, `tables/agent.ts` filtra, conta e soma, `harness/stored-tools.ts` traz `table_read`, `table_update`, `file_read` e o `remember`
que troca uma anotação. API `memory.pin`; botão "Sempre lembrar" na Memória; passo "Lembrou de…" na conversa.

## Decisões (research)
- **R1 · Tudo, enquanto cabe.** Quem usa não escolhe o que o agente lembra. Até 6.000 letras vai tudo; depois, as marcadas, as que
  combinam com o pedido (mesma busca por palavras do Cérebro, sem modelo) e as mais recentes. Busca por significado fica para quando houver
  anotações que justifiquem.
- **R2 · Nas instruções, não numa ferramenta.** Uma ferramenta "lembrar" depende de o modelo decidir usá-la, e a promessa é que ele sabe.
- **R3 · Informação, nunca ordem.** Uma anotação pode ter nascido de um texto de fora. Vai em bloco marcado, uma por linha, com o aviso de
  que não autoriza nada; as regras da empresa (spec 073) vêm antes e são conferidas fora do modelo.
- **R4 · O diário guarda ids.** O texto ficaria no diário depois do "esquecer". A tela junta o id com a lista e diz quantas sumiram.
- **R5 · Duas permissões na tabela.** O agente é um membro com times próprios; sem conferir quem pediu, ele viraria atalho para ler o que a
  pessoa não alcança. A inserção (spec 151) continua como estava: não mostra dado a ninguém.
- **R6 · Quem conta é o sistema.** A consulta devolve o total e a soma prontos. O filtro roda no núcleo, sobre até 5.000 linhas, para a
  memória e o Postgres responderem igual; acima disso a resposta diz que é parcial.
- **R7 · Códigos curtos.** Anotação e linha aparecem com o fim do id entre colchetes; código que serve para duas não vale para nenhuma.
- **R8 · A biblioteca é do workspace.** Quem conversa com um agente já vê todos os arquivos dela (spec 141); o agente vê os mesmos.

## Portões
`pnpm validate` · o mesmo roteiro na memória e no Postgres (`stored.db.test.ts`) · RLS (inventário) · API (`memory.pin`) · e2e
(`settings.e2e.ts`, `tables.e2e.ts`).

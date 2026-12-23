# Feature Specification: Time base com o Chefe (fase E5-001)

**Feature Branch**: `102-time-base` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-22

**Status**: Implementado (falta a verificação com modelo de verdade, docs/99 #18)

**Input**: feature E5-001; specs 102, 103 e 133 (fase E5); docs 26 e 34. Base: diretório (133), onboarding (105), delegação e cadeia de quem
pediu (152), criação guiada (138). Fora desta fase: workflows, apps, listeners e métricas próprios de cada área; uma instância do Assistente
pessoal por pessoa convidada; lotes com prévia da Tarefas em massa; autonomia por tipo de tarefa.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - O time nasce organizado (Priority: P1)
Ao concluir o onboarding, a pessoa vê os agentes nos departamentos, cada um com a função e a pessoa responsável. Quem já tinha organização monta
o time base pela página do time.

### User Story 2 - Pedir algo amplo ao Chefe (Priority: P1)
A pessoa pede "lance a campanha de Natal" ao Chefe. Ele vê quem está no time, divide em partes, cada área trabalha a sua, e ele junta tudo numa
resposta só. Na conversa, a pessoa acompanha cada parte e abre o que cada área entregou.

### User Story 3 - Ajustar função e responsável (Priority: P2)
Quem gerencia agentes troca a função e o responsável de um agente. O novo responsável passa a vê-lo em "Meus agentes" e na fila de atenção.

### Edge Cases
- Uma área espera aprovação: o Chefe espera junto, sem ocupar o trabalhador.
- Uma área falha: o Chefe recebe a falha escrita e diz o que ficou pendente. Nunca some.
- Área que não existe no time: volta como "não há agente com esse nome", e o resto segue.
- Parte mandada de volta para quem já está na cadeia é recusada: ninguém fica em círculo.
- O trabalhador cai no meio: as partes não são criadas de novo.
- Cancelar o pedido cancela as partes que ainda não terminaram.
- Ativar de novo não duplica agente, departamento nem time.

## Requirements *(mandatory)*
- **FR-001**: Migração `0039_base_team.sql`: função do membro, três áreas transversais e a espera pelas partes.
- **FR-002**: Função, missão, regras e jeito de trabalhar de cada área em `packages/core/src/team/`, em português, inglês e espanhol.
- **FR-003**: Agente do time base começa em "sempre pergunta" (N1).
- **FR-004**: Só o Chefe recebe a lista do time (nas instruções) e a ferramenta `split_work`. Cada parte leva a cadeia de quem pediu e nunca passa do direito da pessoa.
- **FR-005**: `runs.parts` mostra a divisão; exige `agents.run`.
- **FR-006**: `agents.setProfile` troca função e responsável; exige `agents.manage`, e o responsável é uma pessoa da organização.
- **FR-007**: Criar departamentos exige `teams.manage`. Sem ela, os agentes nascem e ficam fora do organograma, e a tela diz isso.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, com o trabalhador real: concluir o onboarding e ver Chefe, as 7 áreas e os 3 transversais nos departamentos, cada um
  com função e responsável.
- **SC-002**: No navegador: pedir algo amplo ao Chefe, ver a divisão entre pelo menos duas áreas e a resposta que junta as partes.
- **SC-003**: O mesmo roteiro de divisão, com aprovação no meio, falha e queda do trabalhador, passa na memória e no Postgres.

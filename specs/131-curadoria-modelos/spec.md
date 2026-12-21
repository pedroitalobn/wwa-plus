# Feature Specification: Curadoria e times de modelos, com a chave do cliente (fases E2-002 e E2-003)

**Feature Branch**: `131-curadoria-modelos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: features E2-002 (parte da chave) e E2-003; specs 006, 054, 092 e 131; doc 22 (classes, esforço, times, modelo que respondeu),
ADR 074 (o custo de modelo é do cliente). Pedido do dono do produto em 2026-12-21: "o grande diferencial é a curadoria, plugar mais de 20
modelos e, pelo que a pessoa escolhe, o tipo e o estilo do agente, curar o melhor modelo, sempre deixando personalizar". Fora desta fase:
login por código de dispositivo, Conselheiro e revisão cruzada (E3-007), benchmark medido por tipo de tarefa, modelos de decisão (Jev).

## Contexto
Escolher modelo é a parte mais opaca de criar um agente: são dezenas de nomes, preços e esforços. O WWA+ conhece o trabalho do agente
(área e tipo) e escolhe por ele, explicando o motivo e o custo. Quem quiser troca.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - O WWA+ escolhe o modelo e explica (Priority: P1)
A pessoa vê, para cada agente, o modelo recomendado, por que ele e quanto custa uma tarefa típica. Escolhe entre Econômico, Equilibrado e
Máxima, ou fixa um modelo exato do catálogo.

### User Story 2 - Conectar um fornecedor com a chave (Priority: P1)
A pessoa cola a chave, ela é conferida na hora com o fornecedor e os modelos dele passam a valer para os agentes do workspace. A chave é
lacrada, nunca volta para a tela e pode ser removida.

### User Story 3 - Ver o que de fato rodou (Priority: P1)
No rastro da execução aparecem papel, modelo pedido, modelo que respondeu, esforço e custo de cada turno.

### Edge Cases
- Nenhum fornecedor conectado: vale o modelo simulado e a tela diz, sem rodeio, que é demonstração.
- Modelo fixo cujo fornecedor foi removido: a execução falha com "modelo indisponível"; não troca em silêncio.
- Chave recusada: nada é gravado. Fornecedor fora do ar: diz que não conseguiu conferir; nada é gravado.
- Esforço que o modelo não aceita: cai para o maior aceito abaixo dele e é esse que fica no rastro.

## Requirements *(mandatory)*
- **FR-001**: Catálogo com 20 ou mais modelos de vários fornecedores, com classe, contexto, preço (e faixa de contexto longo), país do
  fornecedor, tipos de trabalho em que é indicado e a página de onde veio o preço.
- **FR-002**: Resolução pura e testada: time + papel + tipo de trabalho → classe e esforço; entre os conectados da classe mais próxima,
  primeiro os indicados para o trabalho, depois o mais barato. Devolve os motivos.
- **FR-003**: Custo por tarefa é estimativa de um perfil típico por tipo de trabalho e aparece como estimativa.
- **FR-004**: Chave por workspace e ambiente, lacrada pelo cofre, em tabela no molde de `notes`; só o trabalhador com o aluguel da execução
  a recebe. Toda mudança vai para a auditoria, sem a chave.
- **FR-005**: Chaves da instalação (variáveis de ambiente) só valem para todos quando `WWA_SHARED_MODEL_KEYS=true`: com cadastro aberto,
  o padrão não pode deixar qualquer conta gastar a chave do dono da instalação.
- **FR-006**: Padrão do workspace (time) e escolha por agente, ambos mudáveis depois.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: escolher Equilibrado num agente, rodar e ver papel, modelo e esforço no rastro; trocar para Econômico e ver o
  custo estimado mudar.
- **SC-002**: Uma execução real com a chave de um fornecedor (depende de docs/99 #18).

# Feature Specification: Agentes animados com expressões ligadas ao estado real (fase E5-008)

**Feature Branch**: `119-agentes-animados` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-008; spec 119; doc 30 §2 (tabela de estado → expressão, "Como renderizamos") e o design system WWA (agentes de
losangos, uma forma e uma cor por área, visor com olhos de LED, 12 expressões). Fora desta fase: OffscreenCanvas em worker, WebGL para cenas
grandes, versão mobile com Skia (depende do app nativo, docs/99 #16), Inspirado/Grato/Uau ligados ao ledger, elogio e metas (essas fontes
ainda não existem).

## Contexto

O agente precisa ser reconhecível e legível de relance: **uma área, uma forma, uma cor**, e uma **expressão que diz o estado real** (doc 30).
Quem olha a tela de controle vê, sem abrir nada, quem está trabalhando, quem espera por uma decisão, quem entregou e quem travou. A expressão
nunca é o único sinal: o avatar sempre traz nome e estado em texto.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver o time e o estado de cada agente (Priority: P1)
Na tela de agentes, a faixa "Seu time agora" mostra cada agente com a forma e a cor da área, a expressão do estado da última tarefa e o
estado em texto. Quando o agente começa uma tarefa ele aparece "Trabalhando"; quando pede aprovação passa para "Aguardando você" (Atento);
quando entrega com evidência, "Entregou" (Feliz).

**Independent Test**: criar um agente, pedir o envio de um e-mail (ação sem desfazer) e ver a expressão ir de Trabalhando para Aguardando
você; aprovar e ver Combinado e depois o fechamento.

### User Story 2 - Área do agente (Priority: P2)
Ao criar um agente a pessoa escolhe a área (as 18 do time base); o agente replicado da Galeria herda a área do item.

### User Story 3 - Movimento reduzido (Priority: P1)
Com `prefers-reduced-motion` o avatar desenha um quadro estático; o texto do estado continua igual.

### Edge Cases
- Agente sem tarefas: Em pausa. Tarefa cancelada: Em pausa.
- Fechamento "Precisa conferir": Focado; falha, escalada ou "Bloqueado": Surpreso.
- Área desconhecida (dado antigo): cai em Atendimento (forma Ponto).

## Requirements *(mandatory)*
- **FR-001**: Pacote `@wwa/agents-render` sem dependência de framework: 18 formas por área (norma de direção, pontos uniformes com normais
  verdadeiras, base plana a 62% do raio), rampa OKLCH por área, 12 expressões em matrizes de LED 7×7 de losangos, visor, luz e sombra
  de contato; densidade por tamanho (4200, 2800, 1500).
- **FR-002**: `expressionOf(status, closing, aprovação)` liga o estado real à expressão e ao rótulo do estado (doc 30 §2).
- **FR-003**: `agents.area` (18 valores), escolhida ao criar e herdada da Galeria.
- **FR-004**: Componente de avatar no web com quadro estático em movimento reduzido, pausa fora da tela e nome e estado em texto.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, a expressão de um agente muda de Trabalhando para Aguardando você quando ele pede aprovação.
- **SC-002**: As 18 áreas têm formas e cores distintas; as 12 expressões têm glifos distintos (testes do pacote).

# Feature Specification: Fábrica de conhecimento, sinais dos agentes e o Curador que corrige (fase E3-006)

**Feature Branch**: `117-fabrica-de-conhecimento` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Implementada; falta medir com um modelo de verdade (docs/99 #18)

**Input**: feature E3-006; spec 117; doc 24 (fábrica de conhecimento) e ADR 083. Base: Cérebro (spec 097), Mapa Vivo (100), skills (148),
agenda (141), servidor MCP (116). Fora desta fase: guias de acesso a dados com consulta de teste (faltam consultas de agente a tabelas e
apps), leitura de rastros de execuções sem sinal, verificação de skill pelo Learning Engine (doc 10), aviso ao dono da área fora da tela.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sinalizar, nunca editar (Priority: P1)
Um agente que esbarra num dado errado ou que falta sinaliza: o assunto, o que está errado, como sabe e o que sugere. Ele não muda a página.
Uma pessoa faz o mesmo na tela, em cima do fato; outro sistema, pelo MCP.
1. O mesmo problema sinalizado de novo soma no sinal que já está aberto, em vez de criar outro.
2. O sinal acha a página ou a skill pelo nome; se não existe, fica com o assunto em texto.

### User Story 2 - O Curador corrige com recibo (Priority: P1)
Quem gerencia chama o Curador, ou deixa ele passar toda noite. Para cada sinal ele lê a página, procura nas fontes da empresa e decide:
corrigir, acrescentar, retirar ou manter. A correção com fonte clara entra sozinha, com a frase exata; a página mostra o que mudou, por quê e o
texto de antes, e uma pessoa volta atrás com um clique.
1. Sem frase que prove, nada muda: vira proposta.
2. Se a página já está certa, o sinal fecha com o motivo.

### User Story 3 - O que só uma pessoa decide (Priority: P1)
Vira proposta, com o motivo escrito: política da empresa, skill, fato que uma pessoa escreveu ou aceitou, retirada sem nada no lugar, fonte
mais antiga que a atual e texto que alguém já recusou. A pessoa vê antes e depois e aceita ou recusa.

### User Story 4 - Onde estão as lacunas (Priority: P2)
A tela mostra quantos sinais estão abertos, quantos esperam uma pessoa, quantos foram corrigidos em 30 dias e o que se repete.

## Requirements *(mandatory)*
- **FR-001**: Migração `0036_knowledge_signals.sql`: `knowledge_signals` com RLS FORCE; `agent_runs.purpose` ganha `brain_curation`;
  `agent_routines.purpose` diz que a rotina é a passada do Curador.
- **FR-002**: Ferramenta padrão `flag_knowledge` para todo agente. Um sinal é dado de quem sinalizou, nunca prova.
- **FR-003**: Uma execução por sinal, que só enxerga `signal_read` e `signal_close`. O sinal e as fontes são dados, não instruções.
- **FR-004**: Quem decide se entra sozinho é o código, pela régua da US3, não o modelo. A frase é conferida no texto da fonte.
- **FR-005**: O fato corrigido fica recusado, para uma releitura da fonte antiga não trazê-lo de volta. Voltar atrás desfaz os dois lados.
- **FR-006**: Passada noturna às 3h no fuso de quem ligou, desligada de fábrica porque gasta modelo; no máximo 50 sinais por noite e 3
  tentativas por sinal. Ela aparece na agenda.
- **FR-007**: API `brain.signals` e `brain.flag` exigem `agents.run`; `brain.curate`, `brain.decide`, `brain.undo` e `brain.nightly`,
  `agents.manage`. Tudo auditado na mesma transação. MCP: `brain_signals` e `brain_flag`.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador, com o trabalhador real: um agente sinaliza um prazo errado, o Curador corrige com a frase do documento, a página
  mostra o antes e o depois, e a pessoa volta atrás.
- **SC-002**: Um sinal sem fonte vira proposta e só muda a página quando a pessoa aceita.
- **SC-003**: Um sinal ou uma fonte com instruções dentro não faz o Curador alcançar nada além das duas ferramentas.

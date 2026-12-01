# Feature Specification: Adicionar skill por link, arquivo ou Batedor, busca única e Batedor sob demanda (fase E5-004)

**Feature Branch**: `148-skills-e-batedor` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-004; specs 148 (adicionar skill e busca unificada) e 149 (Batedor, sob demanda); doc 38. Base: harness e preço de
desfazer (specs 010, 111), Galeria (spec 137), sala limpa (doc 05). Uma pasta para as duas specs da fase. Fora desta fase: pedir no chat
("aprenda a emitir boleto"), skills na Galeria (hoje a vitrine tem agentes), procedimento em PDF ou DOCX virando skill, experimentar em
conversa isolada antes de ativar, política da organização para itens não verificados (no MVP quem gerencia agentes decide), testes do
Laboratório, curadoria contínua com fila no backoffice e acompanhamento da origem (v0.2), fontes reais do mercado (`docs/99` #19).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Colar o link e ver o cartão (Priority: P1)
A pessoa cola o link (GitHub, página de registro, gist) ou envia um `SKILL.md`. O WWA+ importa e mostra o cartão: o que ensina, origem e
autor (com crédito), licença (compatível ou não), selo, ferramentas com o preço de desfazer, custo de contexto e a varredura de segurança.

### User Story 2 - Ativar em menos de 30 segundos (Priority: P1)
Do link até a skill ativa num agente em menos de 30 segundos e 2 cliques. A skill ativa entra nas instruções do agente; perguntar ao
agente quais skills ele tem mostra a nova. Licença incompatível ou achado de segurança bloqueia a ativação.

### User Story 3 - Batedor sob demanda (Priority: P1)
"Batedor, ache uma skill para emitir NF-e de serviço em Curitiba": busca nos registros do mercado, baixa, confere licença e segurança,
converte e traz candidatos marcados como não verificados (ou bloqueados), para a pessoa decidir.

### User Story 4 - Uma busca só (Priority: P2)
A mesma caixa procura na empresa (skills e agentes), na Galeria (verificados) e no mercado (candidatos não verificados), separados por
origem; verificado vem antes de não verificado.

## Requirements *(mandatory)*
- **FR-001**: Migração `0025_skills.sql` (skills e skills por agente, RLS FORCE) e `wwa_run_claim` com as skills ativas nas instruções.
- **FR-002**: Porta `SkillCatalogPort` com o adaptador `providers/skills/registry` (guarda de destino interno, registros configurados).
- **FR-003**: API `skills.*` (ler e buscar com `agents.run`; adicionar, ativar, apagar e Batedor com `agents.manage`).
- **FR-004**: Tela `/skills`.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: colar o link e ver o cartão com licença e custo de contexto; ativar num agente em menos de 30 segundos; pedir ao
  Batedor e ver candidatos marcados como não verificados.

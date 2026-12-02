# Feature Specification: Catálogo de conexões com saúde, alertas e saída de pessoas (fase E4-007)

**Feature Branch**: `129-catalogo-conexoes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E4-007; specs 129 (catálogo e tela de conexões) e 057 (hub de conexões: saúde, permissões, auditoria); doc 33.
Base: gateway MCP da spec 127. Fora desta fase: espelho do registro público de MCP, selos e cartões do catálogo (vêm com a Galeria),
conexões de canais (Uniq, E4-001) e de agregadores (E4-006), alerta por e-mail ou push.

## Contexto

O admin precisa ver de relance o estado de cada conexão (saudável, com erro, precisa de autorização, revogada) e o que pede atenção
(tools em quarentena). Conexões podem ser **do workspace** ou **pessoais** (a conta de uma pessoa, como o CRM dela). Quando uma pessoa
**sai da organização**, as conexões pessoais dela caem na hora: tokens apagados e estado "revogada", sem depender de ninguém lembrar.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver o estado de cada conexão (Priority: P1)
A tela mostra cada conexão com o estado, falhas seguidas, última verificação boa e quem é dona (se pessoal), e um alerta no topo quando
algo pede atenção. "Verificar todas" confere de novo.

### User Story 2 - Desligar uma pessoa derruba as conexões pessoais dela (Priority: P1)
Quem tem `access.manage` desliga uma pessoa da organização na tela "Acessos". As conexões pessoais dela ficam "revogada (pessoa saiu)",
os tokens são apagados, as atribuições somem, os agentes pelos quais ela respondia passam para quem desligou e as conversas que ela tinha
assumido voltam ao agente. Tudo auditado.

### Edge Cases
- Não se desliga a dona da organização nem a si mesma → `CONFLICT`. Pessoa de outra organização → `NOT_FOUND`.
- Conexão pessoal só é criada pela própria pessoa (`agents.run`); a do workspace exige `agents.manage`.

## Requirements *(mandatory)*
- **FR-001**: `mcp_connections` ganha `scope` (`workspace`/`personal`), estado `revoked` e saúde (`consecutive_failures`, `last_ok_at`).
- **FR-002**: `wwa_offboard_member` (papel dono, confere a pessoa do contexto) desliga a pessoa com todos os efeitos acima, numa
  transação, e devolve o que mudou.
- **FR-003**: API `mcp.connectPersonal` e `mcp.checkAll`; `members.offboard` (`access.manage`); a lista de conexões passa a `agents.run`.
- **FR-004**: Tela de conexões com estado, saúde, dona e alerta; "Desligar" na tela "Acessos".

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: ver o estado das conexões com o alerta; desligar uma pessoa e ver a conexão pessoal dela como revogada.

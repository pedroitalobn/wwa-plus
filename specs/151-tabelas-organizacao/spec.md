# Feature Specification: Tabelas da organização compartilhadas por agentes, mini apps e pessoas (fase E6-006)

**Feature Branch**: `151-tabelas-organizacao` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-006; spec 151; doc 31 ("Tabelas da organização": dono da estrutura, permissões por time e departamento, auditoria de
cada mudança, exclusão lógica, versões das linhas, exportação para planilha; agentes pelo Gateway com o preço de desfazer de cada ação).
Base: diretório e times (spec 133), agentes como membros (spec 134), harness e recibos (specs 010, 111). Fora desta fase: acesso por
departamento inteiro (só por time), apagar em lote (sem desfazer, pede aprovação), mini apps (spec 122), edição e exclusão por agentes,
restaurar versão antiga.

## Contexto
Controles e listas simples ("clientes em atraso negociados", "pedidos de compra") que ainda não têm casa no ERP ou no CRM e que agentes e
pessoas precisam usar juntos, com quem pode o quê e o rastro de cada mudança.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Criar e usar uma tabela (Priority: P1)
A pessoa cria uma tabela com colunas tipadas (texto, número, data, sim ou não), insere, edita (nova versão) e apaga (exclusão lógica)
linhas, e exporta em CSV. Ela é a dona da estrutura: só ela muda colunas e acessos.

### User Story 2 - Acesso por time (Priority: P1)
O dono dá a um time acesso de leitura ou de escrita. Quem não está num time com acesso não vê a tabela; quem tem leitura vê sem editar.

### User Story 3 - Agente insere linhas (Priority: P1)
Um agente que está num time com escrita insere linhas pela ferramenta `table_insert` (desfazer: limpeza). Sem acesso, a ferramenta diz
que falta o time; coluna ou tipo errado é recusado. Cada inserção aparece na auditoria da tabela com o agente como autor.

### Edge Cases
- Nome repetido no workspace e ambiente: recusado.
- Valor de tipo errado ou coluna inexistente: recusado (pessoa e agente).
- Tabela sem acesso de leitura: indistinguível de inexistente.

## Requirements *(mandatory)*
- **FR-001**: Migração `0021_org_tables.sql` com tabelas, acessos, linhas e versões no molde de `notes` (RLS FORCE) e a função
  `wwa_run_table_insert` pelo aluguel da execução.
- **FR-002**: Núcleo `tables/` com o acesso (dono, escrita, leitura) e a validação; API `tables.*` com `agents.run`.
- **FR-003**: Tela "Tabelas" com criar, linhas, editar, apagar, exportar CSV, acesso por time, coluna nova e a auditoria.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: criar uma tabela, dar escrita ao time de um agente, o agente inserir uma linha e a auditoria mostrar; quem
  só tem leitura vê sem editar.

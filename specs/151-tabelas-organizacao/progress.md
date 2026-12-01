# Progresso · Spec 151 (tabelas da organização, E6-006)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0021_org_tables.sql`: tabelas, acessos por time, linhas (versão e exclusão lógica) e versões, no molde de `notes`
  (RLS FORCE); `wwa_run_table_insert` pelo aluguel da execução, que confere o time com escrita do membro do agente, as colunas e os tipos
  e grava linha, versão e auditoria com o agente como autor.
- T002–T004: núcleo `tables/` (dono, escrita, leitura; validação de valores), ferramenta `table_insert` (desfazer: limpeza, com recibo) e
  a frase "Anote na tabela X: coluna=valor; ..." no modelo simulado; memória e Postgres; API `tables.*`.
- T005: tela "Tabelas": criar com colunas tipadas, inserir, editar (versão), apagar, exportar CSV, acesso por time e coluna nova (só o
  dono) e a auditoria da tabela; rótulos das ações na auditoria do workspace.

**Verificado (como uma pessoa verificaria)**
- API (memória): fluxo inteiro, incluindo o agente recusado sem time e aceito com o time de escrita; auditoria com pessoa e agente.
- Banco: versões gravadas; outro workspace não enxerga a tabela (RLS); o agente insere pela função; inventário de RLS atualizado.
- Navegador (`apps/web/e2e/tables.e2e.ts`): Ana cria a tabela, insere e edita (v2), dá escrita ao time do agente e leitura ao time do
  Caio; o agente insere "P-2" e a auditoria mostra o agente; Caio vê a tabela como "Só leitura", sem formulário nem editar. Captura da
  tela do dono conferida.

**Limites desta fase**
- Acesso por departamento inteiro, apagar em lote (sem desfazer, com aprovação), edição e exclusão pelos agentes, restaurar versão e mini
  apps ficam para depois.

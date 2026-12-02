# Progresso · Spec 147 (estrutura de Ajustes, E6-007)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T004: migração `0022_settings_memory.sql` (`agent_defaults`, orçamento próprio em `agents`, `agent_memories`, `wwa_run_remember`);
  núcleo `settings/`; agente novo sem área segue a área padrão; tarefa sem teto usa o orçamento próprio ou o padrão (quem está no padrão
  acompanha as mudanças); ferramenta `remember` e a frase "Lembre que ..." no simulado; memória, Postgres e API `settings.*`/`memory.*`.
- T005: hub `/ajustes` com seções pelas permissões efetivas (Pessoal, Workspace, Organização, Cobrança, Desenvolvedores); "Padrões dos
  agentes" com quem está no padrão e o que difere; "Memória" com filtro por agente, busca, adicionar, corrigir, apagar e esquecer em todas;
  "Padrão do workspace" como área no formulário de agente.

**Verificado (como uma pessoa verificaria)**
- API e banco: padrão aplicado na criação e nas tarefas; orçamento próprio e volta ao padrão; teto do pedido vale mais; membro lê e não
  muda; memória guardada pelo agente pelo banco; esquecer apaga em todas e a auditoria não guarda o termo; RLS por workspace.
- Navegador (`apps/web/e2e/settings.e2e.ts`): Caio (membro) vê Pessoal e Workspace e os padrões só em leitura; Ana (admin) vê as cinco
  seções; Ana muda os padrões (Finanças, US$ 0,50), um agente novo sem área aparece em Finanças e a tarefa sai com teto de US$ 0,50; o
  agente guarda uma memória, que aparece como "Guardada pelo agente", é corrigida e esquecida. Captura do hub conferida.

**Limites desta fase**
- Enterprise, "Recursos em teste" e tela remota; padrões de modelos, harness, autonomia, tom, expediente e conexões sugeridas; memória
  por time e por contato e o uso da memória pelo modelo real ficam para as specs que trazem essas peças.

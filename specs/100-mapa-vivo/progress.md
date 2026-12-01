# Progresso · Spec 100 (Mapa Vivo básico, E6-008)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T004: migração `0023_living_map.sql` (entidades, fatos e ligações com recibo e status, RLS FORCE) e `wwa_run_map_propose`;
  núcleo `map/` (lente Conhecimento, lente Trabalho pelas execuções, afirmações das pessoas, revisão das propostas); ferramenta
  `map_propose` e a frase "Registre no mapa: ..." no simulado; memória, Postgres e API `map.*`.
- T005: tela "Mapa" com as duas lentes ligáveis no mesmo canvas, filtro, painel ("O que se sabe" com recibo, propostas para aceitar ou
  recusar, "Agentes trabalhando nisto" com o estado), ligar entidades e a visão em lista.

**Verificado (como uma pessoa verificaria)**
- API e banco: entidade sem duplicar por nome; proposta do agente pela função com a execução como recibo; ligação proposta; lente Trabalho
  com a execução que cita o cliente e a que propôs; membro não decide; recusar esconde; RLS por workspace.
- Navegador (`apps/web/e2e/map.e2e.ts`): Ana anota "Loja X" com um fato; um agente propõe outro fato e trabalha num pedido sobre a loja;
  no Mapa, clicar na loja mostra "paga por boleto · Anotado por você", a proposta "Proposto por <agente>", o agente "Trabalhando" com a
  tarefa; aceitar a proposta; a lista mostra o agente na linha da loja. Captura conferida.

**Limites desta fase**
- Wiki viva e Modelo Canônico (E3-005), modelos por setor, ingestão, revisão em cartas, pergunte ao mapa e a parte lúdica ficam para
  depois.

# Implementation Plan: Curadoria e times de modelos

**Branch**: `131-curadoria-modelos` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
Núcleo `models/` (tipos, resolução, estimativa, conexões), porta `ModelGateway` e adaptadores em `providers/models/`: `anthropic` (SDK
oficial), `openai` (Responses API) e `compatible` (Chat Completions dos demais e do OpenRouter), mais `catalog` (os dados curados).
Migração `0031`: `agents.work` e `agents.autonomy`, `agent_defaults.model_team`, `model_connections`, `agent_connections`, `wwa_run_claim`
com o time resolvido e `wwa_run_resources` para o trabalhador receber chaves e apps da execução.

## Decisões (research)
- **R1 · O dado curado mora no adaptador.** Nome de fornecedor não entra no núcleo nem no contrato; o núcleo só conhece o formato.
- **R2 · Fonte dos preços.** Claude: tabela oficial. Demais: tabela do LiteLLM 1.114.2 (MIT), conferida modelo a modelo, que cita a página
  oficial de cada fornecedor. Guardamos o endereço da página e a data; o preço é referência para estimar, a fatura é do fornecedor.
- **R3 · A curadoria inicial é editorial.** "Indicado para" vem da classe e do preço, sem medição nossa; a tela diz isso. O benchmark por
  tipo de tarefa (doc 22) troca essa opinião por número.
- **R4 · Tipo de trabalho sobe a classe.** Análise, documentos e código pedem uma classe acima de atendimento e operação nos times
  Equilibrado e Máxima; o Econômico fica sempre no leve.
- **R5 · Um campo só.** `agents.model` guarda um modelo exato (`fornecedor/modelo`) ou `team/default|economy|balanced|quality`.
- **R6 · Só os papéis que rodam.** Coordenador (área Chefe) e Executor (as demais). Conselheiro e Revisão entram com a E3-007.
- **R7 · Raciocínio devolvido.** Fornecedores exigem o conteúdo original do turno com ferramentas na chamada seguinte; ele vai no diário
  (`replay`), só para o mesmo modelo, e sai da resposta da API.

## Portões
`pnpm validate` · RLS · banco (claim, recursos só com aluguel) · HTTP falso para cada adaptador · e2e.

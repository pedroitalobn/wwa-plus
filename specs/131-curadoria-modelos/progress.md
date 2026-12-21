# Progresso · Spec 131 (curadoria de modelos, E2-002 e E2-003)

## 2026-12-21 · Sessão de código 15

**Feito**
- T001–T003: migração `0031_models_and_apps.sql`; escolha pura em `packages/core/src/models/` (time, papel e tipo de trabalho viram classe
  e esforço; entre os conectados, primeiro os indicados, depois o mais barato), com motivos e custo estimado; o diário grava papel, modelo
  pedido, modelo que respondeu, esforço e custo.
- T004: catálogo com 29 modelos de 11 fornecedores (um deles gateway) e adaptadores para a API da Anthropic, da OpenAI e do formato Chat
  Completions, com chave conferida na hora.
- T005–T007: chave por workspace e ambiente lacrada no cofre; só o trabalhador com o aluguel da execução a recebe; auditoria sem a chave;
  chaves da instalação só com `WWA_SHARED_MODEL_KEYS=true`.
- T008: tela Modelos (`/models`), troca do modelo na página do agente e na conversa.
- Fornecedor de teste (`providers/models/compatible/test-server.ts`) e `WWA_MODEL_ENDPOINTS` (ignorada em produção) para provar o caminho
  inteiro sem rede.

**Verificado**
- `apps/web/e2e/models.e2e.ts`, com o fornecedor de teste: chave errada recusada, certa conectada e fora da página; modelo que respondeu no
  rastro (o esforço por papel está nos testes do harness); trocar o estilo muda o custo estimado; trocar o modelo no meio da conversa vale na mensagem seguinte; remover a chave volta para a
  demonstração; tudo na auditoria. Banco: 125 testes de `packages/adapters`.

**Pendente**
- Nenhuma chamada a fornecedor de verdade foi feita: falta a chave (docs/99 #18). E2-002 e E2-003 seguem `false`.
- Login por código de dispositivo (E2-002, segundo passo) não foi feito.
- Classe e "indicado para" são escolha editorial, sem medição própria (a tela diz). Preços conferidos na tabela pública do LiteLLM, não na
  página de cada fornecedor. Os endereços de "Onde pegar a chave" não foram abertos daqui (rede do ambiente).
- Claude Opus 5.6 e Claude Fable 5.2 exigem retenção de 30 dias (a tela avisa).

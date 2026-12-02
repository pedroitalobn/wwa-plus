# Progresso · Spec 105 (onboarding com site e CNPJ, E5-006)

## 2026-12-01 · Sessão de código 12

**Feito**
- T001–T005: migração `0027_onboarding.sql` (parceiro padrão `wwa`, perfil na organização, `wwa_create_organization`); núcleo
  `onboarding/` com a regra de sugestão explicável; criação da organização em memória e no Postgres; adaptador `companies/brasilapi`
  (CNPJ no formato BrasilAPI e leitura do site pela guarda de destino); API `onboarding.*`.
- T006–T007: tela "Comece pela *empresa*" (`/nova-organizacao`): perfil lido, áreas sugeridas com o agente na forma e cor da área e o
  motivo agrupado, conexões sugeridas, escolha das áreas e do nome, criação e time pronto. Semente com "Olga Onboarding", sem organização.

**Verificado (como uma pessoa verificaria)**
- Núcleo: dígitos do CNPJ; e-commerce com torrefação sugere Chefe, Vendas, Logística, Produção e Administrativo (EPP), sem RH; fonte fora
  do ar não impede; ativar de novo não duplica.
- Adaptador: CNAE `4791-1/00`, porte EPP, sinais Shopify, WhatsApp, Instagram, Google Analytics e vagas; destino interno recusado sem a
  liberação de teste.
- Banco: organização sob o parceiro padrão, pessoa como dona, outra pessoa não a vê, auditoria `organization.created`, agentes ativados.
- Navegador (`apps/web/e2e/onboarding.e2e.ts`): CNPJ com dígito errado recusado; site e CNPJ lidos; motivos "CNAE 4791-1/00 · O site
  mostra Shopify" e "O site mostra Shopify e WhatsApp"; Produção desmarcada; organização criada; o time tem Chefe e Vendas e não tem
  Produção; o workspace é "<nome> · Principal". Captura conferida.
- Correção encontrada no e2e: depois de criar, a barra de contexto voltava ao primeiro workspace porque o alcance ainda era o antigo; a
  tela agora atualiza o alcance antes de trocar a seleção.
- `admin.e2e.ts` deixou de contar exatamente 3 organizações: confere as três semeadas, porque o onboarding cria outras no mesmo banco.

**Limites desta fase**
- Apresentação do time pelo Chefe (modelo); sugestões a partir de conexões já feitas; limites do plano na criação; o host do serviço de
  CNPJ precisa ser liberado no deploy (docs/99 #17).

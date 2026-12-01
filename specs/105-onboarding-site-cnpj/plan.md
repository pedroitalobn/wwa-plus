# Implementation Plan: Onboarding com site e CNPJ (E5-006)

**Branch**: `105-onboarding-site-cnpj` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0027`. Núcleo `onboarding/`: validação do CNPJ, `suggest` (regras por divisão do CNAE, porte e sinais do site → áreas e
conexões com motivo), `readCompany`, `createOrganizationFromCompany`, `getOnboarding` e `activateAreas`. `TenancyStore.createOrganization`
(Postgres pela função; memória pela semente) e `TenantTx.getOrganizationProfile`. Adaptador `companies/brasilapi` com servidor de teste
(porta 4334). Contrato, API, tela e e2e.

## Decisões (research)
- **R1 · Regras, não modelo**: a sugestão precisa ser explicável e funcionar sem a chave de modelo (docs/99 #18). Setores pelo começo do
  CNAE (comércio, e-commerce, tecnologia, saúde, educação, contabilidade, alimentação, indústria, transporte, construção, serviços); porte
  EPP pede Administrativo, DEMAIS também RH; sinais do site somam áreas e conexões. Sem CNAE nem sinais: Atendimento, Comercial e Finanças.
- **R2 · BrasilAPI como formato**: dados abertos da Receita, sem chave; o endereço é configurável para trocar de fornecedor (ReceitaWS,
  CNPJá) sem mudar o núcleo. Em produção, o host precisa estar liberado na rede do deploy.
- **R3 · Criação pelo banco, como dona**: a API não cria hierarquia com o papel dono; a função security definer usa a pessoa do contexto e
  cria Enterprise, organização, workspace e membresia numa transação, com auditoria.
- **R4 · Sinais por marca no HTML**: Shopify, Nuvemshop, VTEX, WooCommerce, Mercado Livre, WhatsApp, Instagram, HubSpot, RD Station,
  Google Analytics, vagas e agendamento. Só a página inicial, até 1 MB, sem seguir redirecionamento.

## Portões
`pnpm validate` · núcleo (CNPJ, regras, criação e ativação) · adaptador (formato BrasilAPI, sinais, guarda) · banco (dona, parceiro
padrão, isolamento, auditoria) · API · e2e.

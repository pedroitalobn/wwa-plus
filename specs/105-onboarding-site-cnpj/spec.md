# Feature Specification: Onboarding que sugere o time e as conexões pelo site e pelo CNPJ (fase E5-006)

**Feature Branch**: `105-onboarding-site-cnpj` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-006; spec 105; doc 26 ("Como o time nasce no onboarding": áreas sugeridas pelo site, pelo CNPJ e pelas conexões).
Base: hierarquia e RLS (spec 002), agentes por área (spec 119), harness (spec 010). Fora desta fase: apresentação do time pelo Chefe
(mensagem gerada por modelo, depende da chave de modelo, docs/99 #18), leitura das conexões já feitas (Uniq, Composio), limites do plano
na criação da organização (spec 005), escolha de parceiro ou Enterprise existente, onboarding fora do Brasil.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ler a empresa (Priority: P1)
A pessoa informa o site e o CNPJ. A WWA confere os dígitos do CNPJ, lê os dados públicos (razão social, nome fantasia, CNAE principal e
secundários, porte, cidade, situação) e a página inicial do site (título, descrição e os sinais: plataforma de loja, WhatsApp, Instagram,
ferramentas de marketing, página de vagas). Fonte fora do ar não impede: o perfil fica com o que deu para ler.

### User Story 2 - Ver as áreas e conexões sugeridas com o motivo (Priority: P1)
A tela mostra as áreas sugeridas (o Chefe sempre primeiro), cada uma com o agente na forma e na cor da área e o motivo ("CNAE 4791-1/00",
"O site mostra Shopify e WhatsApp", "Porte EPP"), e as conexões sugeridas com o motivo. A regra é determinística e explicável, sem modelo.

### User Story 3 - Criar a organização e o time (Priority: P1)
A pessoa escolhe as áreas e o nome e cria a organização: uma Enterprise sob o parceiro padrão (WWA), a organização com o perfil guardado, o
workspace "Principal" e a pessoa como dona. As áreas escolhidas viram agentes no workspace novo.

### Edge Cases
- CNPJ com dígito verificador errado: recusado antes de sair para a rede.
- CNPJ que o serviço não acha: segue só com o site, com aviso.
- Site interno (rede privada, localhost) em produção: recusado pela guarda de destino.
- Ativar uma área que já tem agente não duplica.

## Requirements *(mandatory)*
- **FR-001**: Migração `0027_onboarding.sql`: parceiro padrão `wwa`, colunas de perfil na organização e `wwa_create_organization`
  (security definer, com a pessoa do contexto como dona e auditoria `organization.created`).
- **FR-002**: Porta `CompanyLookup` com o adaptador `providers/companies/brasilapi` (formato BrasilAPI, endereço configurável em
  `WWA_CNPJ_API`; site pela guarda de destino interno).
- **FR-003**: API `onboarding.preview` e `onboarding.create` (basta estar identificado), `onboarding.get` (`agents.run`) e
  `onboarding.activate` (`agents.manage`); tela `/nova-organizacao`, com entrada em Ajustes e na tela do workspace de quem não tem nenhum.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: informar site e CNPJ, ver as áreas e conexões sugeridas com o motivo, criar a organização e ver o time nascido
  com as áreas escolhidas no workspace Principal.

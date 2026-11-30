# 14 · Global desde o nascimento: idiomas, países e moedas

> O WWA+ nasce no Brasil, mas **multilíngue (português, inglês e espanhol)**, preparado para **empresas do Brasil, dos EUA e da Europa**
> e **multimoeda**. Nada no modelo de dados, no billing, nos agentes ou nos Packs assume um único país.

## Idiomas: pt-BR, en e es no dia 1

A base de interface já nasce pronta para idiomas da direita para a esquerda (RTL) e direção por parágrafo, sem custo agora e sem
reescrita depois, mesmo que os idiomas RTL só venham mais tarde.

| Camada | Como |
|---|---|
| **Interface** (web, desktop, celular, CLI, e-mails, docs) | Catálogos de mensagens em **pt-BR, en e es** desde a spec 001; nenhum texto visível fora do catálogo; CI bloqueia chave faltando em qualquer um dos três |
| **Agentes** | Respondem no idioma de quem escreve (detecção automática), com idioma padrão por organização e por canal; instruções e skills podem ser escritas em qualquer um dos três |
| **Packs** | Cada Pack vem com versão nos três idiomas e conteúdo adaptado ao país (não só traduzido) |
| **Suporte e documentação** | Central de ajuda, termos e mensagens do sistema nos três idiomas |
| **Formatos** | Datas, horas, números, moedas, telefones (E.164) e endereços pelo locale do usuário, nunca fixos no código |
| **Novos idiomas** | Adicionar um idioma é só adicionar um catálogo; a estrutura já suporta plural, gênero e direção do texto |

O idioma da interface vem do navegador/sistema na primeira visita e pode ser trocado a qualquer momento; o idioma da organização define
o padrão dos agentes e documentos.

## Países e tipos de empresa

O modelo de organização é **por país**, com regras plugáveis em vez de campos fixos brasileiros.

| Aspecto | Brasil | EUA | Europa |
|---|---|---|---|
| Identificação | CNPJ / CPF | EIN (empresa), estado de registro | VAT ID / número de registro (por país) |
| Tipos de empresa | MEI, ME, EPP, Ltda, S/A | Sole proprietorship, LLC, C-Corp, S-Corp | GmbH, SARL/SAS, S.L., Ltd, B.V. etc. |
| Enriquecimento automático | Consulta de CNPJ (CNAE, porte, endereço) | Registro estadual / bases comerciais | VIES (validação de VAT) e registros nacionais |
| Privacidade | **LGPD** | **CCPA/CPRA** e leis estaduais | **GDPR** |
| Impostos na fatura | NFS-e (ISS) | Sales tax por estado | IVA/VAT, reverse charge B2B, OSS |
| Pagamentos | PIX, Pix Automático, boleto, cartão | Cartão, ACH | Cartão, SEPA Direct Debit |
| Região de dados | Brasil (São Paulo) | EUA | **UE** (ex.: Frankfurt/Irlanda) |

- A organização escolhe país, moeda e região de dados no cadastro (pré-preenchidos pelo locale e pelo domínio); uma **Enterprise** pode ter
  organizações em países diferentes (ex.: Brasil, México, Espanha), cada uma com suas regras.
- **Validação e enriquecimento por país** atrás de adaptadores (mesmo padrão dos fornecedores).
- **Documentos legais por região**: termos de uso, política de privacidade, DPA (GDPR, incluindo cláusulas contratuais padrão para
  transferências internacionais), aviso de cookies.
- **Residência de dados**: dados da organização ficam na região escolhida; a UE só processa na UE quando a política exigir.

### Contexto da empresa por país

O Modelo Canônico ([07](07-contexto-empresarial.md)) já é neutro de país; os **Context Packs** cobrem sistemas de cada mercado:

| Mercado | ERPs / contabilidade | CRMs e outros |
|---|---|---|
| Brasil | Omie, Bling, Conta Azul, Tiny, TOTVS, Sankhya, Senior | RD Station, HubSpot, Pipedrive |
| EUA | QuickBooks, NetSuite, Sage Intacct, Microsoft Dynamics | Salesforce, HubSpot, Zoho |
| Europa | Xero, SAP Business One, Sage, Odoo, Holded, DATEV (exportação) | Salesforce, HubSpot, Pipedrive |

Packs adaptam o processo ao país: o Pack de cobrança usa PIX e boleto no Brasil, ACH/cartão nos EUA e SEPA na Europa, e os textos
legais de cobrança e privacidade seguem a lei local.

## Multimoeda

### No billing do WWA+
> **Decisão de 29/11/2026:** os planos são lançados **em dólar** (Free + pagos). A estrutura multimoeda fica pronta no modelo de dados e no
> billing para ligar BRL e EUR depois, sem mudança de schema.
- **Créditos são uma unidade neutra**; cada plano e pacote de créditos tem **preço próprio por moeda** (BRL, USD, EUR no início),
  definido no backoffice, não uma conversão automática.
- A conta de cobrança tem uma moeda; Enterprises podem ter organizações faturadas em moedas diferentes ou consolidadas numa só.
- Impostos calculados por país (NFS-e no Brasil, sales tax nos EUA, VAT na UE) por adaptadores; o orquestrador de pagamentos (ADR 024)
  escolhe o provedor por moeda e método (ex.: PIX no Asaas, SEPA e cartão em EUR no Stripe).
- Parceiros white-label definem preços nas moedas dos seus mercados.

### Nos dados de negócio
- Todo valor monetário é guardado como **valor em unidades mínimas + código de moeda (ISO 4217)**; nunca número solto.
- Conversões usam **taxa de câmbio com data e fonte registradas**; relatórios consolidados (ex.: Enterprise com operações em BRL e EUR)
  mostram a moeda de referência e a taxa usada.
- Agentes formatam valores na moeda e no locale do cliente final e nunca convertem sem dizer a taxa.

## Regras para todo o código

1. Nenhum texto visível fora dos catálogos de pt-BR, en e es.
2. Nenhum formato de data, número, moeda, telefone ou endereço fixo no código.
3. Nenhum campo de país fixo (ex.: `cnpj` como coluna obrigatória): identificadores fiscais são `tax_id` + `tax_id_type` + `country`.
4. Todo valor monetário tem moeda; todo horário tem fuso.
5. Toda regra legal ou fiscal fica num adaptador por país, nunca espalhada em `if (country === …)`.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | UI e agentes em pt-BR, en e es; modelo de organização por país (BR, US, UE); créditos com preço em BRL, USD e EUR; valores com moeda em todo o modelo; regiões de dados Brasil e EUA; termos e privacidade por região |
| **v0.2** | Região de dados na UE; VAT/OSS e sales tax automatizados; SEPA e ACH; Context Packs QuickBooks e Xero; Packs adaptados por país |
| **v1** | Mais idiomas e moedas sob demanda; NetSuite, SAP B1, Odoo; parceiros white-label por país |

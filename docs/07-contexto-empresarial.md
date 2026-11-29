# 07 · Camada de Contexto da Empresa (o grande diferencial)

> Um agente genérico responde perguntas. Um agente do WWA+ **opera a empresa**: sabe quem é o cliente, o que ele comprou,
> quanto deve, o que tem em estoque, qual é a política de troca e quem aprova um desconto. Isso só acontece se o agente estiver
> ligado aos dados reais da empresa, e a conexão precisa ser **quase sem fricção**.

## O problema real

Os dados de uma empresa brasileira típica estão espalhados e protegidos:

| Onde está | Exemplos | Fricção típica |
|---|---|---|
| ERP em nuvem | Omie, Bling, Conta Azul, Tiny, TOTVS Cloud, SAP Business One Cloud | API com chave/OAuth, limites de requisição, modelos de dados próprios |
| ERP on-premise | TOTVS Protheus/RM/Datasul, Sankhya, Senior, SAP B1, ERPs próprios | Banco (SQL Server/Oracle) atrás do firewall, ninguém quer abrir porta |
| Bancos de dados | SQL Server, PostgreSQL, MySQL, Oracle, Firebird | Credenciais, schemas com nomes crípticos (`SA1010`, `TGFCAB`), sem documentação |
| CRMs e SaaS | HubSpot, RD Station, Pipedrive, Salesforce, Zendesk | OAuth, campos customizados |
| Arquivos | Planilhas, Drive, SharePoint, pastas de rede | Sem estrutura, desatualizados |
| Sistemas sem API | Portais de bancos, prefeituras, sistemas legados web | Só via tela |
| Conhecimento tácito | Regras de negócio, exceções, "como a gente faz aqui" | Está na cabeça das pessoas |

E as perguntas do cliente são sempre as mesmas: **"Precisa abrir o firewall? Vocês vão ver meus dados? E se o agente apagar algo?
Quanto tempo de TI isso consome?"**

## A solução em quatro camadas

```
┌────────────────────────────────────────────────────────────────────────────┐
│ 4. AÇÃO        Skills tipadas geradas do contexto: consultar_pedido,        │
│                segunda_via_boleto, reservar_estoque, criar_pedido...        │
│                Leitura livre · escrita via API do sistema + políticas       │
├────────────────────────────────────────────────────────────────────────────┤
│ 3. CONTEXTO    Cérebro da Empresa: perfil, modelo semântico (entidades,     │
│                métricas, glossário, regras), conhecimento (RAG), memória,   │
│                eventos                                                      │
├────────────────────────────────────────────────────────────────────────────┤
│ 2. ENTENDIMENTO Auto-descoberta: introspecção de schema, impressão digital  │
│                do ERP, mapeamento para o Modelo Canônico, confirmação humana│
├────────────────────────────────────────────────────────────────────────────┤
│ 1. CONEXÃO     OAuth 1 clique · WWA Connector (on-prem, só saída) ·         │
│                usuário somente leitura · arquivos/e-mail · MCP · navegador  │
└────────────────────────────────────────────────────────────────────────────┘
       Governança atravessando tudo: permissões, mascaramento, auditoria, residência
```

---

## Camada 1 · Conexão: escada de fricção

Sempre oferecer o caminho **de menor fricção disponível** para cada sistema. O wizard escolhe sozinho a partir de "qual é o seu ERP?".

| Degrau | Como conecta | Quando usar | Esforço do cliente |
|---|---|---|---|
| 0 | **Arquivo, planilha ou e-mail encaminhado** | Começar hoje, sem integração | Arrastar um arquivo |
| 1 | **OAuth / chave de API em 1 clique** (conectores nativos e agregadores) | ERPs e SaaS em nuvem | 1 clique + login |
| 2 | **WWA Connector** (agente local, conexão só de saída) | ERP/banco on-premise, rede interna | Instalar 1 comando ou abrir o app desktop |
| 3 | **Usuário somente leitura** no banco, com script gerado pelo wizard | Banco exposto ou acessível via Connector | TI roda 1 script SQL |
| 4 | **MCP server do cliente** | Empresas que já expõem seus sistemas via MCP | Colar uma URL |
| 5 | **Agente de navegador** (computer use) com takeover humano | Sistemas sem API nem banco acessível | Fazer login uma vez |

### WWA Connector (peça-chave)

Um binário pequeno (ou container) que roda **dentro da rede do cliente** e faz a ponte com a cloud do WWA+:

- **Conexão só de saída** (túnel TLS/mTLS iniciado pelo Connector): **não precisa abrir porta no firewall**, nem VPN.
- Instalação em **um comando** (`curl … | sh`, instalador Windows, `docker run`) com um token de pareamento de uso único,
  ou **o próprio app desktop vira o Connector** (para PMEs sem TI: "deixe este computador ligado").
- Drivers locais: SQL Server, PostgreSQL, MySQL/MariaDB, Oracle, Firebird, ODBC; pastas de rede/SMB; APIs internas HTTP.
- **Executa as consultas localmente** e devolve só o resultado necessário, já filtrado e mascarado. Credenciais do banco
  **ficam no Connector** (cofre local), nunca vão para a cloud.
- Cache local opcional com **DuckDB** para consultas analíticas pesadas sem carregar o banco de produção.
- Modo **somente leitura por padrão**; escrita direta no banco é desabilitada (ver Camada 4).
- Alta disponibilidade (2+ instâncias), auto-update assinado, telemetria de saúde no painel e no backoffice.
- Inspirado nos padrões de gateway on-prem (Power BI Gateway, Cloudflare Tunnel) e no relay criptografado do Codync.

> **Atalho para quem usa a Uniq:** com a conta Uniq conectada, o **Context Pack Uniq** já traz contatos, negócios, produtos, pedidos,
> cobranças, tickets, agenda e conversas mapeados para o Modelo Canônico, sem conectar ERP ([16](16-conta-uniq-conectada.md)).

## Camada 2 · Entendimento: de `SA1010` para "Clientes" em minutos

Conectar não basta: o agente precisa **entender** os dados. Isso costuma levar semanas de consultoria; o WWA+ automatiza:

1. **Introspecção**: tabelas, colunas, tipos, chaves, índices, volumes, amostras (com PII mascarada já na coleta).
2. **Impressão digital do ERP**: reconhece schemas conhecidos (Protheus `SA1/SB1/SC5/SE1`, Sankhya `TGFCAB/TGFPAR`, SAP B1 `OCRD/ORDR/OINV`…)
   e aplica o **Context Pack** do ERP: mapeamento pronto, testado e versionado.
3. **Mapeamento assistido por IA** para o que não é conhecido: um modelo propõe "esta tabela parece Pedidos, esta coluna parece o status",
   com nível de confiança.
4. **Confirmação humana em linguagem de negócio**:
   > "Encontramos **12.430 clientes**, **3.211 produtos** e **R$ 1,2 mi a receber** (412 títulos vencidos).
   > Faturamento é a soma das notas emitidas sem devolução? ✅ Sim · ✏️ Ajustar"
5. **Testes de sanidade** automáticos (contagens, totais batendo com relatórios conhecidos) antes de liberar para os agentes.

### Modelo Canônico de Negócios WWA

Um vocabulário único e versionado que todos os packs e agentes usam, independente do ERP:

| Domínio | Entidades canônicas |
|---|---|
| Comercial | Cliente, Contato, Oportunidade, Pedido, Item de pedido, Orçamento, Tabela de preço, Vendedor |
| Produto | Produto, Variação, Estoque (por local), Categoria, Fornecedor |
| Financeiro | Título a receber, Título a pagar, Pagamento, Boleto/PIX, Centro de custo |
| Fiscal | Nota fiscal (NF-e/NFS-e), Devolução |
| Logística | Entrega, Rastreio, Transportadora |
| Serviço | Chamado, Contrato, Agendamento, Ordem de serviço |
| Pessoas | Colaborador, Departamento, Cargo (com mascaramento forte por padrão) |

- Todo valor monetário no Modelo Canônico é **valor + moeda (ISO 4217)**; identificadores fiscais são `tax_id` + tipo + país; Context Packs
  cobrem ERPs do Brasil, dos EUA e da Europa (ver [14](14-global-idiomas-paises-moedas.md)).

**Por que isso importa:** o Pack "Cobrança amigável" é escrito uma vez contra `TituloAReceber` e funciona igual em Omie, Protheus ou
num banco próprio. **Packs × Context Packs** é o efeito multiplicador do produto: cada ERP novo mapeado destrava todos os packs.

## Camada 3 · Contexto: o Cérebro da Empresa

Cada organização tem um **Cérebro** que alimenta todos os agentes, com cinco fontes:

| Fonte | O que é | Como os agentes usam |
|---|---|---|
| **Perfil da empresa** | Gerado do site, CNPJ (CNAE, porte, endereço), documentos e dados: o que vende, para quem, tom, políticas, horários, diferenciais | Injetado no contexto de todo agente; editável pelo cliente |
| **Modelo semântico** | Entidades canônicas mapeadas, **métricas** com definição única ("ticket médio", "inadimplência"), glossário da empresa ("PA" = pronta-entrega), regras ("desconto máximo 10% sem gerente") | Consultas estruturadas governadas, nunca SQL livre por padrão |
| **Conhecimento** | Documentos, políticas, manuais, FAQs (RAG com citações) | Respostas fundamentadas |
| **Memória** | Fatos aprendidos nas conversas (preferências do cliente final, exceções combinadas), com revisão | Personalização e continuidade |
| **Eventos** | Mudanças nos sistemas: novo pedido, título venceu, estoque abaixo do mínimo (CDC, webhooks ou polling incremental) | Gatilhos de rotinas e fluxos |

**Wiki viva** ([24](24-cerebro-wiki-viva.md)): o Cérebro também é mantido como markdown (raw/wiki/projects), uma página por entidade com
recibos de cada fato, legível por pessoas e exportável.

**Guias de acesso a dados** ([24](24-cerebro-wiki-viva.md#fábrica-de-conhecimento-o-trabalho-revela-o-que-falta)): o Cérebro guarda onde cada dado mora e como consultá-lo; quando um agente percebe uma mudança de esquema, ele sinaliza e o Curador atualiza o guia.

**Frescor por entidade:** consulta **ao vivo** para dados transacionais (status do pedido, saldo), **réplica/cache incremental** para
análises (histórico de vendas), com o frescor exibido na resposta quando relevante ("dados de 5 minutos atrás").

## Camada 4 · Ação: skills geradas do contexto

- A partir do modelo semântico, o WWA+ **gera skills tipadas** automaticamente: `buscar_cliente(cpf_cnpj)`, `status_pedido(numero)`,
  `consultar_estoque(produto, local)`, `segunda_via(titulo)`, `listar_titulos_vencidos(cliente)`.
- **Leitura**: livre dentro das permissões do agente.
- **Escrita**: sempre pela **API oficial do sistema** (ou fluxo de navegador auditado), **nunca escrita direta no banco**;
  passa por políticas de ação e aprovação (`criar_pedido`, `dar_desconto`, `baixar_titulo`).
- **Modo analista** (opcional, por permissão): o agente gera SQL **somente leitura** validado por parser (tabelas permitidas, `LIMIT`,
  timeout, custo máximo), executado em réplica ou no cache, nunca direto na produção.

## Governança atravessando tudo

| Controle | Como |
|---|---|
| Menor privilégio | Usuário de banco somente leitura; o agente só vê entidades/colunas permitidas ao seu escopo (organização, departamento, time) |
| Mascaramento | CPF, salários, dados de saúde mascarados por padrão (configurável por coluna e por papel) |
| Filtro por linha | "O vendedor só vê os próprios clientes", "a filial só vê seus pedidos", herdado do usuário ou do agente |
| Dados ficam onde estão | Com o Connector, credenciais e dados brutos ficam na rede do cliente; a cloud recebe só o resultado da consulta |
| Sem retenção | Modo opcional em que resultados de consultas não são persistidos nos traces |
| Auditoria | Toda consulta e ação registrada: quem pediu, qual agente, quais dados, qual resultado |
| LGPD | Base legal por fonte, retenção, atendimento a titulares (exportar/excluir), DPA |

## Onboarding de contexto: "Conecte sua empresa em 3 passos"

Meta: **contexto útil em menos de 30 minutos, sem envolver TI na maioria dos casos.**

1. **Quem é você?** Site + CNPJ → perfil da empresa gerado (segmento, produtos, tom, horários). O cliente revisa.
2. **Onde estão seus dados?** "Qual é o seu ERP?" (lista com logos) →
   - nuvem: OAuth/chave em 1 clique;
   - on-premise: "instale o Connector neste computador ou mande este link para sua TI" (1 comando);
   - nenhum: subir planilhas de clientes/produtos ou encaminhar e-mails.
   Em paralelo: conectar Drive/SharePoint para conhecimento.
3. **Confirme o que encontramos.** Resumo em linguagem de negócio + perguntas de confirmação das métricas principais.
   Pronto: os agentes passam a responder "qual o status do pedido 4521?" e "quais clientes estão com boleto vencido?".

Para implantadores WWA e parceiros, o mesmo fluxo existe na CLI (`wwa connect`, `wwa context discover`, `wwa context test`) e o
mapeamento fica versionado como código.

## Arquitetura da camada

```
 Rede do cliente                                   │  Cloud WWA+ (ou self-host)
                                                   │
 ┌──────────┐  ┌───────────┐  ┌────────┐           │  ┌──────────────────┐   ┌───────────────┐
 │ ERP/DB   │  │ Pastas/SMB│  │ APIs   │           │  │ Context Service  │◄──┤ Agent Runtime │
 │ (SQL Srv,│  │           │  │internas│           │  │ - modelo semânt. │   │ skills geradas│
 │ Oracle..)│  └─────┬─────┘  └───┬────┘           │  │ - query planner  │   └───────────────┘
 └────┬─────┘        │            │                │  │ - políticas/mask │
      │      ┌───────▼────────────▼──────┐  túnel  │  │ - eventos (CDC)  │   ┌───────────────┐
      └─────►│ WWA Connector             │═══TLS═══╪═►│ - perfil/memória │◄──┤ Conectores    │◄─ ERPs/SaaS
             │ drivers · cofre local ·   │  saída  │  └────────┬─────────┘   │ nuvem (OAuth) │   em nuvem
             │ execução local · DuckDB   │  apenas │           │             └───────────────┘
             └───────────────────────────┘         │     Postgres (modelo, auditoria) · pgvector (RAG)
```

- **Context Service** (`apps/context` ou módulo da API): guarda o modelo semântico por organização, planeja consultas
  (entidade canônica → SQL do dialeto ou chamada de API), aplica políticas e mascaramento, e expõe as skills ao runtime.
- **Modelo semântico** em formato próprio (YAML/JSON versionado, editável na UI e como código), compilado para SQL por dialeto.
  Avaliar no spike usar **Cube** (open source) como motor semântico em vez de construir o compilador.
- **Context Packs**: pacotes versionados com mapeamento de um ERP para o Modelo Canônico + testes de sanidade + skills de escrita via API.
- **WWA Connector**: TypeScript compilado em binário único (consistente com a CLI), com drivers Node para os bancos; Go é a
  alternativa se tamanho/consumo do binário ou drivers (Oracle/Firebird) virarem problema.

## Por que isso é defensável

1. **Context Packs de ERPs brasileiros** são trabalho acumulado: cada um destrava todos os packs para uma base inteira de empresas.
2. A **experiência da WWA em implantação** vira produto: os mapeamentos de cada projeto viram Context Packs reutilizáveis.
3. **Sem abrir firewall e sem os dados saírem da empresa** remove a maior objeção de compra de mid-market e enterprise.
4. Builders genéricos (n8n, Dify) deixam esse trabalho para o cliente; suítes big tech só conhecem os próprios sistemas; plataformas
   de mensageria param no CRM.

## Riscos e respostas

| Risco | Resposta |
|---|---|
| Consulta pesada derruba o ERP de produção | Timeouts, limites de custo, réplica/cache DuckDB, janela de horário para cargas |
| Mapeamento errado gera resposta errada | Confirmação humana, testes de sanidade, métricas com definição única, citação da fonte na resposta |
| Agente expõe dado sensível | Mascaramento por padrão, filtro por linha, permissões por escopo, auditoria, guardrails de PII |
| Escrita indevida | Sem escrita direta no banco; escrita só via API + políticas de aprovação |
| Variedade de ERPs/versões | Priorizar por base instalada dos clientes WWA; mapeamento assistido para o resto |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Perfil da empresa (site + CNPJ), arquivos/planilhas, conectores nuvem (Omie, Bling, HubSpot, RD Station, Google), Modelo Canônico v1 (Comercial, Produto, Financeiro), skills geradas de leitura |
| **v0.2** | **WWA Connector** (SQL Server, PostgreSQL, MySQL), auto-descoberta + mapeamento assistido, Context Packs Protheus e Sankhya, eventos por polling, mascaramento e filtro por linha |
| **v1** | Oracle/Firebird, SAP B1, Conta Azul, TOTVS RM, CDC, cache DuckDB, modo analista, escrita via API com aprovação, app desktop como Connector |

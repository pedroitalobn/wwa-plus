# 06 · Fundação da plataforma (obrigatório no dia 1)

Estes requisitos **não são features do roadmap**: o produto nasce com eles. São a base sobre a qual
packs, canais e agentes são construídos, e mudar qualquer um depois custa uma reescrita.

| # | Fundação | Resumo |
|---|---|---|
| F1 | Multi-tenant hierárquico | Plataforma → Parceiro (white-label) → **Enterprise** → **Organizações** → **Workspaces** |
| F2 | Usuários, funções e roles | Usuário → **Funções** → **Roles** → permissões; funções e roles personalizáveis, com escopo |
| F3 | Times e departamentos | Usuário vê dentro do time, time dentro do departamento; times e departamentos recebem acesso a workspaces |
| F4 | Cobrança e consumo | Assinaturas com créditos, cobrança consolidada na Enterprise ou por organização, ledger, orçamentos, tarifas, recargas |
| F5 | API robusta com modo sandbox | API pública versionada, chaves com escopo, webhooks, idempotência, ambiente `test` isolado |
| F6 | Painel admin (backoffice) | App separado para o time interno, com funções e acessos próprios, auditado |
| F7 | White-label | Marca, domínio, e-mail, planos e preços do parceiro; apps com marca no Enterprise |
| F8 | Personalização de agentes | Nome, avatar, estilo, tom, voz, idioma, saudação, por canal |
| F9 | Agnóstico de LLM | Qualquer provedor, gateway ou modelo self-hosted, por capacidades, com roteamento e fallback |

---

## F1 · Multi-tenant hierárquico

```
Plataforma (operador: WWA na cloud, ou o cliente no self-host)
└── Parceiro / Revenda                  ← tenant white-label (a própria WWA é o parceiro padrão)
    └── Enterprise (grupo empresarial)  ← políticas corporativas, SSO, cobrança consolidada
        └── Organização (N por Enterprise)   ← a empresa / CNPJ / marca / país: estrutura de pessoas e dados fiscais
            ├── Estrutura de pessoas: Departamentos → Times → Usuários   (F3)
            └── Workspace (N por Organização) ← onde o trabalho acontece: agentes, packs, canais,
                │                                conhecimento, inbox, integrações, contexto (doc 07)
                └── Ambiente live | test      ← partição de dados, chaves e créditos (F5)
```

| Nível | O que é | Exemplos | Vive aqui |
|---|---|---|---|
| **Enterprise** | O grupo ou a conta corporativa | "Grupo Alfa" | Políticas herdadas (modelos permitidos, região, retenção, SSO/2FA, guardrails mínimos), cobrança consolidada, relatórios do grupo, catálogo privado de agentes e packs |
| **Organização** | Uma empresa do grupo | "Alfa Varejo Ltda", "Alfa Logística", "Alfa México" | Usuários, departamentos, times, funções e roles customizados, dados fiscais, conta de cobrança (opcional), Connector e Cérebro da Empresa compartilhados pelos workspaces |
| **Workspace** | Um espaço de operação dentro da organização | "Atendimento Loja SP", "E-commerce", "Cobrança", "RH interno" | Agentes, packs, canais, inbox, conhecimento específico, integrações, orçamento de créditos, ambientes live/test |

- Uma PME é uma Enterprise com uma organização e um workspace; as camadas existem sempre no modelo de dados, mas a UI só
  mostra Enterprise e seletor de organização/workspace quando há mais de um.
- **Organizações não veem dados umas das outras**; workspaces da mesma organização compartilham a estrutura de pessoas e o
  contexto da empresa, mas recursos de um workspace só são vistos por quem tem acesso a ele.
- Compartilhamento é explícito: publicar um agente ou pack no catálogo da organização ou da Enterprise.

**Isolamento**
- Tabelas de negócio carregam `organization_id`, `workspace_id` e `environment` (`live`/`test`); `enterprise_id` e `partner_id` desnormalizados
  para políticas e relatórios.
- Filtro na aplicação + **Postgres RLS com `FORCE`**; a sessão de banco recebe organização, workspace, ambiente e os escopos do usuário.
- Modos de implantação (compartilhado, dedicado, self-host) usam o mesmo modelo; organizações de uma Enterprise podem estar em regiões diferentes.

## F2 · Usuários, funções e roles

```
Usuário ──tem──► Função(ões) ──agrupa──► Roles ──contém──► Permissões (recurso.ação)
   │                 │
   │                 └─ atribuída num escopo: Enterprise · Organização · Departamento · Time · Workspace
   └─ pertence a Times (que pertencem a Departamentos)
```

**Usuários**
- Identidade global (uma pessoa, um login) que pode estar em várias organizações e Enterprises.
- Convite por e-mail/link, status (convidado, ativo, suspenso), desligamento com transferência de posse dos recursos.
- Tipos: usuário interno, convidado externo (acesso a recursos específicos), **contas de serviço** (API/CI).
- Login com e-mail, Google, Microsoft e passkeys; 2FA obrigatório configurável; SSO/SCIM no Enterprise (SCIM sincroniza departamentos, times e funções).

**Permissões** (catálogo fixo, definido pela plataforma): formato `recurso.ação`, ex.: `agents.create`, `agents.publish`,
`conversations.read`, `conversations.takeover`, `knowledge.manage`, `context.query`, `billing.manage`, `credits.allocate`,
`users.invite`, `api_keys.manage`, `audit.read`.

**Roles** (conjuntos de permissões)
- **Roles de sistema** imutáveis: Owner, Admin, Builder, Operador, Analista, Viewer, Faturamento.
- **Roles customizados**: o cliente monta roles combinando permissões ("Aprovar descontos", "Publicar agentes").

**Funções** (o cargo da pessoa na empresa, que agrupa roles)
- Ex.: a função **"Supervisor de Atendimento"** agrupa os roles Operador + Aprovar descontos + Analista de relatórios;
  a função **"Gerente Financeiro"** agrupa Faturamento + Analista + Aprovar baixas.
- Funções de sistema como ponto de partida e **funções customizadas** criadas pelo cliente.
- Um usuário pode ter várias funções; mudar a função de uma pessoa ajusta todas as permissões de uma vez, e mudar os roles de uma função
  atualiza todos que a têm.
- Cada atribuição tem um **escopo** (Enterprise, organização, departamento, time ou workspace) e herda para baixo.

**Avaliação**
- Um único serviço no backend, `authz.can(usuário, permissão, recurso)`, usado por API, UI, CLI e agentes.
- Modelo relacional (estilo Zanzibar) no Postgres no MVP, com interface que permite migrar para OpenFGA/SpiceDB se a escala pedir.
- **Agentes também são sujeitos**: um agente age com as permissões do workspace e do escopo onde está instalado, nunca mais que isso;
  quando age em nome de um usuário, vale a interseção das permissões dos dois.
- **Agentes são membros** (doc [34](34-agentes-como-membros.md)): ficam no mesmo diretório das pessoas, com departamento, time, **função pelo
  mesmo sistema de funções e roles**, uma **pessoa responsável** obrigatória, gestor e "trabalha para".

## F3 · Times, departamentos e visibilidade

- **Departamentos** em árvore na organização (Comercial → Inside Sales, Field Sales); **times** dentro de departamentos;
  um usuário pode estar em vários times.
- **Regra de visibilidade padrão** (configurável por organização):
  - o **usuário** vê os próprios itens e os do **seu time** (conversas, tarefas, resultados, agentes do time);
  - o **líder do time** vê tudo do time; o **líder do departamento** vê todos os times do departamento e dos subdepartamentos;
  - funções com escopo de organização ou Enterprise veem acima disso, sempre por permissão explícita.
- **Acesso a workspaces**: usuários, times ou departamentos inteiros recebem acesso a um workspace com uma função
  (ex.: o time "Atendimento SP" entra no workspace "Atendimento Loja SP" como Operador).
- **Posse de recursos**: filas de inbox, fontes de conhecimento e integrações têm um time ou departamento dono; visibilidade e permissões
  seguem a posse. **Agentes não são só posse**: são membros do time, ao lado das pessoas, com responsável humano (doc [34](34-agentes-como-membros.md)).
- Times e departamentos listam **pessoas e agentes lado a lado**; o líder do time é sempre uma pessoa.
- Filas de atendimento e distribuição por time; horários e SLAs por time; **orçamento de créditos** por departamento/time (F4).
- Relatórios e ROI quebrados por organização, workspace, departamento, time e usuário.
- **Compartilhamento em equipe** (doc 19): sessões, agentes, skills, Runs, constituições e entregáveis são compartilhados pelos mesmos escopos
  de time e departamento; o padrão é o time ver o trabalho do time, e ir além disso é explícito.

## F4 · Cobrança e consumo (créditos dentro de assinaturas)

> **Decisão de 29/11/2026:** planos **Free + pagos em USD**; o custo de modelo é do cliente (conta própria); créditos cobrem consumo da
> plataforma (WWA+ Cloud, Tool Gateway) e o gateway de modelos com créditos é opcional.

**O plano sempre pertence a um usuário**
- Toda assinatura tem um **usuário titular** (dono do plano), responsável legal e financeiro. O plano do titular cobre as Enterprises,
  organizações e workspaces que ele possui; não existe assinatura "órfã".
- O titular pode **transferir** o plano para outro usuário (ex.: troca do responsável financeiro), com confirmação dos dois lados.
- Um usuário pode ser titular de mais de um plano (ex.: uma agência com planos separados por cliente) e pode também usar
  workspaces de terceiros sem ter plano próprio.
- Usuários titulares podem delegar a gestão a membros com a role Faturamento, sem perder a titularidade.

**Conta de cobrança**
- A **conta de cobrança** (billing account) pode ficar em dois lugares, escolhidos pela Enterprise:
  - **Consolidada na Enterprise**: uma assinatura, uma fatura e um **pool de créditos** compartilhado; o admin corporativo distribui
    cotas para cada organização (rígidas ou flexíveis) e vê o consumo por organização, centro de custo e CNPJ.
  - **Por organização**: cada organização tem assinatura, carteira e fatura próprias (útil para filiais com CNPJ e orçamento independentes);
    a Enterprise ainda vê o consolidado.
- Dados fiscais por conta de cobrança (razão social, CNPJ, endereço, e-mail financeiro), centro de custo e PO para Enterprise.

**Conceitos**
- **Plano**: preço recorrente + créditos inclusos por ciclo + limites (assentos, organizações, agentes, canais, ambientes) + features (entitlements).
- **Carteira** da conta de cobrança com saldos por origem: créditos do plano (expiram no ciclo), recargas avulsas (validade maior), créditos promocionais e
  concessões do backoffice.
- **Ledger imutável** (dupla entrada): toda movimentação é um lançamento (concessão, alocação, reserva, consumo, estorno, expiração, ajuste).
- **Tabela de tarifas** versionada: quantos créditos custa cada unidade (tokens por modelo, mensagem por canal, minuto de voz,
  execução de skill, página indexada, armazenamento). Mantida no backoffice; parceiros white-label aplicam markup próprio.
- **Orçamentos em cascata**: conta de cobrança → organização → workspace → departamento/time → agente, cada nível com limite rígido ou alerta.

**Fluxo de consumo**
1. Antes da execução: **reserva** estimada (hold) no orçamento mais específico e em todos os níveis acima; sem saldo, aplica a política.
2. Durante: eventos de uso idempotentes (tokens, mensagens, chamadas).
3. Depois: **liquidação** pelo custo real e liberação do excedente reservado.

**Políticas ao esgotar** (por conta ou organização): bloquear, recarga automática, permitir excedente faturado, ou degradar para modelo mais barato.
Alertas em 50/80/100%; dashboard de consumo por organização, agente, modelo, canal, departamento e time; exportação CSV/API para o financeiro.

**Multimoeda:** créditos são unidade neutra com **preço próprio por moeda** (BRL, USD, EUR); conta de cobrança com moeda; impostos por país
(NFS-e, sales tax, VAT) em adaptadores. Ver [14](14-global-idiomas-paises-moedas.md).

**Pagamentos (multi-provedor):** assinaturas, faturas e créditos são nossos; os provedores só processam a cobrança. Vários provedores ao mesmo tempo
(Stripe, Asaas, Pagar.me, Mercado Pago, Efí…), com **roteamento por regra** (método, moeda, parceiro), **failover** e **troca de provedor** sem migrar
assinaturas. PIX, **Pix Automático** (recorrência), boleto e cartão; faturamento por fatura/boleto com prazo para Enterprise. Ver ADR 024. Upgrade/downgrade com pró-rata, cupons, trial com créditos, notas fiscais (NFS-e) via integração.

**Crescimento direto:** cupons, indicação com recompensa em créditos e códigos de crédito para clientes diretos, sem conflito com o canal
de parceiros white-label.

## F5 · API robusta com modo sandbox

**API pública**
- REST + **OpenAPI 3.1** gerado dos mesmos contratos usados pelos apps (paridade: tudo que a UI faz, a API faz).
- **Versionamento por data** (header `WWA-Version: 2026-12-01`), changelog e janela de depreciação.
- Autenticação: chaves de API com **escopo de permissões e ambiente** (`wwa_live_…`, `wwa_test_…`), OAuth 2.0 (client credentials e
  authorization code para apps de parceiros), contas de serviço.
- **Idempotency-Key** em toda escrita; paginação por cursor; filtros e expansão consistentes; erros padronizados (RFC 9457).
- Rate limit por plano e por chave, com headers de cota.
- **Webhooks**: catálogo de eventos, assinatura HMAC, retries com backoff, replay manual, logs de entrega no painel.
- **Streaming** (SSE) para respostas de agentes; **servidor MCP** do WWA+ desde o v0 para outros agentes controlarem agentes e a plataforma (doc [29](29-servidor-mcp.md)).
- **API de tarefas de agente compatível com o UHP** (ADR 078): `POST /v1/responses` no formato da OpenAI Responses API, com o agente ou
  harness em `metadata` (`agent_id` ou `harness_id`), SSE, `previous_response_id` para continuar, arquivos de entrada e artefatos de saída,
  cancelamento e falhas tipadas; `GET /v1/harnesses` e `GET /v1/agents` para descoberta. SDKs e componentes que já falam Responses
  funcionam sem mudança. Idempotência de tarefa: mesma chave devolve a primeira execução (espera se estiver rodando), corpo diferente dá `409`.
- **Trace W3C** (`traceparent`, `tracestate`) propagado até as chamadas de modelo e ferramentas; valor inválido é descartado, nunca recusado.
- **Valores exatos fora do prompt**: tokens, ids e hashes entram como arquivo ou referência de ambiente (`$headers.X-Nome`, `cofre:nome`);
  o que chega por referência é mascarado em tudo que sai do sandbox (resposta, stream, trace, logs). O token entregue ao agente é de
  escopo mínimo e curta duração, porque mascarar protege o registro, não impede o agente de usar o valor.
- SDKs gerados (TypeScript, Python), coleção Postman, docs interativas, logs de requisição por chave no painel.

**Modo sandbox (ambiente `test`)**
- Cada workspace tem os ambientes `live` e `test`, alternados por um seletor na UI e pela chave usada na API.
- Dados, conversas, contatos, webhooks e execuções do `test` ficam **isolados** do `live`.
- **Créditos de teste** gratuitos (com teto) e nenhuma cobrança real; opção de **modelo simulado** (respostas determinísticas, custo zero).
- **Canais simulados**: simulador de WhatsApp/webchat/e-mail no navegador para testar sem número real.
- Integrações em modo teste (credenciais de sandbox dos fornecedores quando existirem).
- **Promoção test → live** de agentes, fluxos e packs com diff e aprovação.

## F6 · Painel admin (backoffice)

App separado (`apps/admin`), em domínio próprio, para o **time interno do operador da plataforma** (WWA ou parceiro, no seu escopo).

**Acesso**
- Realm de autenticação separado dos clientes, passkey/2FA obrigatório, IP allowlist opcional.
- **Funções de staff personalizáveis** com o mesmo motor de permissões (F2): Super Admin, Suporte N1/N2, Customer Success, Financeiro,
  Engenharia/SRE, Comercial, Moderação de marketplace.
- **Elevação just-in-time** para ações sensíveis (com motivo e expiração) e trilha de auditoria de toda ação de staff.
- **Impersonação** ("ver como cliente"): somente leitura por padrão, com motivo, tempo limitado, aviso visível ao cliente e registro em auditoria.

**Módulos**
- Tenants: Enterprises, organizações e workspaces, titulares dos planos, status (ativo, trial, inadimplente, suspenso), plano, limites, entitlements, feature flags, notas internas.
- Faturamento: assinaturas, faturas, reembolsos, cupons, **concessão/ajuste de créditos** (com motivo), inadimplência.
- Catálogos: planos e preços, **tabela de tarifas de créditos**, **catálogo de modelos** (custos, disponibilidade, regiões), packs oficiais.
- Parceiros white-label: cadastro, marca, domínios, preços de atacado, repasses.
- Operação: saúde de canais (números WhatsApp, qualidade), filas, execuções com erro, incidentes, anúncios para clientes.
- Analytics de negócio: MRR, consumo, margem por modelo/tenant, churn, uso por feature.
- Risco: abuso, fraude, spam em canais, moderação de conteúdo e de skills do marketplace.
- Auditoria global e exportações.

> Distinto do **painel de administração do cliente** (admin da Enterprise/organização), que gerencia usuários, funções, roles,
> departamentos, times, workspaces, carteira e marca do próprio cliente.

## F7 · White-label

**Nível parceiro (revenda)**
- Marca: nome do produto, logo, favicon, cores e tipografia (design tokens aplicados em runtime), tela de login própria.
- **Domínio próprio** (`ia.parceiro.com.br`) com CNAME e TLS automático; e-mails transacionais com domínio do parceiro (SPF/DKIM) e templates editáveis.
- Remoção do "powered by", termos de uso e política de privacidade próprios, links de suporte próprios.
- Planos e preços próprios para os clientes do parceiro, sobre o preço de atacado da WWA; markup de créditos.
- Backoffice do parceiro: uma visão de F6 restrita aos workspaces dele.

**Nível organização/workspace**
- Webchat, páginas públicas, e-mails e portal do cliente final com a marca da empresa (inclusive no plano não-parceiro, com limites).

**Apps nativos**
- **Padrão**: o app WWA+ (desktop e mobile) aplica a marca do parceiro dinamicamente após o login ou via link do domínio.
- **Enterprise**: pipeline de **build por marca** (perfis do EAS Build e configs do electron-builder com ícone, nome, bundle id e
  cores do parceiro) publicando nas contas de loja do próprio parceiro.

## F8 · Personalização de agentes

- **Identidade**: nome, avatar (upload ou gerado por IA), cor, cargo/função ("Ana, consultora de vendas"), assinatura.
- **Estilo**: tom de voz (formal, próximo, técnico…), uso de emojis, tamanho das respostas, idioma(s) e regionalismo, presets de personalidade.
- **Comportamento**: saudação, mensagem fora do horário, horários de atendimento, frases proibidas, quando transferir.
- **Voz**: voz de TTS (gênero, sotaque, velocidade) para ligações e áudios de WhatsApp, pelo motor de fala próprio ou pela conta conectada (doc [40](40-voz-e-motor-de-fala.md)).
- **Por canal**: perfil diferente por canal quando fizer sentido (ex.: nome de exibição e foto do perfil comercial no WhatsApp).
- Preview ao vivo no playground e versionamento junto com o agente; packs definem padrões e o cliente sobrescreve.

## F9 · Agnóstico de LLM (todos os modelos e gateways)

**Tipos de provedor suportados** (cada um é um adaptador da família `models`)
| Tipo | Exemplos |
|---|---|
| Provedores diretos | Anthropic, OpenAI, Google (Gemini API e Vertex AI), Mistral, Cohere, xAI, DeepSeek, Qwen/Alibaba, Groq, Together, Fireworks, Maritaca (PT-BR) |
| Nuvens | Azure OpenAI / Azure AI Foundry, AWS Bedrock, Google Vertex AI, Oracle/IBM quando houver demanda |
| Gateways | OpenRouter, LiteLLM Proxy, Portkey, Vercel AI Gateway, Cloudflare AI Gateway, Kong AI Gateway |
| Self-hosted / local | Ollama, vLLM, llama.cpp, LM Studio, TGI, NVIDIA NIM |
| Genéricos | **Qualquer endpoint compatível com OpenAI** ou com a API da Anthropic, com URL base e headers configuráveis |

| Runtimes de agente externos | Agentes que já existem no cliente, via **Agent Client Protocol (ACP)**: Claude Code, Codex, Gemini CLI e outros; runtimes gerenciados (Claude Managed Agents, Vertex Agent Engine) como drivers remotos |

**Modalidades**: chat/texto, visão, raciocínio, tool calling, saída estruturada, embeddings, rerank, STT, TTS, voz em tempo real, geração de imagem.

**Como funciona**
- **Catálogo de modelos** com capacidades declaradas (contexto, tools, visão, JSON, raciocínio, streaming, região) e preço; o runtime
  escolhe e degrada **por capacidade**, nunca por nome de fornecedor.
- **Formato interno normalizado** de mensagens, tools e eventos de streaming; tradução só dentro dos adaptadores.
- **Roteamento**: por agente (primário + cadeia de fallback), por política (custo, latência, qualidade) e por tarefa
  (modelo pequeno para classificar e revisar ações, modelo grande para raciocinar).
- **BYOK** por workspace ou parceiro, chaves gerenciadas da plataforma, ou ambos; restrição de modelos/regiões pelo admin do workspace
  (ex.: "só modelos com dados no Brasil").
- Custos medidos por chamada alimentam o ledger de créditos (F4).
- **Interruptores do provedor** (doc 22): catálogo dos padrões de cada provedor/modelo (filtros, nível de raciocínio, esforço, fallback,
  regras de aprovação), definidos deliberadamente por organização; o gateway registra o **modelo que de fato respondeu** e o esforço usado.
- **Modelos abertos com adaptadores**: o gateway serve modelos abertos com **vários adaptadores LoRA por requisição** (um por cliente ou Pack),
  para os adaptadores de harness do doc 18.
- **Tool Gateway** (inspirado no Nous Portal do Hermes): busca web, geração de imagem, TTS/STT e navegador na nuvem pelos mesmos créditos,
  sem o cliente juntar chaves de cada serviço; BYOK por ferramenta continua possível.
- **Cache de prompt intocável**: o runtime não altera prompt de sistema, ferramentas ou memórias no meio de uma conversa (só a compactação);
  mudanças valem na próxima sessão. Reduz o custo por conversa e, portanto, o consumo de créditos.
- Testes de conformidade por adaptador com emulador de modelo offline.

---

## Impacto no roadmap

Todas as fundações F1–F9 entram no **MVP**, mesmo que algumas em versão enxuta:

| Fundação | MVP | Depois |
|---|---|---|
| F1 Multi-tenant | Parceiro padrão + Enterprise + organizações + workspaces + ambientes | Cloud dedicada, self-host, organizações em regiões diferentes |
| F2 Usuários, funções e roles | Funções e roles de sistema + **customizados** + escopos | SSO/SCIM, ABAC |
| F3 Times e departamentos | Árvore, visibilidade time/departamento, acesso a workspaces, posse, filas, orçamentos | Relatórios avançados |
| F4 Cobrança e consumo | Planos, cobrança consolidada ou por organização, pool e cotas, ledger, tarifas, recargas, políticas | Excedente faturado, fatura com prazo, NFS-e automática |
| F5 API + sandbox | REST/OpenAPI, chaves com escopo, webhooks, ambiente `test`, simulador de webchat/WhatsApp | OAuth para apps de terceiros, SDK Python |
| F6 Backoffice | Tenants, créditos, planos, tarifas, modelos, impersonação auditada, funções de staff | Risco/fraude, analytics avançado |
| F7 White-label | Marca, domínio, e-mail, planos do parceiro, marca dinâmica nos apps | Build por marca nas lojas |
| F8 Personalização | Identidade, estilo, comportamento | Voz, avatar gerado por IA |
| F9 Agnóstico de LLM | Diretos principais + gateways + OpenAI-compatible + Ollama/vLLM | Voz em tempo real multi-provedor |

# 01 · Visão de produto

## O problema

A WWA implanta agentes de IA em empresas. Em cada projeto o trabalho pesado se repete:

- **Infra**: escolher modelo, hospedar, filas, retries, logs, custos, escalabilidade.
- **Conhecimento**: ingerir documentos, site, ERP/CRM, manter atualizado.
- **Canais**: WhatsApp, e-mail, webchat, Slack/Teams, cada um com sua burocracia (templates Meta, opt-in, janelas de 24h).
- **Integrações**: cada cliente tem um CRM/ERP diferente.
- **Governança**: LGPD, quem pode ver o quê, auditoria, limites de gasto, quando passar para um humano.
- **Operação**: monitorar qualidade, corrigir respostas ruins, medir ROI.

Hoje as ferramentas do mercado resolvem **uma parte**: builders (n8n, Dify) exigem time técnico;
plataformas enterprise (Copilot Studio, Agentforce) prendem o cliente num ecossistema e são caras;
plataformas de mensageria (Blip, Zenvia) focam só em atendimento; o OpenClaw é pessoal e inseguro por padrão.

## A proposta

**WWA+ é o sistema operacional de agentes da empresa**: o setup vira configuração, e os casos de uso
mais comuns já vêm prontos. Como num sistema operacional, agentes são processos, o orquestrador é o escalonador, a caixa de entrada é
a comunicação entre eles, e créditos, permissões e isolamento garantem que trabalhem juntos sem atrito ([09](09-orquestracao-e-controle-remoto.md)).

Três promessas:

1. **Primeiro agente no ar em menos de 15 minutos.** Um wizard lê o site da empresa, monta a base de
   conhecimento e a persona, conecta o WhatsApp por QR/Embedded Signup e publica um fluxo pronto.
2. **Fluxos prontos por área** ("Packs"): atendimento, SDR, cobrança, agendamento, RH, financeiro,
   helpdesk interno… parametrizáveis, não código.
3. **Roda onde a empresa precisa**: nuvem WWA, nuvem dedicada, servidor do cliente ou desktop, com a
   mesma definição de agente (agents as code).

## A visão de longo prazo: a base do jardim

A camada de aplicação do futuro é uma só: um **sistema operacional agêntico** sobre o qual milhões de agentes trabalham, e os demais
softwares (ERP, CRM, planilhas, sistemas setoriais) passam a funcionar como **bancos de dados** dessa camada. A plataforma que vence não
é uma "fábrica de fábricas", e sim a **base de um jardim**: cada cliente planta suas próprias **sementes** (Packs, constituição, dados,
processos, skills), que crescem geridas por **agentes, pessoas e sinais dos sensores do negócio** (eventos, resultados, métricas).

É um **sistema operacional dentro do sistema operacional**: o valor está em o cliente poder customizar e estender a camada de aplicação,
com agentes modificando apps, workflows e listeners sob comando, em vez de depender de equipes de implantação ([20](20-plataforma-2027.md)).

O WWA+ é desenhado para ser essa base:
- os sistemas da empresa viram fontes de dados e ações (Camada de Contexto, doc 07; Uniq, doc 16);
- os sinais do negócio alimentam o aprendizado verificado (doc 10) e o ROI;
- a conduta da empresa molda o comportamento de todos os agentes (doc 18);
- pessoas e agentes trabalham juntos, no mesmo lugar, como um time (doc 19);
- todas as telas são apps que cada empresa adapta com agentes, sobre um filesystem com permissões (doc 20).

## Os diferenciais centrais

1. **Contexto da empresa sem fricção** ([07](07-contexto-empresarial.md)): os agentes operam com os dados reais (ERPs, bancos, documentos),
   sem abrir firewall e sem os dados saírem da empresa.
2. **WWA+ Harness que aprende de verdade** ([10](10-harness-wwa.md)): se administra sozinho (custo, contexto, falhas, autonomia) e só mantém
   o que aprendeu quando isso melhora resultados medidos; a **empresa** aprende, não só o agente.
3. **Harness com a conduta da empresa** ([18](18-harness-personalizavel.md)): cada empresa define sua constituição (valores, políticas,
   alçadas, tom, risco) e todos os agentes, inclusive os de terceiros, passam a se comportar como ela, com testes antes de publicar.
4. **O time trabalha junto com os agentes** ([19](19-multiplayer-e-compartilhamento.md), [34](34-agentes-como-membros.md)): agentes são membros do time e do departamento, com responsável humano, e cada pessoa vê o que eles fizeram por ela; sessões, agentes, skills, Runs e entregáveis
   compartilhados por time e departamento; assistir, dirigir, passar a posse, bifurcar e ver o consumo por pessoa.
5. **Fábrica de conhecimento** ([24](24-cerebro-wiki-viva.md)): os agentes sinalizam o que falta e um Curador mantém skills, wiki e guias de acesso a dados.
6. **Artefatos e mini apps** ([31](31-artefatos-e-mini-apps.md)): os agentes entregam documentos, apresentações, planilhas, painéis e mini apps prontos para usar, compartilhar e enviar ao cliente, com dados ao vivo e capacidades aprovadas.

## Para quem

| Persona | O que quer | Superfície principal |
|---|---|---|
| **Dono / gestor de PME** | "Quero um atendente/vendedor que não dorme" sem contratar dev | Web + mobile |
| **Gestor de área (CX, Vendas, RH, Fin.)** | Automatizar a área com segurança e ver resultado | Web + mobile |
| **Operador / atendente** | Inbox, assumir conversas, aprovar ações | Web + mobile + desktop |
| **Builder / analista de automação** | Customizar fluxos, integrar sistemas | Web (Studio) + desktop |
| **Dev / time de TI** | Versionar, CI/CD, self-host, SSO, APIs | CLI + SDK + self-host |
| **Implantador WWA / parceiro** | Implantar vários clientes rápido, revender | CLI + Studio + multi-workspace |

**Segmento inicial recomendado:** PMEs e mid-market brasileiras com operação forte em WhatsApp
(serviços, varejo, educação, saúde, imobiliário), onde a WWA já tem tração de implantação. Enterprise
entra via self-host e dedicado na v1.

## Posicionamento

> Para empresas que querem usar agentes de IA de verdade e não têm um time de IA, o WWA+ é a
> plataforma que entrega agentes prontos por área, rodando nos canais que a empresa já usa, com
> governança de nível enterprise e a opção de rodar na nuvem, no servidor próprio ou no desktop.
> Diferente de builders genéricos, o WWA+ já vem com os fluxos; diferente das suítes de big tech,
> não prende você a um ecossistema nem a um modelo.

## Modelo de negócio (decidido em 29/11/2026)

- **O custo de modelo é do cliente**: cada empresa usa a própria conta (chave de API ou login na assinatura do provedor, doc 12).
- **Planos em dólar**: um plano **Free** e planos pagos em USD, cobrando a plataforma (agentes, conexões, assentos, recursos).
- **Créditos WWA+** cobrem só o que a plataforma executa por conta dela (WWA+ Cloud, Tool Gateway); o gateway de modelos com créditos fica
  como opção para quem não quiser trazer conta própria.

### Hipótese original (histórico)

- **Assinatura por workspace** (planos Starter / Pro / Business / Enterprise) + **créditos de uso**
  (mensagens/execuções/tokens) com margem sobre o custo do modelo; **BYOK** (traga sua chave) com taxa de plataforma.
- **Packs premium** por vertical, com marketplace aberto a parceiros (revenue share).
- **Serviços WWA** (implantação, customização, gestão do agente) por cima da plataforma, o que
  diferencia de SaaS puros e reduz churn.
- **Enterprise**: dedicado/self-host com licença anual, SSO/SCIM, SLA.

## Princípios de produto

1. **Pronto antes de configurável**: todo recurso começa com um padrão que funciona.
2. **Humano no comando**: handoff e aprovações são cidadãos de primeira classe, não um remendo.
3. **Agnóstico de modelo e de canal**: nenhuma dependência dura de um fornecedor.
4. **Uma definição, qualquer lugar**: o mesmo agente roda em cloud, self-host e desktop.
5. **Mostrar o ROI**: cada agente mostra conversas resolvidas, horas economizadas, receita influenciada e custo.
6. **Seguro por padrão**: sandbox, permissões mínimas, skills verificadas (lição do incidente ClawHavoc no OpenClaw).

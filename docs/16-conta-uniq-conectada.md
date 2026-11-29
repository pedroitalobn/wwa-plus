# 16 · Conta Uniq conectada: o que ela destrava no WWA+

> Uma conta Uniq conectada não traz só canais: ela vira **contexto, ações, gatilhos, sinais de aprendizado e ROI real** para todos os
> agentes do WWA+, na cloud, no desktop e no celular. Integração por API, webhooks e MCP, **nunca fusão** (ADR 040).

## Conectar em 1 minuto

```
Hub de conexões ──► "Conectar Uniq" ──► entrar na Uniq (OAuth)  OU  "conectar com código" (ideal no celular e no desktop)
   ──► escolher o(s) workspace(s) da Uniq ──► escolher o que o WWA+ pode fazer (grupos de permissão)
   ──► o WWA+ descobre o que a conta tem e sugere o que ativar ──► pronto
```

- Usa o **OAuth do servidor MCP da Uniq** (registro dinâmico de cliente) ou o fluxo **por código** (`connect/start` e `connect/poll`), sem copiar chave.
- **Descoberta automática** depois de conectar:
  > "Encontramos: 2 números de WhatsApp, Instagram, CRM com 3 funis e 12.430 contatos, cobrança com PIX ativa, agenda online e NPS.
  > Ativar os Packs **SDR**, **Cobrança** e **Pós-venda** com esses dados?"
- O token fica no **cofre do WWA+**, por organização; dá para revogar a qualquer momento dos dois lados.
- Vale para os dois modos da ADR 040: **gerenciado pelo WWA+** e **traga sua conta Uniq**.

## O que destrava, camada por camada

### 1. Canais
WhatsApp (oficial com coexistência, híbrido e não oficial), Instagram, Facebook, Telegram, LinkedIn, Kwai, webchat, e-mail e RCS
entram no hub do WWA+ com os agentes do WWA+ respondendo ([13](13-conexoes-canais.md)).

### 2. Contexto da empresa sem integração extra
A Uniq vira uma **fonte do Cérebro da Empresa** ([07](07-contexto-empresarial.md)) por meio de um **Context Pack Uniq**, mapeando para o
Modelo Canônico:

| Dado na Uniq | Entidade canônica no WWA+ |
|---|---|
| Contatos, empresas, tags, segmentos, notas | Cliente, Contato |
| Negócios e funis | Oportunidade |
| Produtos e catálogo | Produto |
| Pedidos e entregas | Pedido, Entrega |
| Cobranças, assinaturas, cashback/fidelidade | Título a receber, Assinatura |
| Tickets e central de ajuda | Chamado, Conhecimento |
| Eventos e agendamentos | Agendamento |
| Conversas e resumos | Histórico do contato (memória) |
| NPS e CSAT | Satisfação |
| Propostas | Proposta |

Para quem já opera na Uniq, o agente do WWA+ **nasce sabendo** quem é o cliente, o que comprou, quanto deve e o que já conversou, sem
conectar ERP.

### 3. Ações para os agentes (skills geradas)
As ferramentas da Uniq viram **skills tipadas** para o WWA+ Harness e, via MCP, para os agentes do desktop (Claude Code, Codex, Hermes):

| Área | Exemplos de ação |
|---|---|
| CRM | criar ou mover negócio, criar tarefa, registrar nota, qualificar lead, mesclar contatos |
| Atendimento | responder, transferir, assumir, resolver, abrir ticket, respostas rápidas |
| Vendas e cobrança | gerar cobrança/PIX, enviar proposta, segunda via, estornar, emitir cashback |
| Agenda | agendar, remarcar, cancelar evento |
| Marketing | inscrever em jornada, criar segmento, agendar campanha (com anti-ban da Uniq), publicar no Instagram ou status do WhatsApp |
| Pós-venda | enviar pesquisa NPS, listar detratores |
| Utilidades | consulta de CNPJ/CEP, enriquecimento de contato, OCR, verificação de identidade, ligação de voz |

Todas passam pelas **políticas e aprovações do WWA+** (ex.: cobrança, estorno e campanha pedem aprovação até o agente conquistar autonomia).

### 4. Gatilhos e eventos
Webhooks da Uniq acordam rotinas e fluxos do WWA+:

| Evento na Uniq | Exemplo de reação no WWA+ |
|---|---|
| Lead novo / mensagem recebida | Agente SDR qualifica e agenda reunião |
| Negócio mudou de etapa | Agente prepara proposta ou faz follow-up |
| Cobrança venceu / foi paga | Agente de cobrança negocia ou agradece e encerra a régua |
| Ticket aberto / reaberto | Agente de suporte assume ou escala |
| Detrator no NPS | Agente de pós-venda abre recuperação e avisa o gestor no celular |
| Agendamento criado / cancelado | Confirmação, lembrete, reencaixe |

### 5. Sinais de aprendizado com resultado real
O aprendizado efetivo do WWA+ Harness ([10](10-harness-wwa.md)) precisa de **resultados de negócio**. A Uniq entrega isso pronto:
**negócio ganho/perdido, cobrança paga, ticket resolvido sem reabrir, CSAT/NPS, conversão de campanha e jornada**. Com a conta conectada,
o ciclo "aprendizado só fica se melhorar um número" funciona desde o primeiro dia.

### 6. ROI de verdade
O painel de ROI do WWA+ usa receita por origem, negócios, cobranças recebidas e tempo de resposta vindos da Uniq: **"o agente gerou R$ X
em cobranças recuperadas e Y reuniões este mês"**, e não só "N conversas".

### 7. Packs turbinados
| Pack | Com a Uniq conectada |
|---|---|
| Atendente 24/7 | Inbox, central de ajuda e respostas rápidas da Uniq como conhecimento; takeover no inbox |
| SDR | Funis e qualificação do CRM da Uniq; agenda online para reuniões |
| Agendamento | Agenda e lembretes da Uniq |
| Cobrança amigável | Cobranças, PIX/Pix Automático e régua da Uniq |
| Pós-venda e NPS | Pesquisas NPS e detratores da Uniq |
| Campanhas e reativação | Segmentos, jornadas e campanhas com anti-ban da Uniq |

### 8. Desktop e celular
- No WWA+ Desktop, todo agente (inclusive Claude Code e Codex) recebe o **MCP da Uniq já autenticado**, sem colar chave: um colega
  "Operador de CRM" passa a trabalhar no CRM e no inbox da Uniq.
- No celular, a caixa de aprovações e o inbox do WWA+ incluem as conversas e ações da Uniq, com takeover.

### 9. Migração opcional
Agentes, skills, conhecimento e respostas rápidas da Uniq podem ser **importados** para o WWA+ (cópia de configuração via API, sem fundir sistemas).

## Convivência dos agentes (quem responde?)

A Uniq também tem agentes próprios. Para nunca haver duas IAs respondendo a mesma conversa:
- **Um dono por conversa**: cada canal tem uma regra de quem responde (agente do WWA+, agente da Uniq ou humano); trocar o dono pausa o outro.
- **Humano assumiu, IA para**: takeover na Uniq ou no WWA+ silencia os dois (lição do postmortem da Uniq "agente responde após controle retirado").
- Opções na conexão: **WWA+ é o cérebro** (agentes da Uniq pausados nos canais escolhidos) ou **divisão por canal**.

## Governança

| Controle | Como |
|---|---|
| Grupos de permissão | Canais · Ler contexto · Agir no CRM · Cobrança · Marketing · Agenda · Suporte; o cliente escolhe na conexão |
| Políticas do WWA+ | Ações de escrita sensíveis (cobrança, estorno, campanha, envio em massa) passam por aprovação e orçamento |
| Dados | Ficam na Uniq; o WWA+ consulta sob demanda e guarda só o mínimo (cache curto, memória com escopo); papéis LGPD/GDPR documentados |
| Auditoria | Toda ação do WWA+ na Uniq registrada nos dois lados (quem, qual agente, qual aprovação) |
| Revogação | Revogar na Uniq ou no WWA+ corta tudo imediatamente |

## O que pedir à Uniq (produto externo)

| Pedido | Por quê |
|---|---|
| **Escopos OAuth granulares** por grupo (hoje o token MCP tem escopo único) | Menor privilégio e consentimento claro |
| **Catálogo de webhooks** estável e assinado (lead, mensagem, negócio, cobrança, ticket, NPS, agendamento) | Gatilhos e sinais de aprendizado |
| **API de descoberta** dos módulos ativos no plano | Sugestões automáticas na conexão |
| **Marcação de origem** nas ações (ex.: `actor = wwa:agente`) | Auditoria e regra de dono da conversa |
| Provisionamento, consumo e OAuth de terceiros (doc 15) | Modo gerenciado e "traga sua conta" |

## Arquitetura no WWA+

O provedor `uniq` implementa **várias famílias de adaptador**, cada uma atrás do seu contrato neutro (ADR 011):

| Família | O que o provedor Uniq entrega |
|---|---|
| `channels` | Envio e recebimento de mensagens |
| `context` | Context Pack Uniq (entidades canônicas, consultas sob demanda) |
| `tools` | Skills geradas a partir do MCP da Uniq, com grupos de permissão |
| `events` | Webhooks da Uniq como fonte de gatilhos |
| `outcomes` | Resultados de negócio como sinais de aprendizado e ROI |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Conectar por OAuth ou código; canais; contexto básico (contatos, negócios, conversas); ações de CRM e atendimento; MCP da Uniq no desktop; regra de dono da conversa |
| **v0.2** | Context Pack completo (produtos, pedidos, cobranças, tickets, agenda, NPS); gatilhos por webhook; sinais de aprendizado e ROI; Packs turbinados; descoberta automática |
| **v1** | Escopos granulares, importação de agentes e conhecimento, Packs de marketing com jornadas e campanhas |

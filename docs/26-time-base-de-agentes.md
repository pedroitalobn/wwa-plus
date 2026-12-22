# 26 · O time base de agentes (o que nasce com o WWA+)

> Toda empresa que entra no WWA+ recebe um **time de agentes por área**, coordenado por um **Chefe**, mais **agentes transversais** que
> cuidam do trabalho do dia a dia de todo mundo. A lista segue o time de 18 áreas do design system da WWA (uma área, um agente, uma forma,
> uma cor). Cada agente de área lidera **especialistas** (sub-agentes e skills da Galeria, doc 23) e começa em autonomia N1, com aprovação humana (doc 10).

> **No produto (fase E5-001, spec 102):** o Chefe, as 7 áreas do MVP e três transversais (Assistente pessoal, Tarefas em massa e Comunicações)
> nascem no onboarding, cada um no departamento, com função e responsável. O Chefe divide um pedido amplo entre as áreas e junta o resultado.

## Como o time se organiza

```
                                   Chefe (coordena, distribui, valida)
   ┌──────────┬──────────┬──────────┬──────────┬──────────┬──────────┬──────────┬──────────┐
 Atendimento Comercial  Vendas   Marketing  Finanças  Administrativo  RH  … (18 áreas)
   │            │          │          │
   especialistas: ex. Marketing → Criador de vídeos curtos, Social media, Agendador de conteúdo

 Transversais (servem todas as áreas e todas as pessoas):
   Assistente pessoal · Tarefas em massa · Comunicações
```

- O **Chefe** é o coordenador do doc 09: recebe pedidos amplos ("feche o mês", "lance a campanha"), divide em tarefas, chama as áreas e valida.
- Cada **agente de área** é dono do contexto da área (wiki viva, doc 24), das regras da constituição daquela área (doc 18) e dos seus Packs.
- **Especialistas** são agentes menores e focados que o agente da área aciona (roteamento por papel, doc 17).
- Cada agente do time base nasce como **membro** (doc [34](34-agentes-como-membros.md)): no departamento da sua área, num time, com uma função e com o
  líder do departamento como responsável sugerido (o Chefe fica na diretoria, com o dono da conta como responsável); o onboarding confirma.
- Todos falam com as pessoas pelo inbox, pelo celular e pelos canais conectados, e fecham o trabalho com ENTREGUE · PRECISA CONFERIR · BLOQUEADO (doc 22).

## Agentes transversais (pedidos explicitamente)

| Agente | Para quem | O que faz no dia 1 |
|---|---|---|
| **Assistente pessoal** | Cada pessoa da empresa | Lembretes ("me lembre de ligar para o cliente amanhã às 9h"), agenda, lista de tarefas do dia, triagem de e-mail e WhatsApp, resumo matinal do que mudou, follow-ups combinados em reuniões |
| **Tarefas em massa** | Todas as áreas | Trabalho repetitivo e volumoso: conferir e atualizar centenas de cadastros, preencher planilhas, gerar e enviar documentos em lote, conciliar listas, copiar dados entre sistemas, renomear e organizar arquivos; roda em lotes com prévia, amostra para conferência e aprovação antes de aplicar |
| **Batedor** | Equipe de curadoria da WWA e quem pedir | Garimpa skills e agentes prontos em alta no mercado, verifica licença e segurança, converte e traz para a Galeria (doc [38](38-buscar-adicionar-e-batedor.md)) |
| **Comunicações** | Empresa inteira | Comunicados internos (avisos, políticas, mudanças), newsletter interna, mensagens oficiais para clientes e parceiros (mudança de preço, feriado, manutenção), rascunhos com o tom da marca, envio segmentado com aprovação e confirmação de leitura |

### Forma e cor dos transversais (decidido: três novas silhuetas)

Proposta para o design system, seguindo as regras da WWA (facetado ou frontal, nunca pontiagudo; nova cor na mesma rampa de luminosidade):

| Agente | Silhueta proposta | Cor proposta (OKLCH h · croma ×) |
|---|---|---|
| **Assistente pessoal** | **Seixo** (seixo liso e achatado, companheiro discreto) | 118 · .95 (lima) |
| **Tarefas em massa** | **Pilha** (três lâminas arredondadas empilhadas, frontal) | 158 · .9 (jade) |
| **Comunicações** | **Balão** (balão de fala arredondado, frontal, sem ponta) | 186 · .6 (turquesa suave) |

Os tons ocupam faixas livres do círculo de cores das 18 áreas; a validação final de contraste e distinção fica com o design.

## As 18 áreas

| Área | Missão do agente | Faz no dia 1 (exemplos) | Fase |
|---|---|---|---|
| **Chefe** | Coordenar o time, transformar objetivos em tarefas, validar entregas | Distribui pedidos amplos, acompanha prazos, consolida relatórios semanais | **MVP** |
| **Atendimento** | Responder clientes nos canais, resolver ou encaminhar | FAQ com base de conhecimento, status de pedido, segunda via, handoff humano | **MVP** |
| **Comercial** | Gerar e qualificar oportunidades | Prospecção (ICP, listas, enriquecimento), extração de leads na web, SDR com cadência e agendamento de reuniões, higiene do CRM | **MVP** |
| **Vendas** | Converter oportunidades em receita | Propostas, objeções, follow-up, vendas no chat, catálogo e link de pagamento | **MVP** |
| **Marketing** | Atrair e engajar | Conteúdo (vídeos curtos, posts, carrosséis, blog), social media (calendário, postagem, comentários e DMs), agendamento de conteúdo, campanhas e relatórios | **MVP** |
| **Finanças** | Manter o caixa saudável | Cobrança amigável (PIX, boleto, Pix Automático), contas a pagar e receber, conciliação, fluxo de caixa, alertas de vencimento | **MVP** |
| **Administrativo** | Fazer a empresa funcionar no dia a dia | Organização de documentos, contratos com fornecedores, agendas compartilhadas, solicitações internas, controle de prazos e renovações | **MVP** |
| **RH · Pessoas** | Cuidar do ciclo das pessoas | Triagem de currículos e agendamento de entrevistas, onboarding de novos colaboradores, dúvidas de políticas e benefícios, férias e ausências, pesquisas de clima | **MVP** |
| **Sucesso do cliente** | Reter e expandir clientes | Onboarding de clientes, NPS e detratores, risco de churn, renovações e expansão | v0.2 |
| **Inteligência** | Transformar dados em decisões | Painéis e respostas sobre o negócio ("quanto vendemos ontem?"), alertas de anomalia, análises sob demanda | v0.2 |
| **Contábil · Fiscal** | Manter a empresa em dia com o fisco | Organização de notas e documentos fiscais, conferência de lançamentos, prazos de obrigações, interface com o contador | v0.2 |
| **Compras** | Comprar bem e na hora | Cotações com fornecedores, comparativos, pedidos de compra com alçada, acompanhamento de entregas | v0.2 |
| **Jurídico** | Reduzir risco | Revisão de contratos contra o playbook da empresa, prazos e renovações, modelos de documentos (sem substituir advogado) | v0.2 |
| **TI · Tecnologia** | Manter ferramentas e acessos funcionando | Helpdesk interno, criação e revogação de acessos, inventário, chamados | v0.2 |
| **Projetos** | Entregar no prazo | Planos, cronogramas, status semanal, riscos e pendências, atas de reunião | v0.2 |
| **Logística** | Fazer o produto chegar | Rastreio, ocorrências de entrega, comunicação com transportadoras e clientes | v1 |
| **Produção** | Planejar e acompanhar a produção | Ordens de produção, estoque de insumos, gargalos | v1 |
| **Qualidade** | Garantir padrão | Checklists, não conformidades, auditorias internas, reclamações recorrentes | v1 |

### Especialistas: de onde vêm e como são escritos
- **Ponto de partida**: o catálogo MIT do The Agency (doc 05) tem especialistas para quase todas as áreas (controller, FP&A, tributário,
  contas a pagar, descoberta de vendas, pipeline, propostas, outbound, atendimento, resumo executivo, onboarding de RH, triagem jurídica,
  revisão de documentos, sucesso do cliente, operações, encarregado de dados, tradutor, treinamento). Usamos a estrutura e os entregáveis,
  **localizados por país** (doc 14) e sem as personas.
- **Formato fixo de todo especialista**: missão, regras críticas (cada uma escrita duas vezes, guia e verificação, doc 28), entregáveis com
  "concluído quando", fluxo, métricas de sucesso e estilo; nome, voz e avatar vêm da personalização (doc 06 F8).
- **Handoff padrão** entre áreas e especialistas (contexto, entregável pedido, expectativa de qualidade) e veredito do Revisor como
  **PASSOU/FALHOU com evidência e próxima ação**.

## O que todo agente base traz pronto

| Item | Conteúdo |
|---|---|
| **Definição** | Instruções, papel, ferramentas, especialistas e autonomia inicial (N1) |
| **Constituição da área** | Regras padrão da área (ex.: Finanças nunca concede desconto acima da alçada; RH nunca compartilha salário), herdando a da empresa |
| **Skills e workflows** | Os procedimentos mais comuns da área, editáveis |
| **Apps** | Telas da área prontas e forkáveis (ex.: fila de cobrança, pipeline de leads, calendário editorial, quadro de vagas) |
| **Listeners** | Eventos que a área precisa ouvir (boleto vencido, lead novo, currículo recebido, menção à marca) |
| **Conexões sugeridas** | Sistemas da área para conectar (ERP, CRM, Uniq, banco, redes, e-mail, agenda) |
| **Perguntas de setup** | Poucas, com padrão (horários, alçadas, tom, metas) |
| **Métricas de ROI** | O que mostrar no painel da área (horas economizadas, receita, inadimplência recuperada, tempo de contratação) |

## Como o time nasce no onboarding

1. O wizard (doc 11) lê o site, o CNPJ e o que foi conectado, e **sugere quais áreas ativar** (ex.: e-commerce → Atendimento, Vendas,
   Marketing, Finanças, Logística).
2. As áreas escolhidas são replicadas da Galeria (doc 23) com as perguntas de setup.
3. O **Assistente pessoal** é ativado para cada pessoa convidada; **Tarefas em massa** e **Comunicações** ficam disponíveis para todos.
4. O Chefe apresenta o time no primeiro resumo ("estes são os seus agentes e o que cada um já pode fazer").

## Ordem de construção

| Fase | Agentes |
|---|---|
| **MVP** | Chefe, Atendimento, Comercial, Vendas, Marketing, Finanças, Administrativo, RH · Pessoas + transversais (Assistente pessoal, Tarefas em massa, Comunicações) |
| **v0.2** | Sucesso do cliente, Inteligência, Contábil · Fiscal, Compras, Jurídico, TI · Tecnologia, Projetos |
| **v1** | Logística, Produção, Qualidade e novas áreas por demanda (cada nova área ganha forma e cor no design system) |

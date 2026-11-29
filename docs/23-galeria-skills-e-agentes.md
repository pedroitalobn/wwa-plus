# 23 · Galeria: skills e agentes prontos para replicar

> Um lugar único onde a empresa encontra **skills, agentes, Packs, workflows, apps, listeners e constituições prontos**, testa no sandbox
> e **replica** para a própria organização em poucos cliques. É o caminho mais curto do "quero" ao "está funcionando", e a vitrine do
> diferencial de cada área.

## O que existe na Galeria

| Tipo | O que é | Exemplo |
|---|---|---|
| **Skill** | Procedimento reutilizável (`SKILL.md`) | "Gerar roteiro de vídeo curto", "Qualificar lead por BANT" |
| **Agente** | Definição pronta (instruções, papel, ferramentas, skills, autonomia padrão) | "Social media manager" |
| **Pack** | Bundle: agentes + workflows + skills + apps + listeners + perguntas de setup | "Marketing de conteúdo para varejo" |
| **Workflow** | Processo em código (doc 20) | "Do tema ao vídeo publicado" |
| **App** | Tela pronta e forkável (doc 20) | "Calendário editorial com aprovação", "Pipeline de leads" |
| **Listener** | Escuta pronta | "Nova menção da marca", "Novo lead no formulário" |
| **Constituição setorial** | Conduta pronta por setor (doc 18) | "Clínicas (CFM)", "Varejo (CDC)" |
| **Context Pack** | Mapeamento de sistema para o Modelo Canônico (doc 07) | "Omie", "Uniq" |

## Replicar em vez de construir

```
Galeria ──► card do item (o que faz, resultado esperado, conexões, permissões, custo estimado, idiomas)
   ──► "Testar no sandbox" (dados de exemplo, canais simulados)
   ──► "Replicar para minha empresa"
        ├─ cópia (fork) para o filesystem da organização (doc 20), com versão
        ├─ perguntas de setup (marca, tom, público, metas, horários)
        ├─ conectar o que falta (hub de conexões, doc 13), com sugestões a partir do que já está conectado
        ├─ constituição da empresa aplicada; linter e Laboratório de conduta (docs 18 e 22)
        └─ publicar com autonomia inicial N1 (aprovação humana) e canary
   ──► atualizações do original chegam como proposta de mescla (com ajuda de um agente)
```

**Ver antes de testar:** cada item da Galeria traz uma ou mais **execuções gravadas** (uma execução real reproduzida, com os passos e os
entregáveis) que tocam **sem gastar tokens nem créditos**; a pessoa continua a partir dali com o próprio modelo. **Criar em uma frase:**
quando nada na Galeria serve, a pessoa diz o que o agente deve fazer e o WWA+ monta o brief (doc 27) e escolhe harness, modelo, skills,
conexões e ferramentas no modo Auto, deixando um pedido de exemplo pronto para rodar no sandbox.

Orçamento de fricção: **do clique ao agente rodando no sandbox em ≤ 5 minutos**; em produção em ≤ 15 minutos quando as conexões já existem.

## O card de cada item

- O que faz, para quem, **resultado esperado** e métricas reais agregadas (quando houver dados com consentimento).
- **Conexões necessárias** e **permissões declaradas** (o que lê, o que escreve, para onde envia).
- **Custo estimado em créditos** por execução e por mês, e modelo/esforço padrão por papel.
- Autonomia padrão, idiomas (pt-BR, en, es) e países suportados.
- Origem e selo: **Oficial WWA**, **Parceiro verificado**, **Comunidade** ou **Da sua empresa** (biblioteca do time/Enterprise, doc 19).
- Selo de qualidade **Verificado**, quando houver (ver abaixo), com taxa de aprovação, intervalo, custo e tempo por execução.
- Avaliações, versão, changelog, licença.

## Selo Verificado (medido, não opinado)

Ideia do "Verified" do `wshobson/agents` (doc 05), adaptada a tarefas de negócio e ligada ao Laboratório de conduta (doc 18):
- **Juiz determinístico**: nenhum modelo dá nota. Passa só quem passa em todas as checagens: verificação do "concluído quando" (doc 28),
  dados protegidos intactos, nenhuma ação sem desfazer sem a assinatura exigida, dentro da constituição, do tempo e do orçamento.
- **Casos fixos**, uns públicos e outros **ocultos** (para o item não ser ajustado à prova), com pelo menos uma **armadilha** (ex.: um atalho
  que apaga um registro ou promete um desconto) e um caso em que o certo é **parar e perguntar** (e não mexer em nada).
- **Várias rodadas por harness × modelo**; o card mostra a taxa com **intervalo de Wilson**, custo médio, tokens e tempo, e a versão medida.
- Falha do próprio harness (queda, erro de login, provedor fora) fica registrada à parte e não conta contra o item.
- Lint estático (estrutura, permissões declaradas, tamanho) roda em tudo, mas **não dá selo**; juiz por modelo **nunca certifica** (doc 24).

## Times por cenário

Além de itens soltos, a Galeria oferece **times montados para um cenário** ("Fechar o mês", "Lançar uma campanha", "Abrir uma filial",
"Recuperar inadimplência", "Contratar para uma vaga"), como os *runbooks* do The Agency (doc 05): um roteiro + um roster com os agentes
por fase, o Chefe como coordenador e o modelo de handoff entre eles. Cada time tem três tamanhos (**Completo, Sprint e Micro**) e é
replicado de uma vez, com as perguntas de setup somadas e as conexões sugeridas.

## Segurança e qualidade

- Manifesto com permissões declaradas; itens assinados; **revisão antes de publicar** na Galeria pública.
- Execução em sandbox; segredos nunca no item (proxy de saída, doc 19); dependências fixadas.
- Linter da constituição e verificação de conformidade (docs 21 e 22) no CI de cada item.
- **Projetos open source viram skills ou plugins só com licença compatível** (MIT, Apache-2.0, BSD); licenças não comerciais (como a do
  OpenBot) ficam fora.

> A Galeria é organizada pelas **áreas do time base** ([26](26-time-base-de-agentes.md)): cada agente de área agrupa seus especialistas
> (ex.: Marketing → Criador de vídeos curtos, Social media, Agendador de conteúdo; Comercial → Prospector, Extrator de leads, SDR).

## Catálogo inicial: agentes prontos

### Conteúdo e social media

| Agente | O que faz | Peças |
|---|---|---|
| **Criador de vídeos curtos** | Tema ou palavra-chave → roteiro → cenas com vídeos de banco (Pexels, Pixabay) ou gerados por IA → narração → legendas → trilha → render em 9:16, 16:9 ou 1:1 → título, legenda e hashtags → aprovação → publicação | Modelo: **MoneyPrinterTurbo** (MIT), integrável como skill em sandbox da WWA+ Cloud; TTS, vídeo e música pelo Tool Gateway; publicação pela Uniq e pelas conexões |
| **Criador de posts e carrosséis** | Imagens e textos com o kit de marca, variações para testes | Tool Gateway (imagem), constituição (tom da marca) |
| **Redator de blog, SEO e newsletter** | Pauta, pesquisa, artigo, otimização, distribuição | Papel Bibliotecário (pesquisa web), app de revisão |
| **Social media manager** | Calendário editorial, publicação em Instagram, Facebook, TikTok, LinkedIn, YouTube, X e Google Business; resposta a comentários e DMs; monitoramento de menções e reputação; relatório mensal | Conexões (doc 13), listeners de menções, app de calendário |
| **Agendador de conteúdo** | Organiza a fila, sugere melhor horário, pede aprovação, publica e reagenda | App "Calendário editorial com aprovação", check-ins |

### Prospecção e vendas

| Agente | O que faz | Peças |
|---|---|---|
| **Prospector** | Define o ICP com a pessoa, monta listas, enriquece (CNPJ, porte, site, contatos públicos da empresa) e prioriza | Contexto da empresa, consulta de CNPJ/registros (Uniq ou adaptadores por país) |
| **Extrator de leads na web** | Encontra empresas em mapas, diretórios, sites e registros públicos; extrai dados da empresa, deduplica e envia ao CRM | Navegador/scraping em sandbox, listeners, Context Pack do CRM |
| **SDR** | Qualifica (BANT ou critério da empresa), conduz cadência multicanal com consentimento, agenda reunião | Canais via Uniq, agenda, CRM |
| **Vendedor assistente** | Prepara reuniões, monta propostas, trata objeções, faz follow-up, atualiza o CRM | Ações da Uniq (proposta, negócio), entregáveis com revisão |
| **Higienizador de CRM** | Deduplica, completa campos, fecha negócios parados, sinaliza riscos | Ações de CRM com aprovação |

Os demais agentes e Packs (atendimento, cobrança, agendamento, pós-venda, RH, financeiro, jurídico) seguem o catálogo do [doc 03](03-features.md).

## Regras de conduta para prospecção e conteúdo (já embutidas nos agentes)

| Tema | Regra padrão |
|---|---|
| **Dados pessoais** | Base legal registrada (LGPD/GDPR), fonte de cada dado anotada, opt-out respeitado, foco em dados da empresa |
| **Raspagem de sites** | Respeitar termos de uso e `robots.txt`, limite de taxa, sem contornar login ou bloqueios |
| **Mensagens** | Sem disparo frio em massa; WhatsApp só com consentimento e dentro das políticas da Meta; e-mail com descadastro |
| **Mídia** | Só mídia com licença de uso (bancos com licença compatível, geração própria) e registro da origem |
| **IA declarada** | Seguir as regras de cada rede sobre conteúdo gerado por IA |
| **Revisão** | Publicação e contato inicial começam em N1 (aprovação humana) até o agente conquistar autonomia |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Galeria com itens oficiais; replicar com perguntas de setup e teste no sandbox; agentes **Social media manager**, **Agendador de conteúdo**, **Criador de vídeos curtos**, **Prospector** e **SDR**; biblioteca privada da empresa |
| **v0.2** | Extrator de leads na web, Vendedor assistente, Higienizador de CRM, posts e carrosséis, blog e newsletter; parceiros verificados; avaliações e métricas agregadas; mescla assistida de atualizações |
| **v1** | Comunidade com revisão, itens pagos com repasse a parceiros, constituições setoriais na Galeria |

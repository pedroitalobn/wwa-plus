# 99 · Perguntas pendentes (para o final)

Lista única das decisões e informações que dependem do dono do produto. Atualizada a cada nova referência; nada aqui bloqueia a
incorporação de novas referências ao plano.

## Decisões de produto e arquitetura

| # | Pergunta | Recomendação | Origem |
|---|---|---|---|
| 1 | Reaproveitamento do **t3code**: trazer só os pacotes (protocolo/provedor, `client-runtime`) e seguir a arquitetura, ou **fork** do app inteiro? | Só os pacotes | ADR 026, doc 09 |
| 2 | Quando começar a construção: rodar o **`/speckit-plan` da spec 001** (fundação do monorepo)? | Assim que terminarem as referências | specs/README |
| 9 | **Escopo do MVP**: com as referências, o MVP ficou grande (fundação, Desktop, Web, agentes de negócio, mobile, harness, Galeria, time base, Cérebro). Cortar em um **MVP núcleo** (lançável em meses) e um **MVP completo**? | Sim: núcleo = fundação + Web + agentes de negócio (WhatsApp via Uniq) + time base MVP + harness básico + Cérebro; Desktop e mobile logo depois | docs 03, 26 |
| 10 | **Aprovar em bloco as ADRs propostas** (cerca de 60), deixando só as que você quiser discutir como pendentes? | Aprovar em bloco; reabrir pontualmente | doc 04 |
| 11 | **Preço e planos**: valores dos planos e dos créditos em BRL, USD e EUR, e o que entra em cada plano | Definir antes do beta, com base em custo de modelo + margem | docs 01, 06, 14 |
| 12 | **Time e prazo**: quantas pessoas e qual data-alvo para o MVP núcleo (define o corte da pergunta 9) | Informar para eu montar o cronograma por frente | doc 03 |

## Jurídico

| # | Pergunta | Recomendação | Origem |
|---|---|---|---|
| 3 | Preparar o **documento para o jurídico** com a matriz de termos dos provedores (login por assinatura de Claude, OpenAI, Google, Copilot, Cursor no desktop e na WWA+ Cloud)? | Sim, antes do beta | ADR 036, doc 12 |
| 4 | **Merchant of record** quando parceiros white-label usam a própria conta de provedor de pagamento | Definir com o jurídico | ADR 024 |

## Design

| # | Pergunta | Recomendação | Origem |
|---|---|---|---|
| 8 | Os agentes transversais (**Assistente pessoal**, **Tarefas em massa**, **Comunicações**) precisam de forma e cor no design system da WWA (hoje são 18 áreas). Criar três novas silhuetas e tons, ou usar o Cristal do Chefe com variações? | Três novas silhuetas na mesma rampa de cor | Doc 26 |

## Referências que não consegui ler

| # | Pergunta | Opções | Origem |
|---|---|---|---|
| 5 | Post do X `ethanlinai/status/2126982898209481103`: o `x.com` está bloqueado pela rede desta sessão | Colar o texto/print aqui **ou** autorizar `api.fxtwitter.com` na rede do ambiente | Conversa |
| 5c | Blog do Hugging Face `harness-adapters-at-scale`: `huggingface.co` bloqueado nesta sessão; incorporado por busca no doc 18, com números a conferir | Autorizar `huggingface.co` na rede do ambiente para leitura completa (opcional) | Doc 18 |
| 6 | **memcontext.in**: não encontrado nas buscas | Enviar o link do produto ou repositório | Doc 17 |
| 7 | **"Inspector"** no Zenox: os papéis publicados são Explorer, Librarian, Oracle e UI Planner | Confirmar se era outro plugin/agente (no plano virou o papel Revisor) | Doc 17 |

## Já resolvidas (histórico)

Post sobre graph engineering (texto recebido e incorporado no doc 25) · "Suportar jev" = suportar o **Jev** (modelo de decisão da TypeSafe) e modelos de decisão em geral (doc 22, ADR 070) · Post do Clement Delangue (recebido por print e incorporado no doc 18) · 
TypeScript em tudo (ADR 001) · MVP em frentes paralelas (ADR 025) · t3code como base técnica (ADR 026) · harness próprio a partir do
Hermes (ADRs 021 e 029) · WhatsApp não oficial via Uniq (ADR 037) · produto global (ADR 038) · Uniq integrada, nunca fundida, como
produto separado (ADR 040).

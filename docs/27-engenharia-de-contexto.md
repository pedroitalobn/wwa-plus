# 27 · Engenharia de contexto: para construir o WWA+ e para os agentes dos clientes

> Referência: **Context-Engineering-Intro** ([coleam00/Context-Engineering-Intro](https://github.com/coleam00/Context-Engineering-Intro),
> MIT): template de engenharia de contexto para assistentes de código (regras globais, pedido inicial, PRP com validação, exemplos),
> o framework **WISC** (Write, Isolate, Select, Compress, baseado nas quatro estratégias de contexto da Anthropic) com um **sistema de
> contexto em três camadas**, e um fluxo Planejar → Implementar → Validar.
>
> Tese: **a maioria das falhas de agentes não é do modelo, é de contexto.**

## Parte 1 · Como nós dois vamos construir o WWA+

O time é o dono do produto e o Claude (ADR 075). O contexto se perde entre sessões; o repositório precisa carregar o que importa.

### Contexto do repositório em três camadas

| Camada | Onde | Carrega quando | Regra |
|---|---|---|---|
| **1 · Regras globais** | `AGENTS.md` e `CLAUDE.md` na raiz | Sempre | Enxuto (< 500 linhas): estrutura, comandos essenciais, visão da arquitetura, convenções universais. "Se tirar a linha não causa erro, tire" |
| **2 · Regras por área** | `.claude/rules/*.md` com `paths:` | Automaticamente quando o trabalho toca aqueles arquivos | Ex.: `contracts.md` (`packages/contracts/**`), `adapters.md` (`packages/adapters/**`), `db-rls.md` (`packages/db/**`), `desktop-host.md` (`apps/desktop/**`), `i18n.md`, `testing.md` (`**/*.test.ts`) |
| **3 · Referência pesada** | `.claude/docs/` e `ai_docs/` | Só quando um sub-agente de pesquisa decide que é relevante | Arquitetura detalhada, internals do t3code, especificações ACP e MCP, padrões do Effect, docs da Uniq usadas como referência |

**Invariantes** (ideias do `wshobson/agents`, doc 05):
- `AGENTS.md` é o único arquivo de contexto escrito à mão; `CLAUDE.md` é um link para ele. Alvo de cerca de 150 linhas; o resto é mapa
  para as regras por caminho e a referência.
- Toda regra importante existe **duas vezes**: como orientação e como verificação automática (lint, teste de fronteira, CI) (doc 28).
- Todo achado de verificador traz uma **dica de correção concreta**.
- Um **verificador de deriva** (`pnpm garden`) aponta links quebrados, docs desatualizados em relação ao código e arquivos de contexto acima
  do limite.

**Guardas no CI** (ideias do OpenBot, doc 39):
- migrações **congeladas**: uma migração já lançada nunca muda, e o CI confere contra a última versão;
- testes de **preservação de dados** para cada esquema lançado;
- **orçamento de bytes** do contexto que a plataforma injeta nos agentes (instruções, descrições de tools), com catraca que só deixa baixar;
- regras de lint com exemplos positivos e negativos;
- RTL e direção por parágrafo prontos na base de interface desde a E1 (doc 14).

### Exemplos são obrigatórios
- Pasta `examples/` com **um exemplo canônico por padrão** do projeto: um contrato oRPC, um adaptador de provedor, uma migration com RLS,
  um serviço Effect, um teste, um texto i18n. Novo código copia o padrão do exemplo, não inventa.

### Spec Kit + o melhor do PRP
O fluxo continua sendo o Spec Kit (spec → plan → tasks → implement), com três acréscimos do PRP no `plan.md` de cada spec:
1. **Portões de validação executáveis** e **"concluído quando" por tarefa** (doc 28): os comandos exatos, que falham antes e passam depois, que provam que a etapa funciona (lint, tipos, testes, fronteiras, i18n, caminho
   de ouro), que o agente roda e corrige até passar.
2. **Documentação e armadilhas**: links da documentação certa (`ai_docs/`) e os erros comuns daquela área.
3. **Nota de confiança (1 a 10)** de implementar em uma passada; abaixo de 7, o plano volta para pesquisa antes de codar.

### WISC no dia a dia
| Estratégia | Como aplicamos |
|---|---|
| **Write** | Cada spec tem `progress.md` (o que foi feito, o que falta, decisões) atualizado ao fim de cada sessão; nada importante fica só na conversa |
| **Isolate** | Pesquisa ampla (código de referência, docs externas) vai para sub-agentes; a sessão principal recebe só a conclusão |
| **Select** | Comandos de *prime* por subsistema (`/prime-backend`, `/prime-web`, `/prime-desktop`, `/prime-harness`) carregam só o necessário |
| **Compress** | Sessão longa: compactar com foco ou passar para uma sessão nova com um resumo de handoff |

### Trabalho longo em sessões (método do guia de agentes do Avid)
Adotado em 30/11/2026, a partir do guia "Agents, agentic engineering, and harness engineering" (Avid, avidlive.ai):
- **Sessão inicializadora** (feita): `AGENTS.md`, `init.sh` determinístico, `progress.md` e `features.json` com as features ponta a ponta,
  todas começando como não passando.
- **Sessão de código** (todas as seguintes): ler `progress.md`, `AGENTS.md`, `features.json` e o `git log`; rodar `./init.sh`; pegar **uma**
  feature; implementar pelo fluxo do Spec Kit; verificar como uma pessoa; commitar citando o id; registrar no `progress.md`. Uma feature por
  sessão, árvore sempre compilando.
- **O modelo decide, o harness garante**: o que precisa ser sempre ou nunca vira regra que a máquina aplica (`.claude/settings.json` com
  negações e hook de parada que exige `pnpm validate`; CI com as mesmas checagens), não só texto aqui.
- **A lista de features não encolhe**: o `check:features` recusa feature apagada; só se marca passando com verificação real.
- **Revisor separado** antes de mesclar (lentes: dinheiro, auth e APIs, interface travada, fidelidade à spec, excesso de engenharia); nunca
  mesclar automaticamente branch de agente; checagens do CI só endurecem.
- Na construção do produto, o mesmo método vale para os agentes dos clientes (docs 28 e 36).

### Comandos do repositório
- `/prime-*` (carregar contexto de um subsistema), `/validate` (roda todos os portões, como o "ultimate validate"), e os do Spec Kit.
- Sub-agentes de projeto: **analista do código** (entende padrões antes de mudar) e **validador** (confere a etapa contra a spec e os portões).

## Parte 2 · Engenharia de contexto nos agentes dos clientes

As mesmas ideias, aplicadas ao WWA+ Harness (doc 10) e ao Context Fabric (doc 17):

| No projeto | Nos agentes do cliente |
|---|---|
| Regras globais enxutas | **Constituição base + ROUTER.md** (< 500 tokens), sempre carregados (docs 22 e 25) |
| Regras por área ativadas pelo caminho | **Regras sob demanda**: quando o agente toca uma entidade ou área (ex.: um título financeiro), as políticas daquela área entram no contexto; se não toca, não entram |
| Referência pesada lida por sub-agente | O papel **Bibliotecário** consulta manuais, contratos e políticas longas e devolve só o trecho útil |
| Exemplos | **Exemplos de ouro** (respostas aprovadas sem edição) por tipo de tarefa (doc 10) |
| Write | `state.md`, ledger e memória com escopo (docs 10 e 25) |
| Isolate | Workers e especialistas em sessões próprias (docs 09 e 26) |
| Select | Recuperação por lógica: índice → nó → seção → uma ligação (doc 25) |
| Compress | Compactação que só corta ou descarta; handoff portátil (docs 09 e 24) |
| Portões de validação | Contrato de conclusão e verificadores do Laboratório (docs 18 e 22) |

### Brief do agente
Para criar um agente (por prompt ou no Agent Studio), o WWA+ usa um **brief** no formato do `INITIAL.md`, preenchido em conversa:

| Seção | Pergunta |
|---|---|
| **Função** | O que o agente faz, para quem, e o que é sucesso |
| **Exemplos** | Bons exemplos do trabalho (respostas, documentos, casos reais) |
| **Documentos** | Onde está o conhecimento (políticas, manuais, sistemas conectados) |
| **Cuidados** | O que costuma dar errado, o que nunca fazer, quando chamar uma pessoa |

O brief gera a definição do agente, as regras da área, os exemplos de ouro e os primeiros cenários do Laboratório; antes de publicar, o
WWA+ mostra uma **nota de prontidão** (contexto suficiente? exemplos? cenários passando?).

## Ordem de construção

| Fase | Entrega |
|---|---|
| **E1 (agora)** | Contexto do repositório em três camadas, `examples/`, portões de validação e nota de confiança nos planos, `progress.md`, comandos `/prime-*` e `/validate` (incorporados à spec 001) |
| **MVP** | Brief do agente com nota de prontidão; regras sob demanda por área |
| **v0.2** | Bibliotecário consultando referências pesadas sob demanda em todas as áreas |

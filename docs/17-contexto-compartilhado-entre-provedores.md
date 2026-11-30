# 17 · Contexto compartilhado entre provedores

> Claude Code, Codex, OpenCode, Gemini, Hermes e o WWA+ Harness têm, cada um, seu próprio formato de instruções, skills, memória e
> sessão. O WWA+ mantém **uma fonte única de contexto** e a entrega a **qualquer provedor** no formato nativo dele, para que trocar de
> agente (ou usar vários ao mesmo tempo) não signifique começar do zero.

## Inspirações

| Peça | O que faz | O que trazemos |
|---|---|---|
| **AGENTS.md + CLAUDE.md** no repositório | Instruções do projeto lidas nativamente por Codex/OpenCode (AGENTS.md) e Claude Code (CLAUDE.md) | Espelhar as instruções canônicas do WWA+ nos arquivos nativos de cada agente |
| **OpenChamber** (MIT) | Interface desktop/web sobre um servidor OpenCode existente | Confirma o padrão "interface separada do servidor de agentes" que já adotamos (t3code) |
| **Zenox** (plugin do OpenCode) | Orquestra sub-agentes especializados, como **Explorer, Librarian, Oracle e UI Planner**, em paralelo, com modelo por agente configurável | **Roteamento por papel**: cada tarefa vai para o papel certo, com o modelo certo |
| **Memória via MCP** (memcontext e similares como memcp e Promem) | Memória persistente entre sessões e entre agentes, exposta por MCP, com `recall` no início da sessão | **Servidor MCP de memória do WWA+**, com escopos e governança |
| **Agent Orchestrator** (Apache-2.0), `skillbridge` | Copia as skills do usuário para cada sessão de agente que não as carrega sozinho (clones copy-on-write, com limite de tamanho) | **Ponte de skills** para todos os harnesses |

> Não encontrei um sub-agente "Inspector" na documentação pública do Zenox (os papéis publicados são Explorer, Librarian, Oracle e
> UI Planner); no WWA+ o papel de inspeção vira o **Revisor**.

## A camada: Context Fabric

```
                 ┌──────────────────── Fonte única de contexto (WWA+) ────────────────────┐
                 │ instruções do agente · políticas da organização · perfil da empresa      │
                 │ skills (SKILL.md) · memória com escopo · Cérebro da Empresa (doc 07)      │
                 │ histórico canônico da conversa (AppThread, doc 09)                       │
                 └───────┬───────────────┬───────────────┬───────────────┬────────────────┘
                         │               │               │               │
              Ponte de instruções   Ponte de skills   MCP de memória   MCP de contexto
                         │               │               │               │
       ┌─────────────────▼───────────────▼───────────────▼───────────────▼──────────────┐
       │ Claude Code: CLAUDE.md, .claude/skills · Codex/OpenCode/ACP: AGENTS.md, skills  │
       │ Gemini: GEMINI.md · Cursor: rules · Hermes e WWA+ Harness: nativo               │
       └─────────────────────────────────────────────────────────────────────────────────┘
```

### 1. Ponte de instruções
- As instruções do agente, as políticas da organização e um resumo do perfil da empresa têm **uma versão canônica** no WWA+.
- No workspace de cada agente, o WWA+ gera e mantém sincronizados os arquivos que cada provedor lê nativamente: `AGENTS.md` (Codex,
  OpenCode, agentes ACP), `CLAUDE.md` (Claude Code), `GEMINI.md`, regras do Cursor.
- Blocos gerados ficam marcados; o que a pessoa escrever fora deles é preservado. Mudanças valem na **próxima sessão** (cache de prompt intocável).
- Nunca coloca segredos nesses arquivos.

### 2. Ponte de skills
- Skills no padrão aberto **`SKILL.md`** (agentskills.io) são a fonte; o WWA+ as disponibiliza no diretório nativo de cada harness
  (ex.: `.claude/skills/`), por cópia copy-on-write quando o sistema de arquivos permite (ideia do `skillbridge` do Agent Orchestrator).
- Inclui skills da organização, dos Packs e as **aprendidas e aprovadas** pelo Learning Engine (doc 10).
- Limite de tamanho por sessão e só skills permitidas pela política do agente.

### 2a. Exportar para qualquer harness
- Agentes, skills e comandos têm **uma fonte só** no WWA+; **adaptadores gerados** escrevem o formato de cada harness (Claude Code, Codex,
  Cursor, OpenCode, Copilot, Gemini, Hermes, agentes ACP), como no `wshobson/agents` e no conversor do The Agency (doc 05).
- Cada adaptador **mapeia aliases de modelo** (`rápido`, `equilibrado`, `máximo`, `herdar`) para os modelos daquele harness, **traduz as
  permissões de ferramentas** quando o harness permite (e recusa exportar quando a permissão não tem equivalente), corta o corpo no limite
  do harness transbordando para `references/` e detecta colisão de nomes.
- Uma **matriz de capacidades** por harness (agentes, skills, comandos, hooks, permissões, MCP) decide o que exporta e mostra o que se perde.
- O CI gera os artefatos e roda **ida e volta nos CLIs reais**; ninguém edita um arquivo gerado.

### 2b. Router e índice
- Cada agente recebe o `ROUTER.md` e o `index.md` do seu escopo (doc 25) junto com as instruções, para encontrar o que precisa **sem ler o acervo
  inteiro**, seja qual for o harness (Claude Code, Codex, Hermes ou o WWA+ Harness).

### 3. Servidor MCP de memória
- Ferramentas `recall`, `remember`, `search_memory`, `forget` com **escopo** (contato, agente, time, organização, Enterprise).
- **`recall` automático no início da sessão** com orçamento de tokens; o agente chama mais quando precisa.
- Todos os harnesses (inclusive Claude Code e Codex) passam a lembrar o que outros agentes aprenderam, dentro das permissões.
- Escrita de memória por agentes externos entra como **candidata** no ledger de aprendizado (doc 10), nunca como verdade automática.
- LGPD/GDPR: exclusão de titular propaga para a memória.

### 4. Servidor MCP de contexto da empresa
- Expõe o perfil da empresa e as consultas ao modelo semântico (doc 07) a qualquer harness, com mascaramento e filtro por linha.

### 5. Histórico e transferência de sessão
- O histórico canônico (AppThread) e a retomada de sessões nativas com envio só do trecho faltante (doc 09) completam o compartilhamento.

## Roteamento por papel (inspirado no Zenox)

O coordenador (ou o próprio harness) roteia cada subtarefa para um **papel**, e cada papel tem modelo, ferramentas e limites próprios:

| Papel | Faz | Modelo típico |
|---|---|---|
| **Explorador** | Levanta dados: consulta CRM, ERP, planilhas, histórico | Rápido e barato |
| **Bibliotecário** | Busca em documentos, políticas, base de conhecimento e web | Rápido, com boa recuperação |
| **Oráculo** | Decisões difíceis, raciocínio longo, casos ambíguos | O mais forte disponível |
| **Planejador** | Divide o trabalho, monta o plano e o DAG de tarefas | Forte |
| **Executor** | Faz a ação: responde o cliente, lança no sistema, gera documento | Médio, com ferramentas de escrita |
| **Revisor (inspetor)** | Confere o trabalho de outro agente contra regras, políticas e critérios de aceite antes da aprovação humana | Forte e independente do executor |
| **Designer / redator** | Peças visuais, textos, apresentações | Especializado |

- Papéis rodam **em paralelo em segundo plano** quando independentes (como no Zenox).
- Os papéis são agrupados em **times de modelos prontos** (Econômico, Equilibrado, Máxima qualidade) e a revisão pode ser **cruzada entre fornecedores** com regra de consenso (doc [22](22-configuracao-dos-modelos.md)).
- Cada papel escolhe **modelo + esforço** (doc 22): esforço baixo para explorar, alto/máximo para Oráculo e Revisor.
- O mapa papel → modelo é configurável por organização e **aprendido** pelo Learning Engine a partir dos resultados.
- O Governor aplica orçamento por papel (o Oráculo é caro: só quando a dificuldade justifica).

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Ponte de instruções (AGENTS.md, CLAUDE.md), ponte de skills, servidor MCP de memória com escopos básicos, papéis Explorador/Executor/Revisor |
| **v0.2** | MCP de contexto da empresa, papéis completos com roteamento automático e modelo por papel, memória de agentes externos entrando como candidata no ledger |
| **v1** | Mapa papel → modelo aprendido, compartilhamento de memória entre organizações da mesma Enterprise com aprovação |

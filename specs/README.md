# Specs (Spec-Driven Development)

O WWA+ é construído com [GitHub Spec Kit](https://github.github.com/spec-kit/). Cada feature tem uma pasta
`specs/NNN-nome/` com:

| Arquivo | Conteúdo | Skill no Claude Code |
|---|---|---|
| `spec.md` | O quê e por quê: histórias de usuário, critérios de aceite, fora de escopo. Sem tecnologia. | `/speckit-specify` (+ `/speckit-clarify` opcional) |
| `plan.md` | Como: arquitetura, modelo de dados, contratos, riscos, aderência à constitution | `/speckit-plan` (+ `/speckit-checklist` opcional) |
| `tasks.md` | Tarefas pequenas, ordenadas e testáveis | `/speckit-tasks` (+ `/speckit-analyze` antes de implementar) |
| código | Execução das tarefas | `/speckit-implement`, depois `/speckit-converge` |

Os princípios estão em [`.specify/memory/constitution.md`](../.specify/memory/constitution.md) (edite com `/speckit-constitution`).

## Spec Kit instalado

Spec Kit `1.4.6` já está inicializado neste repo com integração Claude Code: skills em `.claude/skills/speckit-*`,
templates em `.specify/templates/` e scripts em `.specify/scripts/bash/`. Para reinstalar ou atualizar:

```bash
uvx --from git+https://github.com/github/spec-kit.git specify init --here --force --integration claude
```

(A flag antiga `--ai` foi renomeada para `--integration`.) A reinstalação não sobrescreve a `constitution.md`, mas confira o diff.

## Regra de fricção (constitution, art. I)

Toda `spec.md` deve ter uma seção **Fricção** (modelo em [docs/11](../docs/11-instalacao-e-friccao.md#modelo-de-checklist-de-fricção-para-cada-spec))
com o orçamento de passos, campos, decisões, tempo e ações fora do produto, e indicar o caminho de ouro testado em máquina limpa.

## Backlog de specs (ordem de construção)

A ordem segue as dependências. A **Uniq.chat é integrada como provedor de canais, nunca fundida** (ADR 040); seus documentos são
referência para as specs de fundação. O MVP tem **três frentes em paralelo** (ADR 025): **A · Desktop** (030–035), **B · Web** e
**C · Agentes de negócio na nuvem** (010–020), todas sobre a **Fundação** (001–009). Comece pela 001 e pela 002–003; a partir do
marco M2 as frentes andam juntas.

### Fundação (MVP)
| # | Spec | Depende de |
|---|---|---|
| 001 | **Fundação do monorepo**: pnpm/Turbo, contracts, adapters, lint de fronteiras, i18n (pt-BR, en, es), CI, Docker Compose de dev, **contexto do repositório em três camadas** (doc 27) | — |
| 002 | **Tenancy**: Parceiro → Enterprise → Organização → Workspace → ambientes live/test, RLS, auditoria | 001 |
| 003 | **Identidade e acesso (auth próprio)**: usuários, login, sessões, passkeys, 2FA (feita) | 002 |
| 004 | **Funções, roles e permissões**: catálogo de permissões, roles de sistema e customizados, funções que agrupam roles, atribuição com escopo (organização ou workspace), `authz.can()` em API, UI e CLI (era parte da 003; times e departamentos foram para a 133) | 003 |
| 005 | **Planos, cobrança e créditos**: titular do plano, conta de cobrança (Enterprise ou organização), ledger, tarifas, orçamentos em cascata, **orquestrador multi-provedor** (Stripe, Asaas, Pagar.me…), PIX, Pix Automático, boleto | 002, 003 |
| 006 | **Model gateway agnóstico**: catálogo por capacidades, provedores diretos, gateways, OpenAI/Anthropic-compatible, self-hosted, BYOK, metering | 001, 005 |
| 007 | **API pública + sandbox**: OpenAPI, versão por data, chaves com escopo/ambiente, idempotência, webhooks, simuladores de canal | 002, 003 |
| 008 | **Backoffice**: app admin, funções de staff, tenants, créditos, planos, tarifas, catálogo de modelos, impersonação auditada | 003, 005, 006 |
| 009 | **White-label**: marca, domínio, e-mail, planos do parceiro, tema dinâmico nos apps | 002, 005 |

### Frente C · Agentes de negócio na nuvem (MVP) · e telas correspondentes da Frente B · Web
| # | Spec | Depende de |
|---|---|---|
| 010 | **Execuções duráveis na cloud**: lease/fencing, filas, traces, integração com o WWA+ Harness (041+) | 006 |
| 011 | **Personalização de agentes**: identidade, avatar, estilo, comportamento | 010 |
| 012 | **Contexto da empresa v1**: perfil (site + CNPJ), Modelo Canônico v1, planilhas, conectores nuvem, skills geradas de leitura | 010 |
| 013 | **Conhecimento (RAG)**: upload, URL/sitemap, Drive, busca híbrida, citações | 010 |
| 014 | **Canal WhatsApp** (Cloud API + Embedded Signup) e **webchat** | 010 |
| 015 | **Inbox, handoff, aprovações e políticas de ação** | 004, 014 |
| 016 | **Skills e integrações**: MCP client, HTTP/OpenAPI, provedores agregadores, Calendar/CRM | 010 |
| 017 | **Packs**: formato, instalação, perguntas de setup; Atendente, SDR, Agendamento | 012–016 |
| 018 | **Onboarding "15 minutos"** (agente) e **"3 passos"** (contexto) | 012, 017 |
| 019 | **CLI `wwa` e SDK** (`init`, `dev`, `test`, `deploy`, `connect`) | 010, 017 |
| 020 | **Observabilidade e ROI** | 010 |

### Frente A · WWA+ Desktop (MVP) · ver [docs/08](../docs/08-workspace-desktop.md)
| # | Spec | Depende de |
|---|---|---|
| 030 | **Shell desktop e host local** (começa com spike: reaproveitar do OpenMausBot, dos pacotes do t3code ou construir, módulo a módulo; ADR 095): Electron, preload tipado, SQLite, projeções, login na organização e políticas básicas | 001, 002, 003 |
| 031 | **Drivers de agente**: contrato, Claude (Agent SDK), Codex (App Server), ACP (registro, detecção, download verificado), runtime WWA+ | 030, 006 |
| 032 | **Workspace e conversa por agente**: pasta, criação por prompt, memória, compactação, níveis de permissão, broker | 031 |
| 033 | **Filas locais e transferência de arquivos** | 032 |
| 034 | **Navegador embutido**: perfil por agente, ferramentas CDP, takeover | 032 |
| 035 | **Mensagens entre agentes**: servidor MCP `team`, delegação, proteção contra loops | 033 |

### Frente D · Mobile e controle remoto (MVP) · ver [docs/09](../docs/09-orquestracao-e-controle-remoto.md)
| # | Spec | Depende de |
|---|---|---|
| 036 | **Orquestrador do host com event sourcing** (decisão pura, EventSink, outbox, EffectWorker) | 030 |
| 037 | **`client-runtime` compartilhado** (supervisor de conexão, registro de ambientes, outbox de comandos, sync por revisão) | 001 |
| 038 | **Relay WWA e auth de ambiente** (túnel de saída, sessões com escopo, DPoP, pareamento QR/LAN, aprovação de dispositivo) | 003, 036 |
| 039 | **App mobile MVP** (ambientes, roster, conversa, caixa de aprovações, parar agente) | 037, 038 |
| 040 | **Push e notificações** (selado por dispositivo, termina/falha/pede aprovação) | 039 |
| 066 | **Colaboração entre agentes**: coordenador × orquestrador, ferramentas MCP (`delegate_task`, `ask`, `reply`, `report_done`) e CLI + skill, Run/Task (DAG)/Dispatch (fencing)/Worker, mailbox que acorda, decision gates, crew | 036 | Núcleo no MVP · completo v0.2 |
| 068 | **Transferência de contexto** (AppThread × ProviderThread com cursor, retomada de sessão nativa com delta, handoff portátil) | 036, 031 | MVP |
| 069 | **Isolamento de tarefas de negócio** (rascunho transacional, travas por recurso, revisor obrigatório, execução comparativa) | 066 | v0.2 |
| 070 | **Runs como modelo** (fluxos em TS e Flow Builder compilando para DAG de Tasks; Runs determinísticos, agênticos e híbridos nos Packs) | 066, 024 | v0.2 |
| 071 | **Context Fabric**: ponte de instruções (AGENTS.md, CLAUDE.md, GEMINI.md), ponte de skills, servidor MCP de memória com escopos e recall no início, MCP de contexto ([docs/17](../docs/17-contexto-compartilhado-entre-provedores.md)) | 044, 031 | MVP |
| 072 | **Roteamento por papel** (papéis, modelo e orçamento por papel, paralelo em segundo plano) | 066, 043 | MVP básico · v0.2 |
| 073 | **Constituição da empresa e compilador de política** (camadas, instruções, regras do Governor, juiz, aplicação a agentes externos) ([docs/18](../docs/18-harness-personalizavel.md)) | 043, 071 | MVP |
| 074 | **Laboratório de conduta** (cenários adversariais, avaliação, comparação, bloqueio de regressão, canary, adesão) e piloto | 073, 046 | Piloto no MVP · completo v0.2 |
| 075 | **Adaptadores de harness** (LoRA + RL em tarefas verificáveis; plataforma, Pack e empresa com consentimento; super-adaptador) | 073, 074 | v1 (adaptadores públicos para Hermes/OpenCode na v0.2) |
| 076 | **Fábrica de adaptadores** (receita da HF: política com multi-LoRA no gateway, um sandbox da WWA+ Cloud por rollout com o harness sem modificação, gateway gravando traces, Governor/juiz checando tool calls, verificadores do Laboratório e resultados de negócio como recompensa, TRL AsyncGRPO, canary) | 074, 006, 053 | Piloto v0.2 · por empresa v1 |
| 076b | **Ambientes de RL de negócio** (replays com consentimento, cenários do Laboratório, conjuntos por Pack; triagem; as quatro checagens de validação do verificador; checagem de dificuldade; conjunto de avaliação separado) | 074, 076 | v0.2 |

### Multiplayer e compartilhamento (transversal) · ver [docs/19](../docs/19-multiplayer-e-compartilhamento.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 077 | **Sessões multiplayer** (assistir/dirigir, autoria e identidade por mensagem, @menção, esperando por quem, consumo por pessoa; depois passar a posse, bifurcar, threads privadas, takeover) | 004, 036 | MVP · v0.2 |
| 078 | **Acervo do time** (agentes, skills, Runs, constituições compartilhados por time/departamento; fork, publicação com revisão) | 077, 045 | MVP · v0.2 |
| 079 | **Check-ins, vigiar eventos, conversas laterais e /recap com fontes** | 036, 065 | MVP (check-ins) · v0.2 |
| 080 | **Entregáveis e artefatos** (aba de artefatos, comentários por trecho, rastreabilidade, transcript visual, quadro branco) | 077 | MVP (artefatos) · v0.2 · v1 |
| 081 | **Segredos na saída e chaves do time** (proxy com marcador, chaves do time, pool com failover, credenciais curtas com aprovação) | 054 | MVP · v0.2 · v1 |
| 082 | **O agente opera o WWA+ e personalização da interface** (comandos de app, cartões de confirmação, Cmd+K, seções, status, atalhos) | 055 | v0.2 |

### Plataforma 2027 · ver [docs/20](../docs/20-plataforma-2027.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 083 | **Definição × instância × sessão e camada de atores** (spike de biblioteca de atores em TS) | 036, 041 | MVP (separação) · v0.2 (atores) |
| 084 | **Filesystem da organização com RBAC** (montagem em qualquer ambiente, versão por diretório, modelos de permissão) | 003, 053 | MVP · v0.2 |
| 085 | **Conversa como objeto de primeira classe** (publicação por ferramenta, várias sessões e canais na mesma conversa, sessão como inspeção) | 036 | MVP |
| 086 | **Listeners e monitores sob demanda** (fontes, filtros determinísticos e por modelo, escopo, prazo, orçamento) | 065, 079 | MVP · v1 |
| 087 | **Workflows como código** gerados por agentes, com visualização (substitui a autoria visual da 024) | 066, 070 | v0.2 |
| 088 | **Apps da empresa** (apps padrão forkáveis, apps de revisão no inbox, contêineres, isolamento, mescla de atualizações) | 084, 080 | v0.2 · v1 |
| 089 | **Ambientes N × M** (snapshot, clone, enxames, configuração pelo agente) | 053 | v0.2 · v1 |
| 090 | **Sistema de plugins do host** (manifesto, permissões, worker JSON-RPC por stdio, páginas na interface, elevação) | 030 | v0.2 |
| 091 | **Vocabulário canônico e conformidade dos drivers** (tradutores fora do núcleo, falha fechada, verificador no CI, status em três níveis) | 031 | MVP |
| 092 | **Esforço e interruptores do provedor** (roteamento por modelo + esforço, catálogo de padrões, modelo que respondeu, política de fallback por papel) ([docs/22](../docs/22-configuracao-dos-modelos.md)) | 006, 072 | MVP |
| 093 | **Constituição base, contrato de conclusão e linter da constituição** | 073, 074 | MVP (base e contrato) · v0.2 (linter) |

### Galeria · ver [docs/23](../docs/23-galeria-skills-e-agentes.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 094 | **Galeria e replicar** (catálogo, cards, teste no sandbox, fork para a organização, setup, conexões, selos, segurança, mescla de atualizações) | 017, 084, 078 | MVP · v0.2 |
| 137 | **Vitrine única da Galeria** (abas Agentes, Times, Skills, Apps, Conexões, Workflows e Conduta; filtros por área, setor e país; experimentar antes de instalar; versões com hash e revisão; recibos de instalação; manter ou trocar ao atualizar; depois páginas públicas e perfis de quem publica) | 094, 129 | MVP · v0.2 |
| 095 | **Agentes de conteúdo e social media** (vídeos curtos no modelo MoneyPrinterTurbo, social media manager, agendador de conteúdo; depois posts, carrosséis, blog e newsletter) | 094, 057 | MVP · v0.2 |
| 096 | **Agentes de prospecção e vendas** (Prospector, SDR; depois extrator de leads na web, vendedor assistente, higienizador de CRM) com regras de conduta embutidas | 094, 064 | MVP · v0.2 |

### Cérebro e decisões · ver [docs/24](../docs/24-cerebro-wiki-viva.md) e [docs/22](../docs/22-configuracao-dos-modelos.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 097 | **Wiki viva da empresa** ([spec](097-cerebro/spec.md)) (raw/wiki/projects, página por entidade, recibos, ingestão, busca texto + links, /health) | 084, 012 | MVP |
| 098 | **Segundo cérebro pessoal** (privado, promoção para o time, exportação completa em arquivos simples, diagnóstico de memória) | 097 | v0.2 |
| 099 | **Modelos de decisão** (Jev e similares no gateway; filtros, juiz, roteamento, gates; LLM juiz em amostras) | 006, 092 | MVP |
| 100 | **Mapa Vivo** (lentes de conhecimento e trabalho, modelos por setor, propostas com recibo, revisão em cartas, pergunte ao mapa, visão em lista; depois jardim, missões, simulação e replay) ([docs/25](../docs/25-grafos-faceis-e-ludicos.md)) | 097, 066 | MVP · v0.2 |
| 101 | **Motor de recuperação do Cérebro** (ROUTER.md, index.md automático, nós de uma ideia, ligações com propósito, state.md, recuperação por lógica antes do modelo, linter e /health, benchmark acervo cru × grafo com medidor de economia) | 097 | MVP |

### Time base · ver [docs/26](../docs/26-time-base-de-agentes.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 102 | **Time base MVP**: Chefe, Atendimento, Comercial, Vendas, Marketing, Finanças, Administrativo, RH (definição, constituição da área, skills, workflows, apps, listeners, métricas) | 094, 073 | MVP |
| 103 | **Agentes transversais**: Assistente pessoal (lembretes, agenda, tarefas, triagem, resumo), Tarefas em massa (lotes com prévia, amostra e aprovação), Comunicações (interna e externa com aprovação) | 102, 086 | MVP |
| 104 | **Áreas v0.2 e v1**: Sucesso do cliente, Inteligência, Contábil · Fiscal, Compras, Jurídico, TI, Projetos; depois Logística, Produção, Qualidade | 102 | v0.2 · v1 |
| 105 | **Sugestão do time no onboarding** (áreas sugeridas pelo site, CNPJ e conexões; apresentação do time pelo Chefe) | 018, 102 | MVP |
| 106 | **Brief do agente e regras sob demanda** (brief em quatro seções com nota de prontidão; políticas da área carregadas quando o agente toca a área) ([docs/27](../docs/27-engenharia-de-contexto.md)) | 102, 071 | MVP |
| 067 | **Bots em ferramentas de trabalho** (Slack, Teams, Linear, GitHub, Google Chat) | 036, 057 | v0.2 |

### Harness como backend (UHP) · ver [docs/09](../docs/09-orquestracao-e-controle-remoto.md#harnesses-como-backends-plugáveis-compatível-com-uhp)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 107 | **API pública de tarefas compatível com o UHP** (`/v1/responses` com `agent_id`/`harness_id`, SSE, continuação, arquivos, cancelamento, falhas, idempotência, trace W3C, segredos por referência com mascaramento) e suíte de conformidade no CI · **[primeira fase feita: tarefas, stream, continuação, arquivos, cancelamento, idempotência e suíte própria](107-api-de-tarefas/spec.md)** | 007, 031, 091 | MVP |
| 108 | **Matriz de verificação de harness** (5 cenários × 4 regras em código) que libera harness e modelo no catálogo, e **benchmark por tarefa de negócio** que alimenta o roteamento | 031, 091, 092 | MVP |
| 109 | **Memória por tipo de agente** (fatos por pessoa, grafo temporal, lições, notas, nenhuma; motivo exibido; adaptadores para motores externos) e **execuções gravadas** na Galeria | 097, 094 | MVP · v0.2 |

### Harness, loop e grafo · ver [docs/28](../docs/28-harness-loop-grafo.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 110 | **Contrato de tarefa e evidência** ("concluído quando", força da evidência no contrato de conclusão, verificação escrita antes e que falha no estado atual, feedback esperado × visto, cerca e becos, tetos e escalada no resultado repetido) | 043, 093 | MVP |
| 111 | **Portões pelo preço de desfazer e recibos assinados** (preço declarado por ferramenta e ação de conector, desconhecido = sem desfazer, pessoa assina a regra ou a ação, recibo assinado por ação com efeito) | 015, 043, 073 | MVP |
| 112 | **Linter de grafos** (aresta exige dependência de dados, nós aprovados congelados e reexecução só do nó que falhou, nós determinísticos, contexto próprio por trabalhador, sugestão de colapsar em loop; anatomia obrigatória de listeners e rotinas) | 070, 086, 087 | v0.2 |
| 113 | **Diagnóstico por camada e lições na camada dona** (classificador de falhas, lição só em prompt marcada como fraca) | 044, 046 | v0.2 |
| 114 | **Exportar agentes e skills para outros harnesses** (fonte única, adaptadores gerados, aliases de modelo, tradução de permissões, matriz de capacidades, ida e volta nos CLIs reais) | 071 | v0.2 |
| 115 | **Selo Verificado e times por cenário** (juiz determinístico, casos públicos e ocultos, armadilha, parar e perguntar, intervalo de Wilson; times Completo/Sprint/Micro com roster e handoff padrão) | 094, 074, 102 | v0.2 |

### Servidor MCP e fábrica de conhecimento · ver [docs/29](../docs/29-servidor-mcp.md) e [docs/24](../docs/24-cerebro-wiki-viva.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 116 | **Servidor MCP do WWA+** (endpoint e `wwa mcp`, OAuth com registro dinâmico, código de pareamento, chaves escopadas, consentimento com workspace/ambiente/escopo, conjuntos Manual, Agentes, Tarefas, Inbox e Emergência, escrita pelo preço de desfazer, guarda de resposta, tools geradas dos contratos e teste que executa todas) | 003, 007, 107 | MVP (E2) |
| 117 | **Fábrica de conhecimento** ([spec](117-fabrica-de-conhecimento/spec.md)) (`sinalizar_conhecimento`, Curador noturno e sob demanda, guias de acesso a dados, régua de aprovação por tipo de mudança, métricas de lacunas) | 097, 045, 012 | MVP (E3) |

### Interface · ver [docs/30](../docs/30-interface-e-design.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 118 | **Design system WWA no código** (`packages/ui`, tokens Roxo/Papel + camada white-label, shadcn redesenhado, AI Elements, ícones de vidro, fontes auto-hospedadas, Storybook, regressão visual e acessibilidade) · **[interface da conversa feita: barra lateral, início, conversa e celular](118-interface-conversa/spec.md)** | 001 | MVP (E1 base · E6 completo) |
| 119 | **Agentes animados** (`@wwa/agents-render` web e mobile, 18 formas, 12 expressões ligadas aos estados reais, versão estática e de movimento reduzido) | 118, 091 | MVP (E5) |
| 120 | **Componentes próprios e UI gerada** (aprovação, contrato de conclusão, presença, roster, mapa do Run, ledger, consumo; catálogo tipado para UI gerada pelos agentes) | 118 | MVP (E4–E6) |

### Artefatos e mini apps · ver [docs/31](../docs/31-artefatos-e-mini-apps.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 121 | **Artefatos de tipo** (documento, apresentação, planilha, relatório, painel, página), aba de artefatos, versões, comentários por trecho, exportação para formatos de escritório | 118, 097 | MVP (E5) |
| 122 | **Runtime de mini apps** (origem própria, sandbox, ponte, capacidades declaradas e aprovadas, verificações antes de entregar) | 121, 111 | MVP (E6) |
| 123 | **Publicação externa** (links com validade, login por link mágico, domínio white-label, envio pela Uniq, checagem de dados sensíveis, aprovação) | 122, 009, 063 | MVP (E6) |
| 124 | **Promoção a app da empresa e Galeria de mini apps** (fork, mescla de atualizações, modelos por área) | 122, 094 | v0.2 |

### Time ao vivo · ver [docs/32](../docs/32-time-ao-vivo.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 125 | **Projeção do time ao vivo + Órbita + Lista** (nós, arestas, filas e gargalos, painel lateral compartilhado com a tela de controle, modo TV) | 091, 119 | MVP (E6) |
| 126 | **Escritório isométrico e replay** (salas por área, deslocamento com sentido, balões, visitas das pessoas, dia e noite, replay do dia e de Runs) | 125 | v0.2 |

### Integrações e MCP · ver [docs/33](../docs/33-integracoes-e-mcp.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 127 | **Gateway MCP** (identidade, credenciais na saída, permissões, portões, conjuntos por agente, fixação de definições com quarentena, conteúdo não confiável, confiabilidade, rastro) + **cliente MCP remoto com OAuth plug and play** (RFC 9728, CIMD, registro dinâmico, PKCE, RFC 8707) | 016, 081, 111 | MVP (E4) |
| 128 | **Adaptador de agregadores** (Composio padrão, Pipedream Connect; apps OAuth próprios e white-label) | 127, 009 | MVP (E4) |
| 129 | **Catálogo e tela de conexões** (espelho do registro de MCP, cartões, selos, revisão de tools, saúde, alertas, saída de pessoas) | 127, 057 | MVP (E4) |
| 130 | **Servidores MCP locais** em sandbox na WWA+ Cloud e no desktop | 127, 053 | v0.2 · depois do núcleo |

### Times de modelos · ver [docs/22](../docs/22-configuracao-dos-modelos.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 131 | **Times de modelos prontos** (Econômico, Equilibrado, Máxima qualidade e personalizados; classes resolvidas pelo catálogo; por agente, Run e workspace; custo e taxa de sucesso medidos; mínimo imposto pela política) · **[primeira fase feita: catálogo, chave por workspace, times e custo estimado](131-curadoria-modelos/spec.md)** | 092, 108 | MVP (E3) |
| 132 | **Revisão cruzada entre fornecedores** ([spec](132-revisao-cruzada/spec.md)) (revisores de fornecedores distintos em contextos separados, regra de consenso, obrigatória em ações sem desfazer, custo separado e medida de quem pegou o quê) | 110, 111, 131 | MVP (E3) |

### Agentes como membros · ver [docs/34](../docs/34-agentes-como-membros.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 133 | **Diretório de membros com agentes** (modelo de dados, **times e departamentos** com árvore, visibilidade, acesso a workspaces e posse de recursos (vindos da 004), responsável obrigatório, função pelo mesmo sistema de roles, times e departamentos, "trabalha para", interseção de permissões, atribuição de quem fez o quê, ciclo de vida e passagem quando o responsável sai) | 002, 004 | MVP (E1 modelo · E5 telas) |
| 134 | **Visões de convivência** (Feito para mim, Meus agentes, página do time com pessoas e agentes, organograma, relatório semanal do agente com avaliação) | 133, 102 | MVP (E5–E6) |

### Ilha e fila de atenção · ver [docs/35](../docs/35-ilha-e-fila-de-atencao.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 135 | **Fila de atenção** ([spec](135-fila-de-atencao/spec.md)) (projeção por pessoa, prioridade, resolver em um lugar e sumir de todos; alimenta inbox, push, Live Activity e Android) | 015, 040, 134 | MVP (E4) |
| 136 | **Ilha do desktop** (estados, ações rápidas com portões, Touch ID e Windows Hello, proteção contra captura de tela, ajustes, cuidados por sistema; pílula na web) | 135, 030, 119 | Com o desktop, depois do núcleo |

### Criação fluida · ver [docs/36](../docs/36-criacao-fluida.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 138 | **Criação de agente em conversa** (frase → cartão de prévia → até 3 perguntas → conexões → teste → publicar; a partir de documento; editar em linguagem natural com antes e depois) · **[primeira fase feita: do objetivo à publicação, com apps no fluxo](138-criacao-guiada/spec.md)** | 106, 133 | MVP (E5) |
| 139 | **Workflow descrito em linguagem natural** (código como fonte, cartões verticais editáveis, ramos legíveis, simulação sem efeitos, avisos em palavras) | 087, 112 | MVP (E6) |
| 140 | **Me observe fazendo** (aprender skill ou workflow por demonstração) | 138 | v0.2 |

### Ajustes e telas de gestão · ver [docs/37](../docs/37-ajustes-e-telas-de-gestao.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 141 | **Agenda dos agentes** (rotinas e escutas por agente, time e departamento; histórico com nota de cada execução; fuso) | 024, 086 | MVP (E6) |
| 142 | **Uso de modelos** (por provedor, modelo, agente, time e pessoa; estimativa; alertas e tetos) · **[primeira fase feita: por fornecedor, modelo e agente](142-uso-de-modelos/spec.md)** | 092 | MVP (E2 base · E6 painel) |
| 143 | **Biblioteca de arquivos e armazenamento** | 121 | MVP (E6) |
| 144 | **Importar de outras plataformas** (OpenBot, OpenClaw, Claude Code, Codex; depois n8n e CrewAI) | 138 | v0.2 |
| 145 | **Exportar e importar a organização** (nuvem ↔ self-host, backup, sem credenciais) | 002 | v1 |
| 146 | **Cofre ampliado e perfis de navegador por agente** (logins, contatos, cartões com aprovação) | 081 | v0.2 |
| 147 | **Estrutura de Ajustes** (seções por hierarquia, padrões dos agentes, tela de memória, tela remota de ambientes, recursos em teste) | 004, 044 | MVP (E6) · v0.2 |

### Busca, adicionar e Batedor · ver [docs/38](../docs/38-buscar-adicionar-e-batedor.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 148 | **Adicionar skill e busca unificada** (pedido, link, arquivo ou Galeria → cartão com custo de contexto e verificações → experimentar → ativar; busca em linguagem natural na empresa, Galeria e mercado; política para não verificados) | 137, 045 | MVP (E5) |
| 149 | **Batedor** (curadoria contínua com fila no backoffice; busca sob demanda; licença, segurança, conversão, testes, curadoria humana, acompanhamento da origem) | 148, 115 | MVP (E5 sob demanda) · v0.2 |

### Lacunas do OpenBot · ver [docs/39](../docs/39-openbot-mapeado.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 150 | **Extensão de navegador** (painel lateral no Chrome e no Edge; compartilhar aba com o agente com interruptor, escopo e portões) | 037, 038 | v0.2 |
| 151 | **Tabelas da organização** (dono da estrutura, permissões por time, auditoria, versões, exportação; acesso pelo Gateway) | 084, 127 | MVP (E6) |
| 152 | **Fila de mensagens e conversas paralelas** (direcionar ou enfileirar, fila editável com motivo, várias conversas por agente com limite e justiça por organização, cadeia de quem pediu) | 033, 066 | MVP (E3) |
| 153 | **Operação de SaaS** (página de status pública, canary e liberação gradual de releases, "O que há de novo" no idioma, estados vazios com amostras) | 008, 049 | v0.2 |

### Voz · ver [docs/40](../docs/40-voz-e-motor-de-fala.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 154 | **Motor de fala WWA+** (Whisper na nossa GPU em lote e tempo real, detecção de voz, síntese aberta, vocabulário da empresa, roteamento entre motor próprio, conta conectada ao agente e aparelho, franquia por plano, uso no painel) | 006, 142 | MVP (E4 transcrição · E5 síntese) |
| 155 | **Voz nos agentes** (áudios dos canais, ditado, respostas em áudio, visualizador em grade de losangos a partir do LiveKit Agents UI; depois conversa ao vivo, reuniões e ligações, Falar com o WWA+, Whisper local no desktop) | 154, 063 | MVP (E4–E5) · v0.2 · v1 |

### Raspagem e navegação · ver [docs/41](../docs/41-raspagem-navegacao-e-proxies.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 156 | **Raspagem com Crawl4AI e proxies personalizados** (worker Python com Crawl4AI, `web.scrape` com Markdown, título e links, guarda SSRF, auditoria, perfis de proxy por workspace com credenciais cifradas e teste, `wwa raspar`; depois rastreamento, extração, monitoramento, navegação interativa e CloakBrowser opcional) | 002, 003 | MVP (E2) · v0.2 |

### Hosts compartilhados, VPS e Auditoria e Uso · ver [docs/42](../docs/42-hosts-compartilhados-vps-e-auditoria.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 157 | **Hosts da organização compartilhados** (host com dono pessoa ou organização, pareamento por código, acesso por pessoa, time e departamento com usar, operar e administrar, cofre local de credenciais, túnel só de saída com relay que não lê conteúdo, sessões com escopo, política de acesso remoto, auditoria de sessões) | 004, 133, 010 | MVP (E3) |
| 158 | **VPS plug and play** (instalar com um comando, criar a VPS na conta do provedor do cliente com cloud-init, saúde e atualização do host, limites por agente, vários harnesses e modelos no mesmo host) | 157 | MVP (E3) · v0.2 |
| 159 | **Auditoria e Uso** (atividade, uso por pessoa, consumo por modelo, agente, time e host, alertas, exportação e SIEM, retenção por plano) | 005, 142, 157 | MVP (E6) |

### Admin, usuários e infra a partir da Uniq · ver [docs/43](../docs/43-uniq-admin-usuarios-e-infra-mapeados.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 160 | **Bloqueio em cascata** (organização e usuário, sessões derrubadas, agentes, rotinas, canais e webhooks pausados, motivo e aviso; limites de tentativa fora da memória) | 003, 008 | MVP (E6) |
| 161 | **Comunicados** (faixa e modal no app por público, período e idioma, com leitura registrada) | 008 | v0.2 |
| 162 | **Controle de recursos** (plano, módulo do workspace, recurso beta e permissão numa decisão só, consultada por telas, API e agentes) | 004, 005 | MVP (E6) |
| 163 | **Parada de emergência** (global, por organização, agente e canal; pausa execuções, rotinas, envios e webhooks; retomada com registro) | 008, 043 | MVP (E3) |
| 164 | **Entrada por usuário, celular e link** (nome de usuário, celular com código, link mágico, esqueci a senha que encerra as outras sessões, super admin com usuário pelo env) | 003 | MVP (E1) |
| 165 | **Convites** (individual e em lote com prévia, reenvio, revogação, validade, papel e time no convite) | 003, 004, 133 | MVP (E1) |
| 166 | **Exclusão lógica e lixeira** (molde de tabela, gatilho que arquiva exclusões físicas, verificação no harness, lixeira com restauração) | 002 | MVP (E2) |
| 167 | **Backup e restauração** (backup contínuo do Postgres, restauração a um ponto no tempo, teste automático mensal, runbook) | 001 | MVP (já) |
| 168 | **Auditoria automática e erro seguro** (middleware que registra toda mutação, filtro central de erro técnico na API e no SDK) | 002, 007 | MVP (E2) |
| 169 | **Armazenamento de objetos** (S3 compatível, MinIO no compose, links assinados, limites por plano) | 001, 005 | MVP (E4) |
| 170 | **O agente usa o que guardou** (anotações nas instruções, "sempre lembrar", consulta e correção de tabelas com a permissão do agente e a de quem pediu, leitura da biblioteca) | 101, 141, 147, 151, 152 | MVP (E6) |

### Frente H · WWA+ Harness (MVP base, evolui na v0.2) · ver [docs/10](../docs/10-harness-wwa.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 041 | **Kernel do harness** (loop portado do desenho do Hermes, ferramentas, MCP, sub-agentes, servidor ACP) | 006 | MVP |
| 042 | **Context Manager** (orçamento, compactação, cache preservado, recuperação de memórias/skills/contexto) | 041 | MVP |
| 043 | **Governor e Supervisor** (créditos, políticas, aprovações, detecção de loop, fallback, escalonamento) | 041, 005 | MVP |
| 044 | **Memória com escopo e ledger de aprendizado** | 041 | MVP |
| 045 | **Registro de skills** (SKILL.md versionado, agentskills.io) e candidatos com revisão humana | 044 | MVP |
| 046 | **Verificação do aprendizado** (replay, evals, modo sombra, canary, rollback automático) | 045 | v0.2 |
| 047 | **Autonomia conquistada** (N0–N3 por tipo de tarefa) | 043, 046 | v0.2 |
| 048 | **Aprendizado organizacional** (subir de escopo, servidor MCP de memória para agentes externos) | 046 | v0.2 |

### Plug and play (transversal) · ver [docs/11](../docs/11-instalacao-e-friccao.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 049 | **Distribuição e instalação**: instaladores por SO, brew/winget, `get.wwa.plus`, assinatura e notarização, atualização silenciosa com rollback, `wwa doctor` | 001, 030 | MVP |
| 050 | **Caminhos de ouro e funil**: testes em máquinas limpas no CI bloqueando release, telemetria de instalação e onboarding | 001 | MVP |
| 051 | **Detecção automática**: agentes instalados, modelos locais, proxy/certificados, locale, dados por CNPJ/site | 031 | MVP |
| 052 | **Implantação corporativa**: pacote MDM/GPO, política gerenciada assinada, SCIM | 028 | v1 |

### Harness, local e credencial (transversal) · ver [docs/12](../docs/12-harness-local-credencial.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 053 | **WWA+ Cloud: ambientes gerenciados** (sandbox isolado, volume criptografado, hibernação, rede, adaptadores de sandbox) | 030, 038 | MVP |
| 054 | **Credenciais**: cofre BYOK, login de assinatura pelo fluxo oficial (inclusive código de dispositivo pelo celular), matriz de termos | 003, 031 | MVP |
| 055 | **Seleção de harness, local e credencial** na UI de desktop, web e celular, com políticas da organização | 053, 054 | MVP |
| 056 | **Continuar na nuvem**: mover/espelhar agente entre ambientes com handoff de contexto | 053 | v0.2 |

### Conexões e global (transversal) · ver [docs/13](../docs/13-conexoes-canais.md) e [docs/14](../docs/14-global-idiomas-paises-moedas.md)
| # | Spec | Depende de | Fase |
|---|---|---|---|
| 057 | **Hub de conexões** (catálogo, modos, saúde, conexão ↔ agente, permissões, auditoria) | 014 | MVP |
| 058 | **WhatsApp não oficial** pelo provedor Uniq (opt-in do admin, aceite de riscos, migração para oficial) | 057, 063 | MVP |
| 059 | **Sites**: widget, plugin WordPress, detecção de plataforma, verificação, site como conhecimento | 057, 013 | MVP |
| 060 | **Redes sociais**: Instagram/Facebook (DM, comentários), Google Business Profile, publicação com aprovação | 057 | v0.2 |
| 061 | **Organizações por país e compliance** (BR, US, UE: identificação, LGPD/GDPR/CCPA, termos, região de dados) | 002 | MVP |
| 062 | **Multimoeda e impostos** (preços por moeda, valor + ISO 4217, câmbio datado, NFS-e/sales tax/VAT) | 005 | MVP (impostos UE/EUA na v0.2) |
| 063 | **Integração Uniq** (provedor de canais): `uniq-client`, modos gerenciado e "traga sua conta", mapeamento de tenancy, webhooks, consumo, saúde e outbox ([docs/15](../docs/15-uniq-no-fluxo.md)) | 057 | MVP |
| 064 | **Context Pack Uniq** (contatos, negócios, produtos, pedidos, cobranças, tickets, agenda, conversas → Modelo Canônico) ([docs/16](../docs/16-conta-uniq-conectada.md)) | 063, 012 | MVP básico · v0.2 completo |
| 065 | **Ações, gatilhos e resultados da Uniq** (skills do MCP com grupos de permissão, webhooks como gatilhos, resultados como sinais de aprendizado e ROI, regra de dono da conversa) | 063, 044 | MVP · v0.2 |

### Depois do MVP
| # | Spec | Fase |
|---|---|---|
| 021 | **WWA Connector** (on-prem, túnel só de saída, SQL Server/PostgreSQL/MySQL) | v0.2 |
| 022 | **Auto-descoberta e Context Packs** (Protheus, Sankhya), mascaramento e filtro por linha | v0.2 |
| 023 | **App mobile** (inbox, aprovações, push, chat) | v0.2 |
| 024 | **Rotinas** (agendadas e por evento; tela na Agenda dos agentes, spec 141; workflows completos na 087 e 139) | v0.2 |
| 025 | **Evals e regressão** | v0.2 |
| 026 | **Desktop v0.2**: chats compartilhados, rotinas no host, host headless, relay para web/mobile, inventário e kill switch | v0.2 |
| 027 | **Self-host e licenciamento** (Compose/Helm, chave de licença, entitlements) | v1 |
| 028 | **SSO/SCIM e governança enterprise** (OIDC e SAML com Entra, Okta e Google; SCIM que desliga a pessoa; antecipado para a v0.2 porque compradores corporativos pedem na primeira reunião) | v0.2 |
| 029 | **Escrita via API com aprovação, CDC, modo analista** | v1 |

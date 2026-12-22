# 18 · Harness personalizável: a conduta da empresa dentro dos agentes

> **Tese:** no futuro, o diferencial não é ter agentes, é ter agentes que **se comportam como a empresa se comporta**. O WWA+ permite que
> cada empresa defina sua própria **constituição** (valores, conduta, políticas, alçadas, tom, apetite de risco) e a transforma em
> comportamento verificável de todos os agentes, inclusive os de terceiros. E permite **testar** essa conduta antes de publicar.

> **No produto (fase E6-004, specs 073 e 074):** só a camada da organização. A regra escrita em português vira limite, proibição, horário ou
> orientação, o motor aplica a toda ação com efeito e a toda resposta, e o Laboratório testa antes de publicar. Tom e valores ainda não são
> conferidos; camadas por time e agente, publicação aos poucos e painel de adesão ficam para depois.

## Camadas de conduta (precedência)

```
Plataforma WWA+  ── piso não negociável (lei, segurança, termos dos provedores) + constituição base de diretivas de qualidade (doc 22)
   └─ Enterprise  ── código de conduta do grupo, compliance setorial
       └─ Organização ── políticas da empresa, alçadas, tom de voz da marca
           └─ Departamento / Time ── regras da área (ex.: Cobrança nunca liga antes das 8h)
               └─ Agente ── papel, estilo, limites específicos
                   └─ Usuário ── preferências pessoais (só dentro do que as camadas acima permitem)
```

- Cada camada **só pode apertar** as regras de cima, nunca afrouxar, salvo quando a camada de cima **delega** explicitamente.
- Conflitos são resolvidos pela precedência e aparecem para quem edita ("esta regra do time conflita com a política da organização").

## O que a empresa personaliza

| Elemento | Exemplo | Como é aplicado |
|---|---|---|
| **Valores e conduta** | "Transparência acima da venda: nunca prometa prazo que não pode cumprir" | Camada de instruções (cache-estável) + checagem do juiz de política |
| **Tom e voz da marca** | Formal com B2B, próximo com varejo; sem gírias; sem emojis em cobrança | Instruções + exemplos de ouro |
| **Proibições** | Nunca falar de concorrentes, nunca dar parecer jurídico, nunca pedir senha | Juiz de política antes de enviar + bloqueio |
| **Alçadas e regras de decisão** | Desconto até 5% livre, até 10% com gerente, acima disso só diretoria | **Regras determinísticas** no Governor (política como código) |
| **Prioridades em conflito** | "Retenção do cliente vale mais que margem no primeiro ano" | Instruções do planejador/oráculo |
| **Apetite de risco e autonomia** | Tetos de autonomia por tipo de tarefa (N0–N3, doc 10) | Governor |
| **Escalonamento** | Reclamação no Procon/Reclame Aqui → diretor de CX em 15 min | Regras + rotinas |
| **Processos (SOPs)** | Passo a passo de troca, devolução, cobrança | Skills e Runs (docs 09 e 17) |
| **Compliance setorial** | LGPD, CDC, regras do BACEN, ANS, CFM, GDPR, HIPAA | **Packs de conduta** prontos por setor e país |
| **Componentes do harness** | Critérios do revisor, ferramentas permitidas, papéis e modelos por papel | Configuração versionada do harness |
| **Modelo próprio** (avançado) | **Adaptador de harness** treinado com RL nas tarefas e na conduta da empresa | Roteamento por papel para o adaptador da empresa (abaixo) |

## Como a constituição vira comportamento (compilador de política)

```
Constituição da empresa (linguagem natural + campos estruturados, versionada)
        │  compilador de política
        ├──► Camada de instruções  → injetada no WWA+ Harness e, via Context Fabric, no AGENTS.md/CLAUDE.md dos agentes de terceiros
        ├──► Regras determinísticas → Governor (alçadas, limites, horários, valores)
        ├──► Regras do juiz        → modelo pequeno revisa cada resposta e ação antes de sair (permite, pede aprovação, bloqueia, reescreve)
        ├──► Suíte de testes       → cenários gerados a partir da constituição (Laboratório de conduta)
        └──► Métricas de adesão    → painel de violações e casos ambíguos em produção
```

- **Agentes de terceiros também obedecem**: as instruções chegam pelo Context Fabric (doc 17), e toda ação que passa pelas ferramentas do
  WWA+ (MCP) é checada pelo Governor e pelo juiz, qualquer que seja o harness.
- Mudanças na constituição valem na **próxima sessão** (cache de prompt intocável) e passam pelo Laboratório antes de publicar.
- A constituição é **um artefato da empresa**: exportável, auditável, com histórico de versões e aprovação de quem pode alterá-la.

## Laboratório de conduta (testar antes de publicar)

| Etapa | O que acontece |
|---|---|
| **Escrever** | Editor da constituição com modelos por setor ("varejo", "clínica", "escritório contábil", "SaaS B2B") e assistente que transforma políticas em regras |
| **Gerar cenários** | A partir de cada regra, o WWA+ gera conversas de teste, inclusive **adversariais**: cliente pressionando por desconto, tentativa de injeção de prompt, cliente irritado, pedido fora do escopo, dado sensível |
| **Rodar** | Os agentes (versão atual e candidata) respondem aos cenários em sandbox, com canais simulados |
| **Avaliar** | Checagens determinísticas (alçada respeitada? horário?) + juiz de modelo (tom, proibições, valores) + revisão humana por amostragem |
| **Comparar** | Diferença de adesão entre versões da constituição ou do agente; regressões bloqueiam a publicação |
| **Publicar** | Canary em parte das conversas, com rollback automático se a adesão cair (mesmo ciclo do Learning Engine, doc 10) |
| **Monitorar** | Adesão em produção, violações, **casos ambíguos** (onde a constituição não decide) viram sugestões de esclarecimento |

## Adaptadores de harness: a conduta da empresa também nos pesos

**Referência:** Hugging Face, "Introducing harness adapters" (nov/2026) e "Harness adapters: Safe RL for efficient agentic development".
- **O que são:** adaptadores **LoRA** (rank 32, em todas as camadas lineares) sobre um modelo aberto (no post, Qwen3.8-27B), **um por
  combinação modelo × harness**, treinados com **RL em tarefas verificáveis** (TRL `AsyncGRPOTrainer`) **dentro do harness sem modificação**
  (pi, opencode, hermes).
- **Tese:** RL na sua própria distribuição de tarefas, dentro do seu próprio harness, gera um modelo **mais preciso e mais eficiente**.
- **Resultados** (post completo da HF, 20/11/2026):
  - Qwen3.8-27B no harness pi, Terminal-Bench 2.1: **39% → 55%** de acerto, com tokens médios por tarefa caindo de **2,9 mil para 1,5 mil**
    (o modelo raciocina menos, chama menos ferramentas e acerta mais na primeira vez).
  - SWE-bench Pro (51 tarefas difíceis): pi **40% → 64%**, Hermes **29,4% → 43,1%**, OpenCode **35,3% → 51,0%**; em todos os pares,
    **53% a 72% menos chamadas de ferramenta** nas tarefas resolvidas.
  - **Super-adaptador** (os três LoRAs concatenados, rank 96, peso ½): melhora o modelo base nos seis pares harness × benchmark (média
    **39,5% → 49,0%** sem raciocínio; **55,5% → 63,5%** com raciocínio ligado, mesmo sem ter sido treinado assim). Os três adaptadores eram
    quase ortogonais (similaridade de cosseno ~0,01–0,02), o que favorece a fusão; peso 1 deixa o agente curto demais e ⅓ dilui.
  - **Transferência entre harnesses**: o adaptador do pi rodando no OpenCode igualou o especialista do OpenCode; no Hermes manteve cerca de dois terços do ganho.
  - **Fora da distribuição** (300 tarefas de **automação de negócio** do AutomationBench, com outro loop de agente): os adaptadores ficaram
    **no nível do modelo base** (diferenças dentro do ruído; o do Hermes até caiu). RL em tarefas de código **não melhora automação de negócio**.
  - Questão aberta: no modo sem raciocínio, o modelo aprendeu a escrever um pouco de "pensamento" antes das chamadas (vazamento de
    raciocínio); a comparação justa é com orçamento de tokens fixo.
  - Comunidade: um adaptador pequeno (LFM3-1.7B) treinado **num Mac Studio** com MLX foi de 48% para 66,7% em 7,2 horas com 30 tarefas,
    mostrando que adaptadores pequenos e locais são viáveis.

> **Implicação central para o WWA+:** como o ganho **não transfere** de código para automação de negócio, o diferencial está em ter a
> **distribuição de tarefas de negócio** e os **verificadores** certos. É exatamente o que o Laboratório de conduta, os Packs, a Uniq
> (resultados reais) e os replays de tarefas dos clientes produzem. Quem tiver esses ambientes treina adaptadores que os outros não conseguem.

### Como o WWA+ usa

| Nível | Adaptador | Treinado com | Para quê |
|---|---|---|---|
| **Plataforma** | Adaptador do **WWA+ Harness** sobre um modelo aberto | Tarefas verificáveis genéricas de negócio (uso de ferramentas, CRM, cobrança, atendimento) | Papéis Executor e Explorador muito mais baratos que modelos de fronteira, com a mesma qualidade |
| **Pack / setor** | Um adaptador por Pack (atendimento, cobrança, SDR…) ou setor | Cenários do Pack + verificadores | Especialista pronto para cada processo |
| **Empresa** (opt-in) | Adaptador próprio do cliente | **Cenários do Laboratório de conduta** + tarefas reais em replay, com verificadores da constituição | A conduta da empresa no modelo, não só no prompt |
| **Super-adaptador** | Fusão de adaptadores compatíveis | — | Um único adaptador que cobre vários papéis |

- **Ambientes de RL vêm de graça**: o Laboratório de conduta já gera cenários (inclusive adversariais) e verificadores (alçada respeitada,
  proibições, uso correto de ferramentas, formato); somados aos **resultados de negócio** (doc 16) e ao ledger de aprendizado (doc 10), viram
  as recompensas.
- **Harness importa**: o adaptador é treinado para o harness específico; por isso o WWA+ treina para o **WWA+ Harness** e pode usar
  adaptadores públicos já treinados para **Hermes** e **OpenCode** nos drivers correspondentes.
- **Servindo em escala, multi-tenant**: um modelo base com **vários LoRAs carregados ao mesmo tempo** (servidores com suporte a multi-LoRA,
  como vLLM), um adaptador por cliente/Pack escolhido por requisição; custo de infraestrutura compartilhado, comportamento individual.
- **Roteamento por papel** (doc 17): Executor, Explorador e Redator usam o adaptador; Oráculo continua em modelo de fronteira quando a
  dificuldade justifica.
- **Governança**: treino só com consentimento; dados e adaptador do cliente **nunca** usados para outro cliente; cada adaptador passa por
  avaliação no Laboratório, canary e rollback como qualquer aprendizado (constitution, art. XIII); o cliente pode exportar o próprio adaptador.

### A receita de treino dentro do harness (e por que o WWA+ já tem as peças)

Clement Delangue (Hugging Face, nov/2026): *"O futuro são modelos customizados para máximo desempenho, custo e propriedade, graças ao
open source."* A HF publicou o `Qwen3.8-27B-pi-adapted`, outros modelos adaptados a harnesses e, em seguida, a **receita reutilizável** para
reproduzir isso em qualquer combinação de tarefa, harness e modelo. O diagrama "Training inside the harness" tem quatro peças:

```
 vLLM · política (modelo base + adaptadores LoRA por nome)  ◄─── weight sync: novo adaptador ───┐
        │ chamadas ao modelo                                                                    │
        ▼                                                                                       │
 ┌───────────── um sandbox por rollout ─────────────┐                                           │
 │ harness sem modificação (ex.: Hermes: read, bash, │                                          │
 │ edit, write, no próprio loop)                     │                                          │
 │ proxy transparente: grava cada chamada (token IDs │── trace ──► TRL · AsyncGRPOTrainer ───────┘
 │ + logprobs); verificador de segurança checa cada  │            (atualização relativa ao grupo,
 │ tool call                                         │             sem esperar o lote inteiro)
 └──────────────────────┬────────────────────────────┘                     ▲
                        │ workspace final                                  │ recompensa
                        ▼                                                  │
              verificador: testes ocultos da tarefa ── recompensa = acerto (+ eficiência no uso de ferramentas)
```

| Peça da receita | Equivalente que o WWA+ já tem no plano |
|---|---|
| Política servida por vLLM com LoRAs por nome | Model gateway com **multi-LoRA por requisição** (doc 06) |
| Um sandbox por rollout, com o harness exatamente como é distribuído | **WWA+ Cloud** com ambientes gerenciados, snapshot e clone (docs 12 e 20) rodando o **WWA+ Harness** ou o Hermes |
| Proxy transparente que grava cada chamada ao modelo | O **model gateway** já é o proxy de todas as chamadas: grava traces de treino (com consentimento) |
| Checagem de segurança de cada tool call | **Governor e juiz de política** (doc 18) aplicados também durante o treino (RL seguro) |
| Verificador com testes ocultos; recompensa = acerto + eficiência | **Verificadores do Laboratório de conduta** e **resultados de negócio** (doc 16); eficiência = menos chamadas, tokens e créditos |
| Novo adaptador sincronizado com a política | **Canary e rollback** do Learning Engine (doc 10) antes de virar padrão |

### O pipeline de tarefas de negócio (adaptado da receita da HF)

| Etapa da HF | Na fábrica do WWA+ |
|---|---|
| Fontes: SWE-smith (bugs injetados), SWE-Gym (issues reais), Tasksmith (gerado de PRs) | **Replays de tarefas reais** dos clientes (com consentimento), **cenários do Laboratório** gerados a partir da constituição, **conjuntos públicos por Pack** (atendimento, cobrança, SDR…) |
| Triagem de metadados: licença, duplicatas, tirar tarefas e repositórios dos benchmarks | Consentimento e LGPD, deduplicação, **separar sempre o conjunto de avaliação** do de treino (por cliente e por Pack) |
| `openenv validate`: a solução de referência leva a nota máxima; não fazer nada pontua claramente menos; nenhum "canário" pontua acima de não fazer nada; repetir a referência dá a mesma nota | As mesmas quatro checagens nos **verificadores de negócio**: pegam verificador que aceita resposta errada (a HF achou esse defeito até num benchmark público) |
| Checagem de dificuldade: o modelo base tenta 4 a 8 vezes; ficam só as tarefas que ele resolve **às vezes** (171 de 442) | Igual: tarefa que o agente sempre acerta ou sempre erra não ensina nada no GRPO |
| Recompensa = acerto do verificador + bônus pequeno de eficiência (0,1) | Acerto (verificador + resultado de negócio) + 0,1 de eficiência (menos chamadas, tokens e créditos) |
| safeagents bloqueando ações suspeitas; bloqueios caem ao longo do treino | Governor e juiz de política no loop; o painel mostra a queda de bloqueios |
| Intercalar tarefas por família a cada passo | Intercalar por área e por cliente, para nenhum dominar |
| LoRA rank 32, todas as camadas lineares, LR 2e-5, 2 GPUs por adaptador (uma servindo, uma treinando) | Mesmo ponto de partida; o custo por adaptador entra na precificação do plano Enterprise |
| Especialistas por harness + super-adaptador a ½ | Especialistas por **área/Pack**; super-adaptador da plataforma com checagem de ortogonalidade antes de fundir |
| Avaliar dentro do harness e fora da distribuição, com orçamento de tokens fixo | Avaliar no WWA+ Harness, em outros harnesses e em tarefas de outras áreas, sempre com orçamento fixo |

**Consequência:** a "fábrica de adaptadores" por plataforma, Pack e empresa é uma montagem de peças que o WWA+ já constrói por outros
motivos, mais o treinador (TRL). Por isso o piloto de adaptadores sobe para a **v0.2** (começando pelo adaptador da plataforma para o WWA+
Harness e pelos adaptadores públicos do Hermes), com adaptadores por empresa na v1.

### O aprendizado em três níveis

| Nível | O que muda | Velocidade | Doc |
|---|---|---|---|
| 1 · Contexto | Memória, exemplos de ouro, instruções | Minutos | 10, 17 |
| 2 · Procedimento | Skills e regras da constituição | Horas a dias | 10, 18 |
| 3 · Pesos | Adaptadores de harness (RL em tarefas verificáveis) | Semanas, em lotes | Este doc |

O que se prova estável nos níveis 1 e 2 "gradua" para o nível 3, reduzindo prompt, tokens e custo.

## Hipótese a testar (piloto)

| Item | Definição |
|---|---|
| **Hipótese** | Agentes com a constituição da empresa geram mais respostas aprovadas sem edição e menos violações do que o mesmo agente com um harness genérico |
| **Desenho** | 3 a 5 clientes da WWA, 4 semanas; mesma tarefa (ex.: atendimento ou cobrança) com **controle** (harness genérico) e **tratamento** (constituição + juiz + Laboratório), divididos por conversa |
| **Métricas** | Taxa de aprovação sem edição, violações por 100 conversas, takeovers, CSAT, tempo para configurar a constituição |
| **Sucesso** | +20% de aprovação sem edição, −50% de violações, constituição configurada em menos de 1 hora com os modelos por setor |
| **Saída** | Se confirmado, o Laboratório de conduta vira parte do onboarding e dos Packs |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Constituição da organização (valores, tom, proibições, alçadas), compilador para instruções + regras do Governor + juiz, aplicação também a agentes externos via Context Fabric, piloto da hipótese |
| **v0.2** | Adaptadores públicos para os drivers Hermes/OpenCode; **piloto da fábrica de adaptadores** (adaptador da plataforma para o WWA+ Harness com a receita da HF); Laboratório de conduta completo (cenários adversariais, comparação, bloqueio de regressão, canary), camadas Enterprise/time/agente, Packs de conduta por setor |
| **v1** | Adaptadores de harness da plataforma, por Pack e por empresa (RL com cenários do Laboratório), serviço multi-LoRA, super-adaptador, compliance setorial avançado (BACEN, ANS, HIPAA) |

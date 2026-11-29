# 18 · Harness personalizável: a conduta da empresa dentro dos agentes

> **Tese:** no futuro, o diferencial não é ter agentes, é ter agentes que **se comportam como a empresa se comporta**. O WWA+ permite que
> cada empresa defina sua própria **constituição** (valores, conduta, políticas, alçadas, tom, apetite de risco) e a transforma em
> comportamento verificável de todos os agentes, inclusive os de terceiros. E permite **testar** essa conduta antes de publicar.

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
- **Resultados citados** (fontes secundárias, números divergem; conferir no post): em tarefas difíceis do SWE-bench Pro no pi, de ~40% para
  ~64% com cerca de metade dos tokens; um **super-adaptador** (concatenação de todos os LoRAs) elevou a média de pass@1 em seis pares
  runtime × benchmark e superou o modelo com raciocínio ligado.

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

# 10 · WWA+ Harness: autogerenciável, com aprendizado efetivo

> **Tese:** os harnesses do mercado executam bem uma tarefa. O WWA+ Harness **se administra sozinho** (custo, contexto, falhas,
> autonomia) e **aprende de forma comprovada**: só mantém o que aprendeu se isso melhorar resultados medidos, e a **empresa** aprende,
> não só o agente.

## De onde vem cada peça

| Fonte | O que trazemos | Como |
|---|---|---|
| **t3code** (MIT) | Orquestrador com event sourcing, contrato de provedor por capacidade, ACP, `client-runtime`, relay | Reaproveitamento de pacotes + arquitetura (ADR 026) |
| **Hermes Agent** (MIT) | **Base do harness**: loop de turnos, núcleo estreito, cache de prompt intocável, memória curada, busca entre sessões, criação e melhoria de skills, revisão em segundo plano, sub-agentes | Porte do desenho e das partes centrais para TypeScript + Effect, com atribuição MIT (ADR 029) |
| **OpenBot** (não comercial) | Colegas persistentes, filas, mensagens entre agentes, chats compartilhados, rotinas | Só ideias, reimplementadas do zero |
| **WWA+** (diferenciação) | Autogestão, aprendizado verificado, autonomia conquistada, aprendizado organizacional, contexto da empresa, governança multi-tenant | Este documento |

## O que diferencia

| Capacidade | Hermes / harnesses atuais | **WWA+ Harness** |
|---|---|---|
| Aprende skills com a experiência | ✅ cria e melhora skills | ✅ e **prova** que a skill melhora o resultado antes de mantê-la |
| Verificação do aprendizado | ❌ | **Replay em casos passados, evals, modo sombra, canary e rollback automático** |
| Quem aprende | O agente (um usuário) | Agente → time → organização → Enterprise, com escopo e permissões |
| Sinais de aprendizado | Conversa e auto-reflexão | Correções humanas, aprovações negadas, takeovers, **resultados de negócio** (venda fechada, boleto pago, ticket resolvido, CSAT), erros de ferramenta, custo |
| Autonomia | Fixa (configurada) | **Conquistada**: sobe por tipo de tarefa conforme o histórico, desce sozinha quando a qualidade cai |
| Gestão de custo e contexto | Compactação | **Governador de créditos**, roteamento de modelo por dificuldade, orçamento de contexto, cache preservado |
| Falhas | Retry | **Supervisor**: detecta loop e travamento, troca de estratégia, fallback de modelo/ferramenta, escala para humano |
| Aprende com outros agentes | ❌ | Aprende também com execuções de **Claude Code, Codex e agentes ACP** orquestrados: o conhecimento vale para qualquer harness |
| Auditável | Parcial | **Ledger de aprendizado**: o que aprendeu, de onde, desde quando, com que impacto; editar ou reverter em 1 clique |
| Segurança do aprendizado | — | Aprendizado **nunca amplia permissões**; mensagens de clientes não criam regras sem revisão (anti-envenenamento) |

## Arquitetura

```
┌──────────────────────────────── WWA+ Harness (packages/harness, TS + Effect) ────────────────────────────────┐
│                                                                                                             │
│  ┌──────────── Kernel ────────────┐   ┌────────── Context Manager ──────────┐   ┌──────── Governor ─────────┐ │
│  │ loop de turnos (base Hermes)   │   │ orçamento de contexto · compactação │   │ créditos e orçamento      │ │
│  │ model gateway (qualquer LLM)   │◄─►│ montagem que preserva o cache       │◄─►│ políticas da organização  │ │
│  │ ferramentas · MCP · sub-agentes│   │ recuperação: memórias, skills,      │   │ aprovações · autonomia    │ │
│  │ streaming de eventos canônicos │   │ contexto da empresa (doc 07)        │   │ rate limit · permissões   │ │
│  └───────────────┬────────────────┘   └─────────────────────────────────────┘   └───────────────────────────┘ │
│                  │                                                                                          │
│  ┌───────────────▼──────────── Supervisor (autogestão) ─────────────────────────────────────────────────┐  │
│  │ saúde do turno · detecção de loop/travamento · retry com troca de estratégia · fallback · escalonamento │  │
│  │ autocrítica antes de ações de risco · confiança baixa → perguntar · agenda os próprios follow-ups       │  │
│  └───────────────┬───────────────────────────────────────────────────────────────────────────────────────┘  │
│                  │ trajetórias + sinais                                                                     │
│  ┌───────────────▼──────────── Learning Engine (aprendizado efetivo) ───────────────────────────────────┐  │
│  │ Observar → Refletir → Propor → Verificar → Aprovar → Implantar (canary) → Medir → Manter ou reverter  │  │
│  └───────────────┬───────────────────────────────────────────────────────────────────────────────────────┘  │
│                  ▼                                                                                          │
│   Memória (Postgres+pgvector na cloud · SQLite+FTS no host) · Registro de skills (SKILL.md versionado,       │
│   padrão agentskills.io) · Ledger de aprendizado · Biblioteca de exemplos · Conjuntos de avaliação          │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
        ▲ fala ACP (pode ser acionado pelo orquestrador como qualquer outro agente, e por editores/clientes ACP)
```

- **Engenharia de contexto em três camadas** ([27](27-engenharia-de-contexto.md)): constituição base + router sempre; regras da área sob
  demanda quando o agente toca aquela área; referências pesadas só pelo Bibliotecário (WISC: Write, Isolate, Select, Compress).
- **Constituição da empresa** ([18](18-harness-personalizavel.md)): valores, políticas, alçadas e tom da empresa compilados em instruções,
  regras do Governor e juiz de política; testados no Laboratório de conduta antes de publicar.
- **Context Fabric** ([17](17-contexto-compartilhado-entre-provedores.md)): instruções, skills e memória do harness também chegam aos outros
  provedores (AGENTS.md/CLAUDE.md, SKILL.md, MCP de memória), e o **roteamento por papel** escolhe o modelo por tipo de subtarefa.
- **Um pacote, dois mundos**: o mesmo harness roda na cloud multi-tenant (agentes de negócio) e no host desktop (colegas de IA).
- **Servidor ACP**: o orquestrador (base t3code) aciona o WWA+ Harness pelo mesmo contrato usado para Claude Code, Codex e Hermes.
- **Núcleo estreito** (lição do Hermes): toda ferramenta do núcleo vai em toda chamada; capacidade nova entra como skill, ferramenta
  condicionada ou plugin. Teste de CI trava mudanças no prompt e nas ferramentas sem aprovação.
- **Cache de prompt intocável**: aprendizados, skills e memórias novas valem a partir da próxima sessão (exceto compactação).

## 1. Autogestão

| Mecanismo | O que faz |
|---|---|
| **Roteamento de modelo** | Escolhe o modelo pela dificuldade da tarefa, orçamento e histórico de desempenho; modelo pequeno para classificar, revisar ações e resumir |
| **Governador de créditos** | Reserva antes, acompanha durante, para ou degrada para modelo mais barato perto do limite; mostra o custo previsto em ações caras |
| **Orçamento de contexto** | Mede o uso da janela, compacta antes de estourar, carrega skills sob demanda (descoberta progressiva) |
| **Detecção de loop e travamento** | Mesma ferramenta com os mesmos argumentos, sem progresso, tempo excessivo → muda de estratégia ou escala |
| **Auto-recuperação** | Ferramenta falhou → alternativa; provedor caiu → fallback; erro de schema → corrige e repete uma vez |
| **Autocrítica** | Antes de ações de risco (pagar, enviar externo, alterar dados), um passo de revisão confere a ação contra regras e contexto |
| **Saber pedir ajuda** | Confiança baixa ou ambiguidade → pergunta ao humano em vez de adivinhar |
| **Follow-ups próprios** | Agenda lembretes e verificações ("conferir às 16h se o boleto foi pago") como execuções com `wake_at` |
| **Higiene de memória** | Expira fatos velhos, resolve conflitos, consolida duplicatas, propaga exclusões da LGPD |

### Autonomia conquistada

| Nível | Comportamento |
|---|---|
| **N0 · Sugere** | Escreve rascunhos; humano envia |
| **N1 · Age com aprovação** | Executa depois de aprovado |
| **N2 · Age e avisa** | Executa e reporta; humano pode desfazer |
| **N3 · Autônomo** | Executa dentro do orçamento e das políticas, sem aviso |

- A autonomia é **por tipo de tarefa** (ex.: "responder dúvida de prazo" pode estar em N3 enquanto "conceder desconto" fica em N1).
- **Sobe** quando o histórico prova qualidade (ex.: 50 aprovações seguidas sem edição relevante naquele tipo); **desce sozinha** quando
  a taxa de correção ou reclamação passa de um limite.
- O teto é sempre a **política da organização** e o nível de permissão do agente: o harness nunca se promove acima disso.
- Para ações **sem desfazer** (mensagem a cliente, pagamento, emissão fiscal), a autonomia vem de uma **regra assinada por uma pessoa** para
  aquela classe de ação mais o histórico verificado, nunca de uma nota de confiança do modelo; fora da classe assinada, cada ação pede
  assinatura (portões pelo preço de desfazer, doc [28](28-harness-loop-grafo.md)).
- O Supervisor devolve feedback como **esperado × visto, cerca e becos** e escala para a pessoa quando **o mesmo resultado aparece duas
  vezes**; o Learning Engine arquiva cada lição na **camada dona** (harness, loop ou grafo), e lição que só vira texto de prompt conta como fraca.
- Toda promoção e rebaixamento fica no ledger e pode ser revertido pelo gestor.

## 2. Aprendizado efetivo

### O que o harness aprende

| Artefato | Exemplo | Escopo |
|---|---|---|
| **Memória factual** | "Cliente X prefere contato por e-mail"; "o CNPJ da filial Sul é…" | Contato · agente · time · organização |
| **Skill / playbook** | Procedimento de segunda via de boleto com as exceções reais | Agente → organização |
| **Regra / preferência** | "Nunca oferecer desconto acima de 5% na última semana do mês" | Time · organização |
| **Exemplos de ouro** | Respostas aprovadas sem edição viram exemplos para casos parecidos | Agente · pack |
| **Conhecimento de roteamento** | Qual modelo, ferramenta e **agente funcionam melhor para cada papel** em Runs multiagente | Organização · plataforma |
| **Contexto da empresa** | Termo novo do glossário, definição de métrica, mapeamento corrigido | Organização (doc 07) |

### De onde vêm os sinais

| Sinal | Peso | Observação |
|---|---|---|
| Edição humana de um rascunho | Alto | A diferença entre rascunho e versão enviada é a lição |
| Aprovação negada com motivo | Alto | |
| Takeover no inbox | Alto | O que o humano fez depois de assumir |
| **Resultado de negócio** | Muito alto | Venda fechada, boleto pago, ticket resolvido sem reabrir, CSAT, NPS (prontos com a conta Uniq conectada, [16](16-conta-uniq-conectada.md)) |
| Avaliação explícita (👍/👎, comentário) | Médio | |
| Erro de ferramenta, retry, custo, latência | Médio | Alimenta roteamento e autogestão |
| Mensagem de cliente final | Baixo e **não confiável** | Só gera proposta para revisão, nunca regra automática (anti-envenenamento) |

### O ciclo

```
 Observar ──► Refletir ──► Propor ──► Verificar ──► Aprovar ──► Implantar ──► Medir ──► Manter / Reverter
 trajetórias  revisão em   candidato   replay em     automático   canary       métrica     automático
 e sinais     2º plano     com         casos         se baixo     (x% das      alvo vs.    se piorar
              (curador)    evidências  passados,     risco; humano conversas)  controle
                                       evals, sombra se org-wide
```

1. **Observar**: cada execução gera trajetória + sinais, com PII marcada.
2. **Refletir**: revisão em segundo plano (inspirada no curador do Hermes) depois de sessões relevantes ou em lote noturno.
3. **Propor**: um **candidato de aprendizado** com tipo, escopo, evidências (links para as conversas), hipótese e métrica alvo.
4. **Verificar**: replay em casos passados semelhantes, conjunto de avaliação do agente/pack, modo sombra (gera a resposta nova sem enviar e compara).
5. **Aprovar**: automático para baixo risco e escopo pequeno (memória de contato, exemplo de ouro); **revisão humana** para regras,
   skills de organização e qualquer coisa que mude ação externa.
6. **Implantar**: versionado, primeiro em **canary** (parte das conversas), aplicado na próxima sessão (cache preservado).
7. **Medir**: compara com o controle na métrica alvo (taxa de aprovação sem edição, resolução, custo, CSAT…).
8. **Manter ou reverter**: piorou ou não melhorou com significância → rollback automático e registro do motivo.

> **Higiene de avaliação (doc 24):** uma mudança só fica se melhorar **no conjunto de treino e num conjunto separado**; um juiz fixo erra
> de forma diferente em cada versão do agente, então **juiz sozinho não certifica upgrade**: entram resultados de negócio, rótulos humanos
> por amostragem e verificadores determinísticos. Compactação só corta ou descarta (nunca resume um resumo), e **o runtime decide quando
> parar**, não o relato de progresso do modelo. Falhas de memória são classificadas como não guardado, não encontrado ou não usado.

> **"Efetivo" = só fica o que melhora um número.** O que se prova estável em memória, skills e regras pode **graduar para os pesos**
> via adaptadores de harness treinados com RL em tarefas verificáveis ([18](18-harness-personalizavel.md#adaptadores-de-harness-a-conduta-da-empresa-também-nos-pesos)). Aprendizado que não se prova é descartado, e isso aparece no ledger.

### Aprendizado organizacional

- O conhecimento sobe de escopo com aprovação: **agente → time → organização → Enterprise**.
- É **agnóstico de harness**: skills são exportadas como `SKILL.md` para o workspace de qualquer agente, e as memórias ficam disponíveis
  por um **servidor MCP de memória**; Claude Code, Codex e Hermes passam a usar o que a empresa aprendeu.
- O orquestrador observa as trajetórias de **todos** os agentes (inclusive externos), então a empresa aprende até com agentes que não são nossos.
- **Melhoria dos Packs entre clientes** (opcional, com consentimento): só padrões abstratos de procedimento, sem dados de clientes, revisados
  pela WWA antes de virar nova versão do pack. Nunca há dado de um tenant em outro.

### Ledger de aprendizado ("o que meu agente aprendeu esta semana")

Cada item aprendido tem: tipo, conteúdo, escopo, origem (conversas e sinais), autor da aprovação, versão, data, métrica antes/depois,
status (candidato, canary, ativo, revertido, expirado). Gestores podem **editar, rebaixar de escopo, reverter ou apagar**; a exclusão de
um titular (LGPD) remove memórias e invalida skills que dependiam delas.

### Salvaguardas

- Aprendizado **nunca amplia permissões, orçamento ou autonomia** além da política.
- Skills e regras passam por varredura de PII e de segredos antes de serem salvas.
- Fontes não confiáveis (mensagens de clientes, páginas web, documentos externos) só geram candidatos para revisão humana.
- Limite de taxa de aprendizado por agente para evitar deriva; rollback em massa por data ("desfazer tudo aprendido desde terça").

## Métricas de sucesso do harness

| Métrica | Sinal de que funciona |
|---|---|
| Taxa de aprovação **sem edição** | Sobe semana a semana |
| Taxa de edição humana e de takeover | Cai |
| Custo por tarefa resolvida | Cai |
| Tempo até resolução | Cai |
| Aprendizados mantidos / propostos | Estável e explicável (nem tudo passa) |
| Regressões pegas antes da produção | Evals e canary bloqueiam |
| Rollbacks automáticos | Existem e são raros |
| Tarefas promovidas de autonomia | Crescem com qualidade estável |

## Plano de evolução

| Fase | Harness | Aprendizado |
|---|---|---|
| **MVP** | Kernel em TS + Effect portado do desenho do Hermes, model gateway, ferramentas/MCP, Context Manager com cache preservado, Governor (créditos e políticas), Supervisor básico (loop, fallback, escalonamento), servidor ACP. **Cloud usa desde o início**; no desktop, o Hermes empacotado segue como padrão enquanto isso | Coleta de sinais, memória com escopo, exemplos de ouro, **candidatos de skill e regra com revisão humana**, ledger visível |
| **v0.2** | WWA+ Harness vira o **padrão também no desktop**; roteamento de modelo aprendido; autocrítica; autonomia conquistada (N0–N2) | Verificação por replay e evals, modo sombra, canary e rollback automático, servidor MCP de memória para agentes externos |
| **v1** | N3 com orçamento, agendamento de follow-ups próprios avançado | Aprendizado organizacional entre escopos, melhoria de Packs entre clientes com consentimento, aprendizado com trajetórias de agentes externos |

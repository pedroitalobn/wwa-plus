# 18 · Harness personalizável: a conduta da empresa dentro dos agentes

> **Tese:** no futuro, o diferencial não é ter agentes, é ter agentes que **se comportam como a empresa se comporta**. O WWA+ permite que
> cada empresa defina sua própria **constituição** (valores, conduta, políticas, alçadas, tom, apetite de risco) e a transforma em
> comportamento verificável de todos os agentes, inclusive os de terceiros. E permite **testar** essa conduta antes de publicar.

## Camadas de conduta (precedência)

```
Plataforma WWA+  ── piso não negociável: lei, segurança, termos dos provedores, constitution do produto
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
| **Modelo próprio** (avançado) | Modelo aberto ajustado com os exemplos aprovados da empresa | Roteamento para o modelo da empresa (abaixo) |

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

## Modelo próprio da empresa (avançado, v1)

- Com consentimento, os **exemplos de ouro**, correções e decisões aprovadas (ledger de aprendizado) podem treinar um **adaptador** (ex.:
  LoRA) sobre um modelo aberto, hospedado na WWA+ Cloud, num endpoint dedicado ou no ambiente do cliente.
- O roteamento por papel (doc 17) decide quando usar o modelo da empresa (ex.: Executor e Redator) e quando usar modelos de fronteira (Oráculo).
- O modelo e os dados de treino pertencem ao cliente; nunca são usados para outros clientes.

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
| **v0.2** | Laboratório de conduta completo (cenários adversariais, comparação, bloqueio de regressão, canary), camadas Enterprise/time/agente, Packs de conduta por setor |
| **v1** | Modelo próprio da empresa (adaptadores sobre modelos abertos), compliance setorial avançado (BACEN, ANS, HIPAA) |

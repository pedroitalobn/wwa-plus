# 34 · Agentes como membros do time

No WWA+ um agente não é um recurso solto que alguém configurou: ele é um **membro da empresa**. Fica no mesmo diretório que as pessoas,
pertence a um departamento e a um time, tem uma função (cargo), uma pessoa responsável e um gestor, e trabalha para pessoas e times
definidos. Pessoas e agentes **convivem no mesmo time e no mesmo departamento**, e cada pessoa consegue **verificar o que os agentes fizeram
por ela**. Isso amplia o quarto diferencial ("o time trabalha junto com os agentes", [01](01-visao-produto.md)).

Antes deste documento o plano já tinha: agentes como sujeitos de permissão (doc 06 F2) e um time ou departamento dono de cada agente
(doc 06 F3). Agora o agente passa a ter perfil de membro completo.

## O perfil de membro de um agente

| Campo | O que é | Regra |
|---|---|---|
| **Nome, avatar e forma** | Nome escolhido pela empresa, a forma e a cor da área (design system) | Personalização do doc 06 F8 |
| **Departamento** | Onde ele fica no organograma | Obrigatório |
| **Time principal** e times atendidos | O time a que pertence e, se for o caso, outros times que ele atende (como um serviço compartilhado) | Obrigatório o principal |
| **Função (cargo)** | Ex.: "Analista de cobrança", "SDR", "Assistente de RH" | Usa o **mesmo sistema de funções e roles das pessoas** (doc 06 F2): a função agrupa roles e define permissões |
| **Responsável** | Uma pessoa que responde pelo agente: configura, acompanha, recebe o relatório semanal e decide sobre ele | **Obrigatório e sempre uma pessoa**; nunca fica sem responsável |
| **Gestor** | O líder do time (herdado), que vê tudo do agente e aprova mudança de autonomia | Vem do organograma |
| **Trabalha para** | Quem pode pedir trabalho a ele: o time, o departamento, pessoas específicas ou a organização toda | O Assistente pessoal trabalha para uma pessoa só |
| **Autonomia** | N0 a N3 por tipo de tarefa (doc 10) | O teto é a política da organização |
| **Expediente e fuso** | Quando ele trabalha por conta própria (rotinas, listeners); fora disso, só sob pedido | Fuso do workspace por padrão |
| **Orçamento** | Créditos de plataforma que pode gastar, dentro do orçamento do time (doc 06 F4) | Alerta e pausa ao atingir o teto |
| **Time de modelos, harness e conexões** | Como ele roda e o que pode acessar (docs 12, 22 e 33) | Conexões só com autorização |

### Tipos de agente membro

| Tipo | Pertence a | Trabalha para | Exemplo |
|---|---|---|---|
| **Agente do time** | Um time de um departamento | As pessoas do time (e quem o time definir) | Cobrança no time "Contas a receber" de Finanças |
| **Agente pessoal** | A pessoa (time dela) | Só a pessoa | Assistente pessoal de cada um |
| **Agente de serviço** | Um departamento de apoio | Vários times ou a organização | Tarefas em massa, Comunicações, Curador |
| **Coordenador** | A diretoria ou a área de operações | A organização | O Chefe |

## Permissões: o agente nunca tem mais do que deveria

- As permissões do agente vêm da **função** dele, no escopo do time e do departamento onde está (doc 06 F2).
- Quando ele age **a pedido de uma pessoa**, vale a interseção: o que o agente pode **e** o que a pessoa pode. Um analista não consegue, por
  meio do agente, ver algo que ele mesmo não veria.
- A régua de visibilidade é a mesma das pessoas (doc 06 F3): o time vê os agentes do time e o trabalho deles; o líder do departamento vê
  todos os times abaixo; ir além disso é explícito.
- Ações sem desfazer continuam passando pelos portões (doc [28](28-harness-loop-grafo.md)), qualquer que seja a função.

## Quem fez o quê, a pedido de quem

Toda ação de um agente fica registrada com quatro nomes, visíveis na tela e na auditoria:

```
Agente de Cobrança  ·  a pedido de Marina (ou: rotina criada por Marina)  ·  aprovado por Carlos  ·  responsável: Carlos
```

Assim ninguém precisa adivinhar por que algo aconteceu, e a responsabilidade é sempre de uma pessoa.

Quando um agente delega a outro, a **cadeia de quem pediu** segue junto e limita o que o último pode fazer ao direito da pessoa que
começou (doc 09).

## Verificar o que os agentes fizeram por mim

| Visão | Para quem | O que mostra |
|---|---|---|
| **Feito para mim** | Cada pessoa | Tudo o que agentes fizeram a pedido dela ou em nome dela: entregues, em andamento, esperando por ela, com a evidência e o recibo de cada um; tempo economizado e custo |
| **Meus agentes** | Quem é responsável por agentes | Estado, entregas, erros, mudanças de autonomia, custo e o que cada agente aprendeu (ledger, doc 10) |
| **Página do time** | O time e o líder | **Pessoas e agentes lado a lado**: o que cada um está fazendo, entregas do dia, quem espera quem, carga de trabalho; botão "pedir a um agente do time" |
| **Organograma** | Toda a empresa | Departamentos e times com as pessoas e os agentes (os agentes podem ser escondidos com um filtro) |

O Time ao vivo ([32](32-time-ao-vivo.md)) ganha o filtro por departamento e por time, e a tela de controle de agentes mostra departamento,
time e responsável de cada agente.

### Relatório semanal do agente

Toda semana o responsável recebe (no inbox, no celular ou por e-mail) um relatório curto de cada agente dele: o que entregou, o que ficou
pendente, erros e escaladas, o que aprendeu, mudanças de autonomia e custo. O responsável pode **avaliar** a semana; a avaliação entra como
sinal no Learning Engine (doc 10).

## Ciclo de vida, como o de um membro

| Momento | O que acontece |
|---|---|
| **Entrada** | Replicado da Galeria ou criado; recebe departamento, time, função, responsável e "trabalha para"; o onboarding pergunta o que a área precisa e liga as conexões |
| **Período de experiência** | Começa em N1 (age com aprovação) e em canary; o responsável acompanha pelo relatório semanal |
| **Promoção** | Sobe de autonomia por tipo de tarefa quando o histórico prova qualidade, com aprovação do gestor (doc 10) |
| **Transferência** | Muda de time ou departamento; as permissões seguem a nova posição e o histórico fica |
| **Pausa** | Fica parado (férias da área, fim do expediente, decisão do responsável), sem perder estado |
| **Saída do responsável** | Quando a pessoa responsável sai da empresa, os agentes dela passam para o gestor do time, que confirma ou escolhe outro responsável; agentes pessoais são pausados e arquivados |
| **Desligamento** | Arquivado com exclusão lógica: some do dia a dia, mas o histórico, os recibos e a auditoria ficam |

## Modelo de dados (para a fundação)

O diretório de membros nasce na etapa **E1**, junto com tenancy, funções e roles, mesmo que os agentes só cheguem depois, para não
precisar migrar depois:

- `membros`: `id`, `organizacao_id`, `tipo` (`pessoa` | `agente`), referência ao usuário ou à instância de agente, nome, avatar.
- `participacoes_em_times`: `membro_id`, `time_id`, `principal` (sim ou não), papel no time (`membro` | `lider`). O líder é sempre uma pessoa.
- `perfis_de_agente`: `instancia_id`, `responsavel_usuario_id` (obrigatório), `funcao_id`, escopos de "trabalha para", expediente, fuso,
  orçamento.
- O `authz.can` recebe **membros** como sujeitos (pessoa ou agente), com a regra da interseção quando um agente age a pedido de uma pessoa.
- SCIM sincroniza só pessoas, departamentos e times; agentes são geridos no WWA+, mas ficam nos departamentos e times que o SCIM criou.

## Cuidados

- "Membro" é um conceito do produto: agentes não são funcionários, não assinam nada e não respondem por nada. A responsabilidade é sempre
  da pessoa responsável e de quem aprovou.
- Os limites de agentes por plano seguem o modelo comercial (doc 06 F4); agentes não contam como pessoas no plano.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 133 | **Diretório de membros com agentes** (modelo de dados, responsável obrigatório, função pelo mesmo sistema de roles, times e departamentos, "trabalha para", interseção de permissões, atribuição de quem fez o quê, ciclo de vida e passagem quando o responsável sai) | MVP (E1 modelo · E5 telas) |
| 134 | **Visões de convivência** (Feito para mim, Meus agentes, página do time com pessoas e agentes, organograma, relatório semanal do agente com avaliação) | MVP (E5–E6) |

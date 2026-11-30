# 28 · Harness, loop e grafo: as três camadas que decidem se um agente funciona

Quando um agente falha, quase nunca o problema está no prompt e raramente está no modelo: está no sistema em volta dele. Esse sistema tem
três camadas, e cada uma corrige um tipo diferente de falha. Este documento é a **doutrina** que o WWA+ aplica em dois lugares: nos agentes
dos clientes e na nossa própria construção. Ele não cria um componente novo. Diz o que cada componente que já existe precisa garantir.

Origem: o artigo "Harness, Loop, Graph: The 3 Layers That Decide If Your AI Agent Works" (nov/2026). Também foram aproveitadas ideias de
`wshobson/agents` e `msitarzewski/agency-agents` ([05](05-referencias-open-source.md)).

| Camada | Responde | Dá ao agente | No WWA+ mora em |
|---|---|---|---|
| **Harness** | O que o agente **pode** fazer | Mãos, memória e paredes (ambiente) | WWA+ Harness, Context Fabric, hub de conexões, Governor ([10](10-harness-wwa.md), [17](17-contexto-compartilhado-entre-provedores.md), [13](13-conexoes-canais.md)) |
| **Loop** | Como ele sabe que está **certo** | Uma verificação que pode falhar (evidência) | Supervisor, contrato de conclusão, listeners e rotinas ([10](10-harness-wwa.md), [22](22-configuracao-dos-modelos.md), [20](20-plataforma-2027.md)) |
| **Grafo** | O que acontece **depois** | Forma do trabalho: o passo certo, na hora certa, com as entradas certas (fluxo) | Runs e DAG de Tasks, workflows como código, Chefe ([09](09-orquestracao-e-controle-remoto.md), [20](20-plataforma-2027.md), [26](26-time-base-de-agentes.md)) |

A ordem é sempre **ambiente, depois evidência, depois fluxo**. Um loop é um grafo de um nó só com uma aresta de volta para si mesmo: o grafo
não substitui os loops, ele aparece quando vários loops precisam passar trabalho uns para os outros.

## 1. Harness: o que o agente pode fazer

Tire o modelo do diagrama: tudo o que sobra é o harness. São seis partes, e cada uma tem um lugar no WWA+.

| Parte | O que garante | Como o WWA+ aplica |
|---|---|---|
| **Contrato** | O pedido vira algo com linha de chegada antes de o agente agir | Toda tarefa tem um **contrato de tarefa**: objetivo, entradas, saída, restrições e **concluído quando** (ver abaixo) |
| **Mapa** | Contexto é orçamento de atenção, não depósito | `ROUTER.md` curto + índice, detalhes sob demanda ([25](25-grafos-faceis-e-ludicos.md), [27](27-engenharia-de-contexto.md)) |
| **Ferramentas** | Dez ferramentas estreitas valem mais que quarenta sobrepostas | Cada ferramenta declara entrada, saída, **estado de falha explícito**, nível de permissão e **preço de desfazer** (seção 4); o hub de conexões expõe só as necessárias ao agente |
| **Memória** | A janela de contexto é a RAM; o harness é o disco | `state.md` de cada trabalho com **objetivo, tentado, sabido, próximo e nunca** ([25](25-grafos-faceis-e-ludicos.md)); decisões ficam em arquivo e no ledger, não na conversa |
| **Paredes** | "Por favor, não mexa" é um desejo; permissão que o agente não tem é uma parede | O Governor, fora do modelo, decide se uma ação roda. **O mesmo sistema nunca inventa o plano, aprova o risco e executa o efeito** |
| **Rastros** | Falha sem rastro é mistério; com rastro é insumo | Contexto carregado, ferramentas chamadas, o que mudou, verificações, tentativas e custo de cada execução, com trace W3C ([06](06-fundacao-plataforma.md)) |

### O contrato de tarefa e o "concluído quando"

```
objetivo:        conciliar o extrato do Itaú de novembro
entradas:        extrato OFX, lançamentos do ERP, regras de conciliação da área
saída:           relatório de conciliação + lista de pendências
restrições:      não lançar nada no ERP; só sugerir lançamentos
concluído quando: toda linha do extrato tem lançamento casado ou está na lista de pendências
                  a soma casada + pendências = saldo do extrato (diferença 0,00)
                  o relatório está anexado à tarefa
```

O campo mais importante é **concluído quando**. Sem ele o agente resolve uma versão mais fácil da tarefa e diz que terminou. Uma tarefa sem
"concluído quando" verificável não passa da autonomia N1, e o brief do agente ([27](27-engenharia-de-contexto.md)) perde nota de prontidão.

### Cartão de plano antes de trabalho longo

Para tarefas longas, o agente mostra antes um **cartão de plano**: as etapas, o "concluído quando", as conexões e o custo estimado. A pessoa
aprova, ajusta ou deixa começar sozinho depois de uma contagem regressiva (configurável por agente e por time de modelos); durante o
trabalho o plano vira checklist, e etapas abertas no fim fazem o agente continuar ou escalar.

### Escrever cada regra duas vezes

Regra só em texto é seguida por um tempo e um dia é ignorada. Toda regra importante existe **duas vezes**:

```
GUIA (constituição, o agente lê)       Finanças nunca concede desconto acima da alçada do vendedor
VERIFICAÇÃO (Governor, não se discute)  ação "aplicar_desconto" com valor > alçada(vendedor) → bloqueia e pede aprovação
```

O guia explica o porquê; a verificação vale no dia em que o modelo ignora o guia. O compilador de política ([18](18-harness-personalizavel.md))
gera a verificação a partir da regra quando consegue, e o Laboratório de conduta marca como **"só orientação"** a regra que ainda não tem
verificação. Assim os erros passados viram infraestrutura e o próximo agente não precisa lembrar do incidente.

## 2. Loop: como o agente sabe que está certo

Com um bom harness o agente trabalha sozinho por uma hora e termina com "Pronto! Deve estar tudo certo". A palavra é "deve". O loop é o
ciclo de trabalho e retorno desenhado de propósito, e a regra dele cabe numa linha: **não repita com base em confiança, repita com base em
evidência**.

### Anatomia obrigatória

Todo listener, rotina, Run e tarefa longa declara as sete partes, e o esquema recusa a definição que não declara ([20](20-plataforma-2027.md)):

| Parte | Pergunta | Exemplo (cobrança) |
|---|---|---|
| **Gatilho** | O que inicia um ciclo | Boleto venceu há 3 dias |
| **Objetivo** | A condição exata, não "continuar melhorando" | Boleto pago ou acordo registrado |
| **Estado** | O que o próximo ciclo precisa saber | Tentativas, canal usado, promessa de pagamento |
| **Ação** | O que o agente pode fazer | Lembrete pelo canal autorizado, segunda via, propor acordo dentro da alçada |
| **Evidência** | Como sabemos que funcionou | Baixa do boleto no banco ou acordo assinado no sistema |
| **Feedback** | O que exatamente falhou | "Mensagem não entregue: número inválido" |
| **Parada** | Quando termina, aconteça o que acontecer | 3 lembretes, 15 dias ou pedido de não contato |

### Nem toda evidência vale o mesmo

| Força | Tipo | Exemplos no negócio | Contrato de conclusão ([22](22-configuracao-dos-modelos.md)) |
|---|---|---|---|
| Mais forte | **Determinística** | Soma bate, esquema valida, NF autorizada (status da SEFAZ), baixa no banco, registro lido de volta do CRM | Pode fechar como **ENTREGUE** |
| | **Observável** | O rastro mostra que a verificação rodou de fato; status de entrega do provedor | Pode fechar como **ENTREGUE** |
| | **Independente** | Revisor ou juiz de política em **outro contexto**; mais forte quando são **dois revisores de fornecedores diferentes** que concordam (revisão cruzada, doc [22](22-configuracao-dos-modelos.md)) | **PRECISA CONFERIR** quando não há evidência mais forte ou quando os revisores discordam |
| Mais fraca | **Autodeclaração** | "Parece bom", "tenho certeza", "deve passar" | Nunca fecha como ENTREGUE |

Uma verificação vale o que vale a coisa mais fraca que ela aceita como prova. Loop que aceita "o modelo disse que terminou" é loop de
autodeclaração, não importa quantos passos tenha.

### A verificação vem antes do trabalho

Antes de o agente tocar em qualquer coisa, o Planejador escreve o que é "verde" e confirma que **essa verificação falha no estado atual**
(senão não há o que fazer, ou a verificação não mede nada). Se não dá para escrever a verificação, a tarefa ainda não foi entendida: vira
pergunta para a pessoa, não execução. Escrever a verificação é escrever a especificação.

### Feedback, não veredito

"Falhou" é um veredito e diz quase nada. O Supervisor ([10](10-harness-wwa.md)) devolve feedback neste formato:

```
FALHOU     conciliação de 12/11
ESPERADO   diferença 0,00
VISTO      diferença 1.250,00 (tarifa de pacote sem lançamento no ERP)
CERCA      só a conta Itaú; não lançar no ERP
BECOS      casar por valor aproximado (tentativa 1)
```

ESPERADO × VISTO transforma luz vermelha em direção. BECOS impede que a tentativa três vire de novo a tentativa um.

### Saídas

Loop sem saída não é persistência, é vazamento de custo. Todo loop tem **teto de tentativas**, **teto de orçamento** e a regra do meio, a
mais importante: **o mesmo resultado duas vezes escala para a pessoa**. Quando o agente vê o mesmo resultado de novo, parou de aprender
com o loop; o que falta é algo que ele não enxerga ou a tarefa foi mal formulada. A escalada chega ao inbox com o estado, os becos e o
último feedback, e a pessoa decide. Um loop corrige o trabalho, mas não corrige a pergunta.

## 3. Grafo: o que acontece depois

Cada passo está ótimo, mas o pedido real nunca foi um passo só: "feche o mês" é conciliar, cobrar, provisionar e reportar. Um agente
fazendo tudo em fila, num contexto só, é lento, tem uma opinião só e corrige o próprio trabalho. O grafo é o Run com o DAG de Tasks do
doc [09](09-orquestracao-e-controle-remoto.md) e os workflows como código do doc [20](20-plataforma-2027.md):

| Peça | Definição |
|---|---|
| **Nó** | Um trabalho delimitado: uma entrada, uma saída |
| **Aresta** | Dependência real: a saída deste nó é entrada daquele |
| **Estado** | O que sobrevive entre os nós |

### Teste do início antecipado

A maioria das setas de um fluxo é hábito, não dependência. Para cada seta: **o que quebra se B começar antes de A terminar?** Se nada, a
seta sai e os dois rodam em paralelo. A conciliação e a régua de cobrança podem começar juntas; o relatório do mês não pode começar antes
das duas. O linter de workflows exige que toda aresta carregue um dado da saída de um nó para a entrada do outro e sugere paralelizar as
que não carregam.

### Quatro cortes

1. **Divida onde as coisas falham separadas.** Dois passos que quebram por motivos diferentes são dois nós; os que sempre quebram juntos são um.
2. **Cada trabalhador tem o próprio contexto.** Quatro agentes num contexto só são um agente com quatro chapéus: a primeira opinião escrita
   vira a de todos. Revisor e juiz de política rodam sempre em contexto separado ([17](17-contexto-compartilhado-entre-provedores.md)).
3. **Se a resposta nunca muda, é código.** Juntar, ordenar, deduplicar, somar e converter moeda são funções. Modelo só onde outra resposta
   também poderia estar certa.
4. **Congele o que passou.** Nó aprovado no portão vira somente leitura; quando algo falha, roda de novo **só aquele nó**, com o feedback.
   Rodar de novo o que já estava bom é só uma chance grátis de quebrar.

### Quando não usar grafo

A maioria das tarefas não precisa de um. Se os cinco nós cabem num loop só sem perder nada, fica o loop. O WWA+ começa todo agente novo
com harness e um loop, coleta rastros e só formaliza um grafo quando o trabalho pede; o visualizador de workflows sugere juntar nós que
nunca rodam em paralelo nem falham separados.

## 4. Portões pelo preço de desfazer

A pessoa é o nó mais lento e mais caro do grafo, então só fica onde um erro não pode ser desfeito. O portão é definido pelo **preço de
desfazer** da ação, nunca pela confiança do modelo:

| Preço de desfazer | Ações de negócio (exemplos) | Portão |
|---|---|---|
| **Um clique** | Rascunho, nota interna, tag, tarefa, relatório interno, sugestão de lançamento | Segue com a verificação verde |
| **Com limpeza** | Atualizar cadastro, mover negócio de etapa, mudar preço ou estoque, alterar configuração, mudar status ou rótulos em massa | Verde + rastro + segunda opinião (Revisor ou juiz de política em outro contexto) |
| **Sem desfazer** | Mensagem ou e-mail a cliente, publicação, pagamento, cobrança, emissão fiscal, contratação ou desligamento, envio de dados a terceiros | **Uma pessoa assina** |

O último nível não tem nota. Nem 0,95, nem 0,99: não existe número para o modelo bater, então não há o que discutir.

**Como isso convive com a autonomia N0–N3 ([10](10-harness-wwa.md)).** O Atendimento responde clientes sozinho, e cada resposta é uma ação
sem desfazer. A pessoa não assina cada mensagem: ela **assina a regra** ("responder dúvidas de prazo e status com dados do ERP, no tom da
marca, sem prometer desconto"), essa classe de ação passa pelo Laboratório de conduta e o histórico sustenta a promoção. Fora da classe
assinada, cada ação volta a pedir assinatura. A autonomia para ações sem desfazer vem sempre de **regra assinada por uma pessoa mais
histórico verificado**, nunca de uma nota de confiança do modelo.

Regras práticas:
- Toda ferramenta e toda ação de conector declara o preço de desfazer no manifesto (hub de conexões, Galeria). **Preço desconhecido conta
  como "sem desfazer".**
- O Governor aplica o portão; o agente pode sugerir a ação, mas não decide se ela roda.
- Toda ação com efeito que rodou gera um **recibo assinado** (ideia do `review-agent-governance`: assinatura Ed25519 verificável offline)
  anexado à auditoria. Ação negada não roda e não gera recibo.

## 5. Qual camada quebrou?

Antes de mudar qualquer coisa, ache o primeiro sintoma de cima para baixo nesta lista. Ele é o próximo conserto, não o seguinte.

| Sintoma | Conserte o |
|---|---|
| A pessoa copia e cola entre o agente e outro sistema | harness (ferramentas) |
| O agente tenta de novo o que já tentou | harness (memória) |
| "Concluído" não quer dizer nada até alguém conferir | loop (a verificação) |
| As tentativas queimam orçamento no mesmo erro | loop (feedback e saídas) |
| Cada passo está certo, mas o todo é lento | grafo (forma) |
| Uma falha faz tudo rodar de novo | grafo (portões e nós congelados) |
| O mesmo erro volta toda semana | todas as camadas (aprendizado) |

### Toda falha melhora o sistema

Corrigir a saída resolve uma vez; corrigir a **classe da falha** resolve para sempre. O Learning Engine ([10](10-harness-wwa.md)) classifica
cada falha na camada dona e arquiva a lição lá:

| Falha | A lição vira | Camada |
|---|---|---|
| Não via o status do pedido | Ferramenta de leitura do ERP | harness |
| Ofereceu de novo o plano que o cliente já recusou | Linha no "nunca" do estado do contato | harness |
| Mandou desconto fora da alçada | Permissão que ele não tem mais | harness (parede) |
| "Cobrança enviada" sem conferir o status do provedor | Verificação obrigatória no contrato | loop |
| A mesma falha de integração seis vezes seguidas | Saída por resultado repetido | loop |
| Comercial e Marketing abordaram o mesmo lead | Regra de divisão no Chefe | grafo |
| Correção de texto e mudança de preço com a mesma revisão | Portão por preço de desfazer | grafo |

Não há linha "prompt". "Cuidado para não duplicar trabalho" no prompt é esperança; uma regra de divisão no coordenador é estrutura. O
próximo modelo vai ler o prompt de outro jeito, mas uma verificação lê igual para sempre. Lição que só vira texto de prompt entra no ledger
marcada como **fraca** e não conta como aprendida.

## 6. Cinco erros que matam sistemas de agentes (e a defesa do WWA+)

| Erro | Defesa |
|---|---|
| Desenhar o grafo cedo demais | Agente novo nasce com harness e um loop; grafo só quando os rastros pedirem |
| O mesmo modelo faz e corrige | Verificação determinística primeiro, Revisor em outro contexto depois, pessoa no que não se desfaz |
| "Continue tentando" como loop | Esquema obrigatório com objetivo, evidência, teto e saída |
| Harness como gaveta de bagunça | Só as ferramentas necessárias ao agente; diagnóstico de skills e ferramentas que nunca disparam ([24](24-cerebro-wiki-viva.md)) |
| Culpar o modelo | Diagnóstico por camada e lição arquivada na camada dona |

## 7. Checklist de prontidão

Entra na nota de prontidão do brief ([27](27-engenharia-de-contexto.md)) e na revisão antes de publicar na Galeria ([23](23-galeria-skills-e-agentes.md)).

**Harness**
- O sucesso está definido antes da execução ("concluído quando")
- O guia raiz é um mapa, não um manual
- Toda ferramenta tem contrato, estado de falha e preço de desfazer
- As decisões vivem em arquivos e no ledger, não na conversa
- O agente roda em sandbox ou área de trabalho isolada
- Toda chamada de ferramenta tem rastro

**Loop**
- O verde foi escrito antes do trabalho
- A verificação falhou pelo menos uma vez de propósito
- O feedback diz esperado × visto
- Há teto de tentativas e de orçamento
- O mesmo resultado duas vezes escala

**Grafo**
- Tentou-se primeiro um loop só
- Toda seta passou no teste do início antecipado
- Cada trabalhador tem o próprio contexto
- Nós aprovados ficam congelados
- Os portões são pelo preço de desfazer, não pela confiança

Se várias respostas forem "não", um modelo mais esperto não salva: só faz a falha mais rápida e mais cara.

## 8. Na construção do WWA+ (nós dois)

A mesma doutrina vale para o repositório ([27](27-engenharia-de-contexto.md), spec 001):
- Cada tarefa do `tasks.md` tem **concluído quando** com comandos que falham antes e passam depois.
- Toda regra importante do repositório existe **duas vezes**: em `AGENTS.md` ou nas regras por caminho, e como lint, teste de fronteira ou
  passo de CI. Ex.: "a UI não acessa o banco" vira lint que falha se `apps/web/**` importar `packages/db/**`.
- Todo achado de verificador traz uma **dica de correção concreta**; uma verificação de **deriva** aponta links quebrados, docs
  desatualizados e arquivos de contexto acima do limite (ideia do `make garden` do `wshobson/agents`).
- `AGENTS.md` é o único arquivo de contexto escrito à mão; `CLAUDE.md` aponta para ele.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 110 | Contrato de tarefa e evidência (concluído quando, força da evidência no contrato de conclusão, verificação antes do trabalho, feedback esperado × visto, saídas) | MVP |
| 111 | Portões pelo preço de desfazer e recibos assinados | MVP |
| 112 | Linter de grafos (dependência real nas arestas, nós congelados, nós determinísticos, contexto próprio, sugestão de colapsar em loop) | v0.2 |
| 113 | Diagnóstico por camada e lições na camada dona | v0.2 |

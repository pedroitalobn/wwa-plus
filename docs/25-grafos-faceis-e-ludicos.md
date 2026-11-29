# 25 · Engenharia de grafos fácil e lúdica: o Mapa Vivo

> **Engenharia de grafos** é desenhar explicitamente **nós, relações e transições de estado** para que o trabalho e o conhecimento de um
> sistema de IA possam ser consultados. Tem duas metades: o **grafo de conhecimento** (o que os agentes sabem) e o **grafo de orquestração**
> (como eles executam). O desafio é que isso costuma exigir especialista. No WWA+, a empresa constrói os dois **sem saber que está fazendo
> engenharia de grafos**, num **Mapa Vivo** que é fácil, visual e divertido de usar.

## Um mapa, duas lentes

| Lente | O que mostra | Base |
|---|---|---|
| **Conhecimento** | Entidades da empresa (clientes, produtos, contratos, processos, pessoas-chave) e como se ligam, com o recibo de cada ligação | Wiki viva e Modelo Canônico (docs 07 e 24) |
| **Trabalho** | Agentes, Runs, tarefas e dependências, listeners, workflows e o fluxo de eventos ao vivo | Orquestração e plataforma 2027 (docs 09 e 20) |

A lente Trabalho também tem uma tela própria, o **Time ao vivo** (Órbita, Escritório isométrico e Lista), descrita no doc [32](32-time-ao-vivo.md).

As duas lentes ficam no mesmo canvas: clicar num cliente mostra o que se sabe dele **e** que agentes estão trabalhando nele agora.

## Construir sem esforço

| Como | O que acontece |
|---|---|
| **Começar pronto** | Modelos por setor (varejo, clínica, contabilidade, SaaS) trazem os tipos de entidade e relação iniciais; nada de desenhar esquema do zero |
| **Agentes propõem** | Ao ingerir documentos, e-mails, ERP e Uniq, agentes extraem entidades e propõem ligações, sempre com o recibo |
| **Arrastar e soltar** | Soltar um arquivo no mapa faz as entidades dele aparecerem e se conectarem |
| **Falar ou escrever** | "O contrato 123 é da Loja X e vence em março" vira nós e ligações; funciona por voz no celular |
| **Workflows descritos** | "Quando um boleto vencer há 3 dias, o agente de cobrança manda lembrete e avisa o gerente" vira código (doc 20) e aparece desenhado no mapa |

## A parte lúdica

### O jardim (metáfora visual opcional)
Coerente com a visão da "base do jardim" (doc 01), o mapa pode ser exibido em **modo jardim** ou em **modo técnico**:

| No jardim | No grafo |
|---|---|
| Plantas | Entidades |
| Raízes | Ligações |
| Água e sementes | Fontes novas (documentos, conversas, dados) |
| Jardineiros | Agentes que mantêm o conhecimento |
| Folhas secas | Páginas desatualizadas |
| Ervas daninhas | Duplicatas e contradições |
| Plantas soltas | Entidades sem ligação |
| Crescimento | Cobertura do Cérebro da Empresa ao longo do tempo |

### Revisão em cartas (5 minutos por dia)
- No celular ou na web, os agentes mostram **cartas** com propostas: "Loja X ↔ contrato 123 (fonte: e-mail de 12/11)".
- Deslizar para **aceitar**, **recusar** ou **corrigir**; cada decisão vira sinal de aprendizado (doc 10) e melhora as próximas propostas.
- Ritual curto ("regar o jardim"), com lembrete opcional; quem revisa vê o impacto ("suas revisões responderam 34 perguntas esta semana").

### Missões
- Metas pequenas e claras que completam o contexto da empresa: "conecte seus 10 maiores clientes aos contratos", "mapeie o processo de
  cobrança", "ensine ao agente as 5 perguntas mais comuns do suporte".
- Barra de progresso do Cérebro por área ("Comercial 72% · Financeiro 40%"), conquistas e progresso do time **opcionais** (sem ranking forçado).

### Explorar e brincar
- **Pergunte ao mapa**: a pergunta acende o caminho de nós e recibos que sustenta a resposta.
- **Linha do tempo**: ver o jardim crescer mês a mês (time-lapse).
- **Zoom**: empresa → área → cliente → conversa.
- **Modo simulação ("e se?")**: soltar um evento de teste (um boleto vencido, um lead novo) e **ver ele percorrer** listeners, agentes e
  aprovações no mapa, antes de ligar em produção.
- **Replay**: assistir a um Run como o replay de uma partida, com cada agente, mensagem e decisão.

## O motor por baixo do mapa (o que realmente deixa rápido)

Referência: post sobre graph engineering em segundos cérebros (escrito para cofres do Obsidian; o WWA+ aplica as mesmas ideias **sem
exigir Obsidian**: tudo acontece na própria interface). Tese: **"o grafo bonito é para você; o índice é para o modelo.
Só um deles deixa mais rápido."** Sem estrutura, cada pergunta faz o modelo ler o acervo inteiro (milhares de notas, centenas de milhares
de tokens); com o motor certo, ele lê **2 ou 3 arquivos** e responde em menos de um segundo, mais barato e acertando mais.

### As quatro peças, num único diretório por escopo

```
cerebro/<organização ou workspace ou agente>/
├─ ROUTER.md     # lido em toda sessão; mapa curto (< 500 tokens): "cobrança fica aqui, o cliente X ali"
├─ index.md      # uma linha por nó: nome | link | uma frase do que contém
├─ nodes/        # uma ideia por arquivo (cliente-acme.md, regras-de-cobranca.md…)
├─ routines/     # como salvar e como encontrar
└─ state.md      # o que sobrevive entre sessões: o que foi tentado, o que funcionou, o que não
```

| Peça | Regra | Como o WWA+ garante |
|---|---|---|
| **Router** | Mapa, não manual; **menos de 500 tokens**; só fatos e direções | Gerado e mantido pelos agentes; fica no prefixo estável do prompt (cache, doc 10); o linter avisa quando incha |
| **Índice** | **Uma linha por nó**, atualizada desde o primeiro dia; é a peça mais importante | Toda criação ou mudança de nó atualiza o índice automaticamente; o `/health` aponta deriva |
| **Nós** | Uma ideia por arquivo, título que diz o conteúdo; inimiga: a **mega-nota** | O linter propõe dividir mega-notas (vira carta na revisão) |
| **Ligações** | Link dentro do nó para o que ele **realmente depende**; dez ligações certeiras valem mais que cinquenta | Propostas de ligação com recibo; o linter marca excesso como ruído |

### Recuperação como lógica, não como chamada de modelo

Encontrar é um problema de correspondência, não de inteligência. O pipeline de recuperação do WWA+ roda **sem chamar modelo** até ter a evidência:

1. Reduzir a pergunta a palavras-chave (sem o "enchimento").
2. Pontuar os nós **só pelo índice**, sem abrir nada (BM25/palavras-chave; vetores como desempate opcional).
3. Abrir **só o melhor** nó, não três "por garantia".
4. Ler **só a seção** que responde, não a nota inteira.
5. Seguir **uma ligação** se a seção apontar para outro nó.
6. Só então o modelo roda, **uma vez**, com a evidência em mãos.

As etapas 1 a 5 não custam tokens; o modelo fica para pensar.

### Provar, não acreditar

- O Laboratório (doc 18) roda **as mesmas perguntas** contra o acervo cru e contra o grafo e mostra uma tabela: **tokens, tempo e acerto**.
- No Mapa Vivo, isso aparece como um medidor de economia: "esta pergunta custou 3 arquivos em vez de 2.000" e "o grafo economizou X
  créditos este mês". A economia é a parte mais lúdica de todas.

### Memória que acumula

- O `state.md` de cada escopo (e o ledger de aprendizado, doc 10) registra o que foi tentado e o resultado: toda execução **começa lendo e
  termina escrevendo**.
- O valor fica no **router, no índice, nas ligações e nas regras**, em markdown que a empresa possui: trocar o modelo no ano que vem não
  perde nada.

### Erros comuns viram checagens automáticas

| Erro | Checagem no `/health` e carta de correção |
|---|---|
| Acervo cru, sem router nem índice | Bloqueia o modo "ler tudo" em acervos grandes e propõe gerar router e índice |
| Router inchado | Avisa acima de 500 tokens e propõe enxugar |
| Índice ausente ou desatualizado | Aponta nós sem linha e linhas sem nó |
| Mega-notas | Propõe dividir por ideia |
| Modelo fazendo a busca | Mostra quanto custou e liga a recuperação por lógica |
| Sem memória entre sessões | Cria o `state.md` do escopo |
| Estrutura antes de conteúdo | Missões só aparecem quando há material: **escrever primeiro, depois estruturar** |

## Cuidado de engenharia por baixo

- Tipos de entidade e relação seguem o **Modelo Canônico** (a ontologia); toda ligação tem **recibo** e versão.
- Armazenamento: wiki em markdown (doc 24) + índice de grafo no Postgres; um banco de grafo embutido (ex.: Ladybug, sucessor do Kuzu, MIT)
  pode entrar se o volume exigir. Consultas percorrem o grafo **sem chamar LLM a cada salto**.
- O mapa só aparece onde agrega valor: tarefa avulsa e documento isolado não precisam de grafo, e um workflow desenhado como grafo não é,
  por isso, um grafo de conhecimento.
- Acessibilidade: toda visão do mapa tem uma **visão em lista** equivalente; a gamificação é desligável.
- Bibliotecas de visualização com licença compatível (React Flow, Sigma.js/graphology, Cytoscape.js são MIT); o SDK do tldraw exige licença
  comercial para uso sem marca d'água, então só entra com licença.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Mapa com as duas lentes (conhecimento e trabalho), modelos por setor, propostas de agentes com recibo, revisão em cartas, pergunte ao mapa, visão em lista |
| **v0.2** | Modo jardim, missões e progresso por área, arrastar arquivos, edição por voz, modo simulação, replay de Runs |
| **v1** | Linha do tempo, banco de grafo embutido para grandes volumes, conquistas e progresso do time opcionais |

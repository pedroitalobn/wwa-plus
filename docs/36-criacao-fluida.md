# 36 · Criar agentes e workflows sem fricção

Criar um agente ou um workflow no WWA+ tem de ser tão fluido quanto pedir algo a um colega. Quem cria é gestor, analista ou dono de
empresa, não programador. Por isso a regra é: **conversa primeiro, cartões e prévias depois, terminal nunca** (para quem não pediu o modo
desenvolvedor). Nada de telas que imitam terminal, painéis de log, JSON à mostra ou canvas de nós emaranhados como caminho padrão.

> **No produto (fase E6-001, spec 139):** o workflow nasce de uma frase, vira cartões editáveis, simula sem efeitos e só então liga. O código
> aparece como a mesma definição em TypeScript; código livre em sandbox, passos em paralelo e edição por conversa ficam para depois.

## Princípios

1. **Começa por uma frase.** A pessoa diz o que quer em linguagem natural (escrevendo ou falando, inclusive no celular).
2. **O WWA+ propõe, a pessoa ajusta.** Em vez de um formulário vazio, aparece uma **prévia pronta** que a pessoa corrige com palavras
   ("mais formal", "não ofereça desconto") ou com um toque.
3. **No máximo 3 perguntas, sempre com resposta sugerida.** O que dá para descobrir sozinho (site, CNPJ, conexões, área) não vira pergunta.
4. **Ver funcionando antes de ligar.** Todo agente e todo workflow passam por um teste com dados de exemplo antes de publicar.
5. **Linguagem do negócio.** "Quando chegar um pedido", "conferir estoque", "avisar o cliente no WhatsApp"; nunca "trigger", "node",
   "payload", "webhook" na tela padrão.
6. **Tudo tem desfazer.** Cada mudança vira uma versão; voltar é um clique.
7. **Design system WWA**: cartões, cápsulas, o agente animado reagindo enquanto é criado, transição de foco; erros em frase simples.
8. **O modo desenvolvedor existe, mas é opcional**: CLI `wwa`, agents as code, SDK, "ver código" e painéis técnicos no desktop para quem
   liga. Nunca é o padrão nem aparece no caminho de quem não pediu.

## Criar um agente

```
"Quero um agente que cobre os boletos vencidos pelo WhatsApp, com educação"
   │
   ▼
Cartão de prévia do agente ─ nome sugerido, área (Finanças), forma e cor animadas,
   │                          o que ele vai fazer em 3 linhas, conexões que precisa,
   │                          autonomia inicial (N1: pede aprovação), custo estimado por mês
   ▼
Até 3 perguntas com sugestão ─ "Depois de quantos dias de atraso?" [3 dias]
   │                            "Pode propor parcelamento?" [Sim, até 3x]
   ▼
Conectar o que falta ─ um clique e um login (doc 33)
   ▼
Teste ─ conversa simulada com um cliente de exemplo + execução gravada; a pessoa vê o que ele faria
   ▼
Publicar ─ entra como membro do time de Finanças, com responsável (doc 34), em N1 e canary
```

- **Orçamento de fricção**: do pedido ao agente testado em **até 3 minutos**, **até 5 cliques** e **até 3 perguntas**; publicado em até
  5 minutos quando as conexões já existem (complementa o doc [11](11-instalacao-e-friccao.md)).
- **Outros jeitos de começar**, com o mesmo cartão de prévia no final:
  - **Replicar da Galeria** ([23](23-galeria-skills-e-agentes.md));
  - **A partir de um documento**: manual, procedimento ou planilha da empresa viram skill e regras do agente;
  - **Me observe fazendo** (v0.2): a pessoa faz a tarefa uma vez (no chat com o agente ou no navegador do desktop) e o agente propõe a
    skill ou o workflow a partir do que viu.
- **Primeiras tarefas**: todo agente recém-publicado sugere três primeiras tarefas da área para a pessoa experimentar na hora.
- **Editar depois** é conversar com o próprio agente ou com o Chefe: cada mudança aparece como **antes e depois** em frases, passa pelo
  linter da constituição (doc 22) e pode ser desfeita.

## Criar um workflow

```
"Quando chegar um pedido no site, conferir o estoque, emitir a nota e avisar o cliente no WhatsApp"
   │
   ▼
Fluxo em cartões verticais ─ [Quando chegar um pedido no site]
   │                         [Conferir estoque no Omie]
   │                         [Se faltar produto → avisar Vendas] / [Se tiver → emitir NF-e]
   │                         [Avisar o cliente no WhatsApp] (precisa de aprovação: sem desfazer)
   ▼
Simulação ─ roda com um pedido de exemplo SEM efeitos: mostra, cartão por cartão, o que aconteceria
   ▼
Ativar ─ com os portões pelo preço de desfazer (doc 28) e a escuta ligada
```

- **O código é a fonte da verdade** (doc [20](20-plataforma-2027.md) §7): o agente escreve o workflow em código; a tela mostra uma
  **sequência de cartões** legível, não um canvas de nós.
- **Ajustes direto nos cartões** viram mudanças no código: reordenar, trocar a conexão, editar a mensagem, mudar o agente ou o modelo de um
  passo, travar um passo (congelado, doc 28), apagar.
- **Ramos "se / senão"** aparecem como dois cartões lado a lado com a condição escrita em português; entradas e saídas de cada passo têm
  nomes de negócio ("pedido", "nota fiscal", "cliente"), e o tipo (texto, arquivo, imagem) só aparece se não casar.
- **Avisos em palavras**: um passo que pode repetir para sempre mostra "este passo pode repetir sem parar: defina um limite"; uma seta que
  não carrega nada mostra "estes dois passos podem rodar juntos" (teste do início antecipado, doc 28).
- **Várias pessoas editando**: os cartões mostram quem está olhando e editando cada passo, e as edições se juntam sem perder trabalho
  (coerente com o diferencial "o time trabalha junto", doc 19).
- **Ver código** é um botão do modo desenvolvedor; o grafo completo de nós existe para quem quiser, no visualizador (spec 112).

## Como medimos

- Tempo mediano até o primeiro agente testado e até o primeiro workflow ativo; abandono em cada passo; número de perguntas feitas; quantas
  vezes a pessoa precisou do modo desenvolvedor.
- Esses números entram nos portões de release de fricção (doc 11): se um fluxo de criação passar do orçamento, o release trava.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 138 | **Criação de agente em conversa** (frase → cartão de prévia → até 3 perguntas → conexões → teste → publicar; a partir de documento; editar em linguagem natural com antes e depois; orçamento de fricção) | MVP (E5) |
| 139 | **Workflow descrito em linguagem natural** (código como fonte, cartões verticais editáveis que escrevem o código, ramos legíveis, simulação sem efeitos, avisos em palavras, ver código no modo desenvolvedor) | MVP (E6) |
| 140 | **Me observe fazendo** (aprender uma skill ou workflow a partir de uma demonstração) | v0.2 |

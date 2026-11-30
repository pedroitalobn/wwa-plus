# 33 · Integrações e conectores MCP: plugar qualquer sistema sem fricção

Os canais (WhatsApp, redes, sites) estão no doc [13](13-conexoes-canais.md). Este documento cobre a outra metade do hub de conexões: as
**ferramentas e sistemas** que os agentes usam (ERP, CRM, banco, planilhas, e-mail, agenda, qualquer SaaS) e os **servidores MCP**.
Até aqui tínhamos as decisões soltas (MCP como padrão, ADR 009; agregadores como Composio e Pipedream, ADR 012; specs 016 e 057). Aqui
elas viram uma área única e robusta.

## A ideia em uma frase

Toda ferramenta, venha de onde vier, chega aos agentes **como tool MCP**, passando por um **Gateway MCP do WWA+** que guarda as credenciais,
aplica permissões e portões e registra tudo. Para a pessoa, conectar é **um clique e um login**.

## De onde vêm as ferramentas

| Fonte | O que é | Para quê | Quem mantém |
|---|---|---|---|
| **Conectores nativos WWA** | Conectores tipados, mapeados para o Modelo Canônico ([07](07-contexto-empresarial.md)) | Sistemas que mais importam para o contexto: Omie, Bling, Conta Azul, Asaas, Pipedrive, RD Station, HubSpot, Google Workspace, Microsoft 365, NF-e, CNPJ/CEP; depois TOTVS e os de EUA e Europa ([14](14-global-idiomas-paises-moedas.md)) | WWA |
| **Composio** (agregador padrão) | Centenas de apps com autenticação gerenciada, contas conectadas por usuário e sessões de ferramentas | A cauda longa de SaaS sem esforço nosso | Composio, atrás do nosso adaptador |
| **Pipedream Connect** (segundo agregador) | Mesmo papel, outro catálogo | Cobrir o que faltar e não depender de um só fornecedor | Pipedream, atrás do mesmo adaptador |
| **Servidores MCP remotos** | Qualquer servidor MCP por URL (`https://…/mcp`) | Fornecedores que já publicam MCP oficial (Notion, Linear, Stripe, Sentry, Uniq e muitos outros) e os servidores próprios do cliente | O fornecedor ou o cliente |
| **Servidores MCP locais** | Servidores que rodam como processo (stdio): pacotes npm, PyPI ou Docker | Ferramentas que só existem localmente ou que o cliente prefere rodar perto dos dados | Rodam no desktop ou num sandbox da WWA+ Cloud |
| **HTTP / OpenAPI** | Importar uma especificação OpenAPI e gerar as tools | APIs internas do cliente sem MCP | O cliente |
| **Uniq** | Canais, CRM, campanhas e ações pelo MCP da Uniq ([16](16-conta-uniq-conectada.md)) | Tudo o que a conta Uniq destrava | Uniq, integrada e nunca fundida |

Os agregadores ficam atrás de uma interface `ProvedorDeIntegracao` (catálogo, iniciar conexão, executar tool, listar contas, revogar), então
trocar ou somar fornecedor não muda nada para o agente nem para a pessoa.

## Conectar em um clique (o fluxo plug and play)

```
Galeria de conexões ─► "Conectar" ─► login no sistema (janela de OAuth) ─► escolher o alcance
   ├─ de quem é: só minha · do meu time · da organização (conta de serviço)
   ├─ o que pode: só leitura · leitura e escrita
   └─ quais agentes podem usar
 ─► revisar as tools (cada uma com o preço de desfazer; escrita começa pedindo aprovação)
 ─► teste automático (uma chamada de leitura) ─► pronto
```

- **Orçamento de fricção: até 60 segundos**, sem copiar chave quando o sistema tem OAuth. Sem OAuth, a pessoa cola a chave num campo que
  valida na hora e explica onde achá-la.
- **Adicionar pelo chat**: a pessoa pede a qualquer agente "conecte o servidor MCP https://…/mcp"; o agente mostra o cartão da conexão e a
  pessoa aprova, com as mesmas regras de admin. **Chaves só são digitadas no formulário seguro**, nunca na conversa; se alguém colar uma
  chave no chat, ela é mascarada, não vai para o modelo nem para o histórico, e o WWA+ sugere trocá-la. Servidores que recebem a chave num
  **cabeçalho próprio** (não só `Authorization`) são suportados no mesmo formulário (ideia confirmada pelo anúncio do OpenBot 1.2.3).
- O agente também pode **propor** a conexão quando precisa dela ("Finanças precisa ler o Omie para conciliar"): aparece um cartão e a pessoa
  confirma; o agente nunca instala nada sozinho (doc 19).
- Dá para aprovar uma conexão pelo celular.
- O onboarding (doc 11) sugere as conexões a partir do site, do CNPJ e das áreas ativadas.

### MCP remoto com OAuth plug and play

O WWA+ é um cliente MCP completo da **especificação de autorização do MCP** (revisão 2025-11-25), então qualquer servidor que siga o padrão
conecta só com a URL:
1. O cliente chama o servidor, recebe `401` e descobre o servidor de autorização pelos **metadados do recurso protegido** (RFC 9728), com o
   endereço `.well-known` como alternativa.
2. Lê os metadados do servidor de autorização e se identifica por um **Client ID Metadata Document** que o WWA+ publica (por exemplo
   `https://wwa.plus/oauth/mcp-client.json`, e um por domínio white-label); quando o servidor não suporta, usa registro dinâmico de cliente.
3. OAuth 2.1 com **PKCE** e **indicador de recurso** (RFC 8707), para o token valer só para aquele servidor.
4. O token vai para o cofre da organização; renovação automática; revogação na hora.

Servidores sem OAuth recebem chave ou cabeçalho pelo mesmo campo validado. Servidores que pedem dados extras na hora (elicitação) mostram a
pergunta para a pessoa, nunca para o modelo decidir sozinho.

Quando o agente roda num host remoto ou na WWA+ Cloud, o **login acontece no navegador da pessoa** e o retorno do OAuth é repassado com
segurança ao lugar onde o agente roda (o token nunca passa pelo aparelho da pessoa em texto aberto).

### Composio e white-label

- O WWA+ usa **as próprias configurações de autenticação** no Composio (os próprios apps OAuth registrados no Google, Microsoft, Slack,
  GitHub e afins), então a tela de consentimento mostra **WWA+**, e no white-label a **marca do parceiro**, nunca o nome do agregador.
- Cada conexão do Composio vira uma conta conectada ligada ao dono certo (pessoa, time ou organização) e ao workspace.
- As tools chegam ao Gateway e passam pelas mesmas regras de todas as outras.

## O Gateway MCP do WWA+ (o coração da área)

Toda chamada de ferramenta de todo agente passa por ele: WWA+ Harness, e também Claude Code, Codex, Hermes e agentes ACP, que recebem as
conexões pelo Context Fabric como um servidor MCP único ([17](17-contexto-compartilhado-entre-provedores.md)).

| Função | Como |
|---|---|
| **Identidade** | Cada chamada carrega o Principal (pessoa, agente e organização); o gateway decide qual conta usar (a da pessoa ou a compartilhada) |
| **Credenciais fora do agente** | O segredo é injetado pelo gateway na saída; nem o modelo nem o harness o veem (doc 06 e spec 081) |
| **Permissões** | RBAC e régua de times e departamentos: o agente de RH não lê o financeiro; quem usa o agente só alcança o que ele próprio poderia |
| **Portões** | Cada tool tem **preço de desfazer** (declarado pelo conector nativo, inferido pelos metadados do agregador ou do MCP; desconhecido = sem desfazer); escrita passa por aprovação conforme a autonomia (doc [28](28-harness-loop-grafo.md)) |
| **Ferramentas certas para cada agente** | Cada agente recebe só os conjuntos de tools que precisa; o resto se acha por busca (`buscar_ferramentas`); nomes com prefixo da conexão para não colidir |
| **Fixação de definições** | Na aprovação, o gateway guarda a impressão (hash) do nome, descrição e esquema de cada tool; se o servidor mudar a definição, a tool vai para **quarentena** até alguém revisar (defesa contra troca silenciosa) |
| **Conteúdo não confiável** | Descrições e respostas de tools são marcadas como dado, nunca como instrução; descrições passam por verificação de injeção de prompt antes da aprovação |
| **Conteúdo remoto nas respostas** | Imagens, fontes e links externos em respostas de agentes e artefatos **não carregam por padrão** (evita vazamento por URL); a pessoa libera por resposta ou a organização libera domínios confiáveis |
| **Saída de dados** | Limites de tamanho; mascaramento opcional de dados pessoais; servidores locais só falam com os destinos permitidos |
| **Confiabilidade** | Tempo limite, novas tentativas com idempotência, disjuntor por conexão, cache de leituras, saúde verificada periodicamente |
| **Rastro e custo** | Trace W3C, recibo assinado de toda ação com efeito, custo por chamada e por conexão no painel de consumo |
| **Erros** | Erro técnico nunca vai para a tela nem para o modelo cru: vira frase simples, com o original no log mascarado |

## Contas e credenciais

- Uma **conexão** é: fonte, conta, dono (pessoa, time ou organização), escopos, agentes autorizados e estado.
- Contas pessoais servem ao Assistente pessoal e a quem age em nome da pessoa; contas da organização servem aos agentes de área.
- Chaves do time e pool com failover seguem a spec 081.
- **Saída de uma pessoa** da empresa: as conexões pessoais dela são desligadas na hora; as da organização continuam.
- Alertas de token perto de expirar, renovação automática e reconexão em um toque (web e celular).

## Catálogo

O catálogo de conexões é a **aba Conexões da Galeria** (doc [23](23-galeria-skills-e-agentes.md)): mesma vitrine, mesmos cartões e selos dos agentes, skills e apps.

- Alimentado pelos conectores nativos, pelos catálogos do Composio e do Pipedream e por um **espelho curado do registro oficial de MCP**
  (registry.modelcontextprotocol.io, com `server.json` e namespaces verificados); o produto consome o espelho, não o registro direto, como o
  próprio registro recomenda.
- Cada cartão mostra: o que faz, como autentica, as tools com o preço de desfazer, quem publica e se é verificado, licença, saúde e custo.
- Selos: **Nativo WWA**, **Verificado** (passou na revisão e nos testes do gateway), **Comunidade** e **Da sua empresa**.

## Tela de conexões

Lista de conexões com estado (ativa, expirando, com erro, em quarentena), dono, último uso, agentes que usam, tools ligadas, chamadas e custo
do mês; botões de testar, reconectar, revogar e revisar tools. Toda a tela tem equivalente na API e no MCP do WWA+ (doc 29).

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 127 | **Gateway MCP** (identidade, credenciais na saída, permissões, portões, conjuntos por agente, fixação de definições, conteúdo não confiável, confiabilidade, rastro) + **cliente MCP remoto com OAuth plug and play** (RFC 9728, CIMD, registro dinâmico, PKCE, indicador de recurso) | MVP (E4) |
| 128 | **Adaptador de agregadores**: Composio como padrão e Pipedream Connect, com apps OAuth próprios e white-label | MVP (E4) |
| 129 | **Catálogo e tela de conexões** (espelho do registro de MCP, cartões, selos, revisão de tools, saúde, alertas, saída de pessoas) | MVP (E4) |
| 130 | **Servidores MCP locais** em sandbox na WWA+ Cloud (versões fixas, rede limitada) e no desktop | v0.2 (cloud) · depois do núcleo (desktop) |

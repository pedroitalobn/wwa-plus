# 42 · Hosts compartilhados, VPS plug and play e Auditoria e Uso

Empresas grandes querem duas coisas que os produtos de agentes ainda não entregam juntas. Primeiro, **rodar agentes na máquina delas**:
o computador potente do escritório, um servidor no data center ou uma VPS que elas já pagam, perto dos arquivos, das redes internas e
das credenciais que não podem sair de lá. Segundo, que **as pessoas da empresa usem esses agentes de qualquer lugar**, com o mesmo
controle de acesso do resto do produto, sem abrir porta no firewall nem montar VPN. E por cima disso, **ver tudo**: quem usou o quê, com
qual agente, em qual máquina, quanto consumiu. Este documento junta as três peças. Ele refina os docs [09](09-orquestracao-e-controle-remoto.md)
(host, relay e controle remoto), [12](12-harness-local-credencial.md) (harness, local e credencial), [19](19-multiplayer-e-compartilhamento.md)
(compartilhar por time e departamento) e [06](06-fundacao-plataforma.md) F3 e F4 (times, departamentos e consumo).

## 1 · O host como recurso da organização

Até aqui o **host** (doc 09) era o computador de uma pessoa, que ela controla do celular. Agora ele também pode ser **da organização**.

| Conceito | O que é |
|---|---|
| **Host** | Uma máquina pareada com o WWA+ que executa agentes: desktop, servidor, VPS ou ambiente da WWA+ Cloud. Roda o mesmo software em todos os casos (orquestrador, drivers de harness, WWA+ Harness) |
| **Dono do host** | Pessoa (host pessoal) ou **organização** (host compartilhado). Host da organização tem uma **pessoa responsável** obrigatória, como os agentes (doc 34) |
| **Acesso ao host** | Concedido a **pessoas, times ou departamentos** (a árvore da spec 133), com um papel: **usar** (conversar com os agentes que rodam lá, abrir sessões), **operar** (criar e configurar agentes no host) ou **administrar** (credenciais, políticas, desligar). Herda pela árvore: dar ao departamento vale para os times abaixo |
| **Agentes no host** | Cada agente tem o host onde roda. Quem tem acesso ao host e permissão no agente conversa com ele de qualquer cliente (web, desktop, celular, CLI, MCP) |
| **Credenciais no host** | Chaves de API e logins de assinatura dos provedores ficam no **cofre local do host** e nunca sobem para a nuvem; a nuvem só sabe que existem (tipo, provedor, validade), nunca o valor |

O controle de acesso é o mesmo `authz.can()` de sempre (spec 004), com novas permissões (`hosts.use`, `hosts.operate`, `hosts.admin`) e
escopo do host. A régua de visibilidade (spec 133) vale para as sessões: cada um vê as suas e as do time; o líder vê as do departamento.

## 2 · Acesso remoto seguro (túnel só de saída)

```
 Pessoa (web · celular · desktop · CLI)                                Host da empresa (escritório, data center ou VPS)
        │  login WWA+ (spec 003) + authz.can(hosts.use)                 │  túnel de SAÍDA (TLS + mTLS) aberto pelo host
        ▼                                                               ▼
 ┌──────────────────────────────── Plano de controle WWA+ ─────────────────────────────────┐
 │ identidade · funções · times · registro de hosts e dispositivos · broker do relay ·      │
 │ auditoria · consumo                                                                      │
 └──────────────────────────────────────────────────────────────────────────────────────────┘
        └──────────── relay: liga o cliente ao túnel do host; não guarda nem lê o conteúdo ────────────┘
```

| Camada | Como |
|---|---|
| **Rede** | O host abre **só conexões de saída** (443) para o relay; nenhuma porta de entrada, nenhuma VPN. Rotas alternativas (LAN, Tailscale, SSH) continuam possíveis (doc 09) |
| **Pareamento** | O host recebe uma identidade própria (par de chaves gerado nele) por um **código de pareamento** de uso único e curto, aprovado por quem tem `hosts.admin`. Revogar o host corta o túnel na hora |
| **Cifra de ponta a ponta** | O conteúdo das sessões vai cifrado entre cliente e host; o relay só encaminha. Logs do relay guardam metadados (quem, quando, quanto), nunca conteúdo |
| **Sessões com escopo** | O host emite sessões curtas presas ao dispositivo (DPoP), com escopos (`read`, `conversation:operate`, `host:admin`) que nunca passam do que `authz.can()` dá à pessoa |
| **Política da organização** | Liga e desliga acesso remoto por host, limita clientes (ex.: celular só leitura), horários, países e exige 2FA ou passkey para `hosts.admin` |
| **Auditoria** | Toda sessão remota registra pessoa, dispositivo, host, agente, rota e escopo (seção 4) |

Referências de padrão (sala limpa, doc 05): túneis só de saída como os gateways on-prem e o Cloudflare Tunnel; relay que não carrega
dados como o do doc 09. Implementação própria ou de licença permissiva, atrás de adaptador.

## 3 · VPS plug and play e vários modelos no mesmo host

Três jeitos de ter um host, do mais simples ao mais automático, todos terminando no mesmo pareamento:

| Jeito | Como funciona | Para quem |
|---|---|---|
| **Instalar com um comando** | Na tela "Hosts", "Adicionar host" mostra um comando com código de pareamento de uso único (`curl … \| sh` para Linux e macOS, instalador para Windows, imagem Docker). Rodou, apareceu na lista | Computador do escritório, servidor próprio, VPS que já existe |
| **Criar a VPS pelo WWA+** | A pessoa conecta a conta do provedor (Hetzner, DigitalOcean, AWS, Vultr…) com um **token dela** guardado no cofre; escolhe região e tamanho; o WWA+ cria a máquina com o host já instalado e pareado (cloud-init) | Quem não quer mexer em servidor; o custo da VPS é do cliente, na conta dele |
| **WWA+ Cloud** | Ambiente gerenciado e isolado da WWA (doc 12), que hiberna quando ocioso | Quem não quer máquina nenhuma; cobrado em créditos |

**Vários harnesses e vários modelos no mesmo host** (doc 12): o host roda o WWA+ Harness e os de terceiros (Claude Code, Codex, Gemini CLI
e outros agentes ACP), cada agente com o seu harness, o seu time de modelos (doc 22) e a sua credencial do cofre local. Num mesmo
servidor convivem, por exemplo, um agente de cobrança em Claude, um de análise em GPT e um local em Llama via Ollama.

Operação do host pelo WWA+: saúde (CPU, memória, disco, GPU), atualização automática do software do host com canal estável e janela de
manutenção, limites de recursos por agente, fila e prioridade quando muitos usam ao mesmo tempo, e aviso quando o host cai.

## 4 · Auditoria e Uso (módulo enterprise)

Um lugar único, para quem tem `audit.read` na organização, que junta o que hoje está espalhado:

| Visão | O que mostra |
|---|---|
| **Atividade** | Quem fez o quê, quando, de onde: logins, mudanças de acesso, de plano, de times e departamentos, ações de agentes com efeito (com recibo, doc 28), sessões remotas em hosts |
| **Uso por pessoa** | Sessões, mensagens, agentes usados, tempo ativo, hosts acessados |
| **Consumo** | Tokens e custo estimado por provedor, modelo, agente, pessoa, time, departamento e host (spec 142, E2-008); créditos de plataforma pelo ledger (spec 005) |
| **Hosts** | Quem acessou cada host, por quanto tempo, carga, agentes rodando, quedas |
| **Alertas** | Consumo fora do padrão, acesso de país novo, muitas negações de permissão, host fora do ar |
| **Exportar** | CSV, API e envio para SIEM (Splunk, Datadog, Elastic) por webhook assinado; retenção configurável por plano |

Regras: auditoria é **só de inserção** (como o ledger); quem lê é decidido por `authz.can(audit.read)` e pela régua de visibilidade; o
conteúdo das conversas não entra na auditoria, só os metadados e os recibos; exportações também ficam registradas.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 157 | **Hosts da organização compartilhados** (host com dono pessoa ou organização, pareamento por código, acesso por pessoa, time e departamento com usar/operar/administrar, cofre local de credenciais, túnel só de saída com relay que não lê conteúdo, sessões com escopo, política de acesso remoto, auditoria de sessões) | MVP (E3, depois do harness básico) |
| 158 | **VPS plug and play** (instalar com um comando, criar a VPS pelo provedor do cliente com cloud-init, saúde e atualização do host, limites por agente, vários harnesses e modelos no mesmo host) | MVP (E3) · v0.2 (mais provedores de VPS) |
| 159 | **Auditoria e Uso** (atividade, uso por pessoa, consumo por modelo, agente, time e host, alertas, exportação e SIEM, retenção por plano) | MVP (E6) |

As três dependem do WWA+ Harness básico (E3-001): não há agente para compartilhar antes de haver agente rodando. A permissão e o modelo
de dados do host podem nascer antes, junto do que já existe de funções, times e departamentos.

## Riscos e cuidados

- **Segurança do host é do cliente**: o WWA+ isola os agentes no host (usuário de sistema por sessão, doc 12) e limita rede e recursos,
  mas a máquina é dele; a tela deixa isso claro ao parear.
- **Termos dos provedores**: logins de assinatura compartilhados entre várias pessoas podem violar os termos de alguns provedores; a matriz
  de termos (doc 12) decide o que um host da organização pode usar (ex.: chave de API da empresa sim, assinatura pessoal não).
- **Relay como ponto de falha**: rotas alternativas (LAN, Tailscale) e várias regiões de relay; o host continua rodando agentes e rotinas
  mesmo sem relay.

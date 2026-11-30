# 11 · Instalação plug and play e fricção mínima

> **Regra:** toda pessoa chega ao primeiro valor **sem chave de API, sem configurar nada técnico e sem chamar a TI**, exceto quando a
> segurança da própria empresa exige. Fricção é tratada como bug: tem orçamento, é medida e bloqueia release.

## Princípios

| Princípio | Na prática |
|---|---|
| **Conta de modelo em 1 passo** | O custo de modelo é do cliente (ADR 074): o onboarding pede **uma** conexão de modelo pelo caminho mais curto (login OAuth quando o provedor oferece, inclusive gateways como OpenRouter; senão, colar uma chave com validação imediata); no desktop, modelos locais (Ollama/LM Studio) funcionam sem conta. Tudo o mais funciona com o padrão |
| **Detectar em vez de perguntar** | SO e arquitetura; agentes já instalados (lendo o PATH do shell de login, Homebrew, nvm, pnpm…); Ollama/LM Studio locais; proxy e certificados corporativos (repositório de certificados do SO); idioma, fuso e moeda pelo locale; dados da empresa pelo site e CNPJ; ERP pela impressão digital do banco |
| **Perguntar só o necessário, na hora certa** | Divulgação progressiva: nenhuma pergunta antes do primeiro valor que possa esperar |
| **Uma identidade, em todo lugar** | Login uma vez (passkey, link mágico, Google/Microsoft, SSO); entrada automática na organização pelo domínio do e-mail ou convite; pareamento de dispositivos por QR |
| **Valor antes de integração** | Dá para testar com **dados de exemplo** e canal simulado antes de conectar qualquer coisa |
| **Padrões seguros, consentimento uma vez** | Permissões explicadas uma vez com padrão seguro ("Perguntar antes"); nada de pedir confirmação técnica a cada passo |
| **Instalação que se conserta** | `wwa doctor` diagnostica e corrige; atualização silenciosa com rollback; downloads verificados e binários assinados/notarizados |
| **Erro com saída** | Toda mensagem de erro, no idioma do usuário (pt-BR, en ou es), diz o que aconteceu e oferece o botão ou comando que resolve |

## Os fluxos e o orçamento de fricção de cada um

### 1. Empresa cliente na web (sem instalar nada)

```
Criar conta (Google/Microsoft/link mágico) ──► Site + CNPJ ──► Perfil da empresa gerado (revisar)
   ──► "O que você quer resolver?" (Pack) ──► Testar no simulador com dados de exemplo
   ──► Conectar WhatsApp (Embedded Signup) ──► Publicar
```
- Campos obrigatórios: **e-mail, site ou CNPJ, escolha do Pack**. O resto vem preenchido.
- **Orçamento: primeiro agente publicado em ≤ 15 min (mediana), ≤ 7 campos digitados, 0 chaves de API.**

### 2. Colaborador no desktop

```
Baixar (link detecta o SO; ou brew / winget; ou MDM da empresa) ──► Abrir ──► Entrar (passkey/SSO/link)
   ──► Entra na organização automaticamente ──► Agente padrão já pronto (Hermes → WWA+ Harness, via gateway)
   ──► Sugestão de primeira tarefa ──► (opcional) "Usar meu Claude Code / Codex": detectados automaticamente;
       se não instalados, botão "Instalar" baixa o CLI oficial com verificação de integridade
```
- Agentes ACP instalados são encontrados sozinhos; os que faltam são baixados no primeiro uso.
- **Orçamento: do download à primeira resposta do agente em ≤ 3 min, 0 chaves de API, ≤ 2 cliques depois do login.**

### 3. Celular

```
Instalar da loja ──► Escanear o QR no desktop/web (ou entrar com a conta) ──► Ambientes aparecem ──► Ativar notificações
```
- **Orçamento: pareado e recebendo push em ≤ 60 s.**

### 4. Servidor sem tela (host headless)

```bash
curl -fsSL https://get.wwa.plus | sh
```
```bash
wwa login
```
- `wwa login` mostra um código e um link: aprova-se em qualquer dispositivo já logado. O host aparece na frota da organização.
- Alternativas: uma linha de `docker run`, Helm chart, instalador Windows.
- **Orçamento: 1 comando + 1 aprovação, ≤ 5 min.**

### 5. Conectar dados da empresa (WWA Connector)

```
Web: "Conectar meu ERP" ──► escolhe o ERP (logos) ──► nuvem: OAuth/chave em 1 clique
                                                 └─► on-premise: "Usar este computador" (o desktop vira Connector)
                                                     ou "Enviar para minha TI" (link com 1 comando e token de uso único)
   ──► auto-descoberta ──► "Encontramos 12.430 clientes… confirma?" ──► pronto
```
- O script SQL do usuário somente leitura é gerado pelo wizard; nenhuma porta aberta.
- **Orçamento: ≤ 10 min de TI quando necessária; contexto útil em ≤ 30 min.**

### 6. Implantação corporativa (TI, zero toque para o colaborador)

- Pacote para **MDM/GPO** (Jamf, Intune, Kandji…) com instalação silenciosa e **política gerenciada** (JSON assinado: organização, SSO,
  modo máximo de permissão, provedores permitidos, acesso remoto), modelo inspirado no t3code.
- **SSO + SCIM** criam usuários, funções, times e departamentos automaticamente.
- O colaborador abre o app e já está dentro da organização, com os agentes do seu time.
- **Orçamento: 0 passos para o colaborador além de abrir o app.**

### 7. Self-host (enterprise)

```bash
curl -fsSL https://get.wwa.plus/self-host | sh
```
- Baixa os arquivos de Compose, **gera segredos aleatórios**, sobe tudo e abre o assistente de primeiro acesso (padrão Rakazo);
  `wwa doctor` valida; caminho air-gapped com pacote offline.
- **Orçamento: rodando em ≤ 15 min.**

### 8. Desenvolvedor / implantador WWA

```bash
npx wwa@latest init
```
- `wwa dev` roda o agente localmente com o mesmo harness; `wwa deploy` publica; `wwa connect` conecta dados.
- **Orçamento: agente de exemplo rodando em ≤ 5 min.**

### 9. Criar um agente ou um workflow
- Por uma frase, com cartão de prévia, até 3 perguntas com sugestão, teste e publicação (doc [36](36-criacao-fluida.md)).
- **Orçamento: agente testado em ≤ 3 min, ≤ 5 cliques, ≤ 3 perguntas; workflow simulado em ≤ 5 min.**

## Redutores de fricção no uso diário

| Fricção | Como eliminamos |
|---|---|
| "Não sei o que pedir" | Tarefas sugeridas pelo Pack, pela função da pessoa e pelo contexto da empresa |
| Criar agente é difícil | Criação **por prompt** ("quero um agente que cobre boletos vencidos"), com revisão antes de salvar |
| Aprovar dá trabalho | Caixa única no celular, aprovar em 1 toque, biometria só no que é sensível; autonomia conquistada reduz aprovações com o tempo |
| Configurações demais | Telas mínimas; avançado só quando relevante; padrões vindos do Pack e da política |
| Migrar de outra ferramenta | Importadores: OpenClaw, Hermes, CSV de contatos/produtos, fluxos de chatbot existentes |
| Atualizações quebram | Atualização em segundo plano, aplicada quando ocioso, com rollback automático |
| Antivírus e SmartScreen | Binários assinados e notarizados, atestação de build, página com verificação passo a passo |
| Rede corporativa | Proxy e certificados do SO detectados; Connector só com conexão de saída |

## Como garantimos (e não só prometemos)

1. **Constitution, artigo I ampliado**: toda feature declara seu **orçamento de fricção** (passos, campos, decisões, tempo, ações fora do
   produto) e tem um caminho zero-configuração.
2. **Seção "Fricção" obrigatória em toda spec** e checklist de fricção antes do `/speckit-plan` (ver modelo abaixo).
3. **Testes de caminho de ouro em máquinas limpas** no CI (noturno e em toda release):
   - desktop em VMs limpas de macOS, Windows e Linux: instalar → entrar → agente responde;
   - host headless em container limpo: comando de instalação → `wwa login` → aparece na frota;
   - mobile em simulador: parear por QR → receber push;
   - wizard web ponta a ponta com WhatsApp simulado;
   - Connector em VM com banco de exemplo: instalar → descobrir → confirmar;
   - self-host em VM limpa.
   **Release bloqueada se algum caminho de ouro falhar ou estourar o orçamento de tempo.**
4. **Telemetria de instalação e onboarding** (respeitando privacidade): funil por etapa, falhas por SO e código de erro, tempo até o primeiro
   valor; painel no backoffice e alerta quando a desistência sobe.
5. **Teste de usabilidade com clientes reais** (PMEs) a cada release relevante, cronometrando os fluxos 1, 2 e 5.

## Metas

| Métrica | Meta |
|---|---|
| Instalação com sucesso na 1ª tentativa (todas as superfícies) | ≥ 98% |
| Tempo até o primeiro valor: web / desktop / celular | ≤ 15 min / ≤ 3 min / ≤ 60 s |
| Onboarding concluído (quem começa e termina) | ≥ 80% |
| Ativação em 7 dias (agente em uso real) | ≥ 60% |
| Chamados de suporte de instalação por 100 instalações | ≤ 2 |
| Chaves de API exigidas para começar | 0 |

## Modelo de checklist de fricção (para cada spec)

```markdown
## Fricção
- Persona e fluxo: …
- Passos até o primeiro valor: N (orçamento: …)
- Campos digitados: N · Decisões pedidas: N
- Ações fora do produto (TI, outro site, chave de API): …  → como eliminar ou adiar
- Padrão zero-configuração: …
- O que é detectado automaticamente: …
- Mensagens de erro com solução: …
- Caminho de ouro testado em máquina limpa: sim/não (qual)
```

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Fluxos 1, 2, 3, 4 e 8; detecção de agentes e modelos locais; `wwa doctor`; downloads verificados e assinados; atualização silenciosa; caminhos de ouro no CI; funil de onboarding |
| **v0.2** | Fluxo 5 (Connector); importadores; telemetria completa no backoffice; teste de usabilidade recorrente |
| **v1** | Fluxos 6 e 7 (MDM/política gerenciada, SCIM, self-host e air-gapped) |

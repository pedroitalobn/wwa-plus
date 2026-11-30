# Research: Fundação do monorepo (spec 001)

Decisões técnicas da spec 001. As escolhas de fundo já estão nas ADRs aprovadas (001, 002, 004, 011, 017, 027 e doc 04); aqui ficam os
detalhes que a spec deixou para o plano. Versões conferidas no registro npm em 30/11/2026.

## R1 · Runtime e execução de TypeScript

- **Decisão**: Node.js ≥ 22.18 executando TypeScript diretamente (remoção de tipos nativa) no backend, na CLI e nas ferramentas; pacotes do
  workspace exportam o código-fonte `.ts` e os imports internos usam a extensão `.ts`.
- **Por quê**: sem passo de build no desenvolvimento, recarga com `node --watch`, menos ferramentas (art. XIV).
- **Alternativas**: `tsx` ou `ts-node` (dependência a mais, sem ganho); Bun (não decidido nas ADRs; fica como possibilidade para o binário
  único da CLI na spec 049).
- **Restrição que isso impõe**: só sintaxe "apagável" de TypeScript (sem `enum`, sem propriedades de parâmetro, sem `namespace`), checada pelo
  `erasableSyntaxOnly` no `tsconfig.base.json`.

## R2 · Contratos: oRPC + Zod

- **Decisão**: `@orpc/contract` 1.17 com Zod 4.6 em `packages/contracts`; a API implementa com `@orpc/server` e os clientes usam
  `@orpc/client` tipado pelo contrato (`ContractRouterClient`).
- **Por quê**: ADR 020 (Hono + oRPC + Zod); o contrato é a fonte única e o TypeScript aponta todo consumidor incompatível (FR-007); a validação
  de entrada e saída acontece no servidor antes do handler (FR-005), com erros padronizados do oRPC.
- **Alternativas**: tRPC (sem contrato separado da implementação), OpenAPI escrito à mão (duplicação).
- **Armadilha**: o pacote de contratos não pode depender de plataforma: só `zod` e `@orpc/contract` (regra de fronteira R6).

## R3 · API: Hono + oRPC + Effect

- **Decisão**: Hono 4.13 sobre `@hono/node-server` 2.1, com o `RPCHandler` do oRPC montado em `/rpc`; a lógica fica em `packages/core` como
  programas Effect 4.1 (`Effect.gen`, `Effect.tryPromise`, `Effect.timeout`, `Effect.all`), e a API só traduz para o handler.
- **Por quê**: ADRs 020 e 027. Effect dá timeouts, erros tipados e composição das checagens de saúde sem `try/catch` espalhado.
- **Uso mínimo de Effect nesta spec**: só a API estável de `Effect` (sem camadas avançadas), para reduzir o risco da troca de versão maior.
- **Alternativas**: Fastify (Hono roda igual em Node, Bun e edge), Express (sem tipos).

## R4 · Portas e adaptadores para banco e mensageria

- **Decisão**: `packages/core` define as portas `DatabaseHealth` e `MessagingHealth`; as implementações ficam em
  `packages/adapters/src/providers/database/postgres/` (driver `pg` 8.23) e `packages/adapters/src/providers/messaging/nats/` (`nats` 2.29).
- **Por quê**: constitution art. IV e ADR 011; nenhum nome de fornecedor fora de `providers/`; trocar de banco ou mensageria não toca no core.
- **Testes**: adaptadores com testes de conformidade offline (servidor falso ou indisponível) e o core com portas falsas.

## R5 · Web e design system

- **Decisão**: React 19.3 + Vite 8.4 + TanStack Router 1.170 (rotas em código, sem plugin de geração) + TanStack Query 5.108 com o cliente
  oRPC; estilos com Tailwind 4.3 sobre os tokens do design system WWA (modos Roxo e Papel, doc 30) em `packages/ui`.
- **Por quê**: ADR 004 e doc 30; rotas em código evitam um passo de geração nesta fundação.
- **Alternativas**: plugin de rotas por arquivo (fica para quando houver muitas telas).

## R6 · Regras de fronteira

- **Decisão**: verificador próprio em `tools/harness` (`check-boundaries`), que lê os imports estáticos e dinâmicos de cada arquivo e aplica
  as regras FR-008 a FR-010, cada uma com mensagem de correção (FR-011, FR-031), coberto por testes com exemplos que violam e que passam.
- **Por quê**: dependency-cruiser depende da API JavaScript do compilador TypeScript, que muda na linha 7 do TypeScript (compilador nativo);
  um verificador de ~200 linhas com testes é mais simples e previsível (art. XIV).
- **Regras**: fornecedor só em `packages/adapters/src/providers/<família>/<id>/` e provedor não importa outro provedor; a interface (web e
  renderer do desktop) não importa o host do desktop nem `electron`; `packages/contracts` só importa `zod` e `@orpc/*`; pacotes não importam apps.
- **Lista de fornecedores**: mantida no próprio verificador (drivers de banco, mensageria, SDKs de modelo, pagamento, e-mail, armazenamento);
  pacote novo de fornecedor entra na lista no mesmo PR que o introduz.

## R7 · Internacionalização

- **Decisão**: pacote `packages/i18n` próprio e sem dependências: catálogos tipados `pt-BR` (referência), `en` e `es`, interpolação `{nome}`,
  plural e formatação de datas, números e moedas pelas APIs `Intl` do runtime; gancho React `useT` em `packages/ui`.
- **Por quê**: art. X; o tipo do catálogo pt-BR obriga as outras línguas a terem as mesmas chaves (erro de tipo), e o verificador
  `check-i18n` aponta chaves faltantes e textos visíveis fora do catálogo (FR-024).
- **Alternativas**: i18next/react-i18next (mais completo, mas nada aqui precisa disso ainda) e FormatJS (ICU completo; reavaliar quando os
  textos de produto pedirem ICU).
- **Pacote extra**: `packages/i18n` não está na lista da FR-001; justificativa em "Complexity Tracking" do plano.

## R8 · Desktop

- **Decisão**: Electron 45 com electron-vite 6 para empacotar `main` (host), `preload` (ponte) e carregar a mesma SPA do web (em
  desenvolvimento, o servidor do Vite; no build, o `dist` do web). A ponte expõe só a interface `DesktopBridge` definida em
  `packages/contracts`, via `contextBridge`, com `contextIsolation` ligado e `nodeIntegration` desligado.
- **Por quê**: ADR 004; FR-022 (interface, ponte e host separados).
- **Ambiente sem interface gráfica**: o comando de desenvolvimento detecta e pula o desktop com aviso (caso de borda da spec).
- **Risco**: o download do binário do Electron pode ser bloqueado em ambientes restritos; nesse caso o pacote compila e testa a ponte, e o
  app só abre onde há tela.

## R9 · CLI

- **Decisão**: `apps/cli` em TypeScript executado pelo Node, argumentos com `node:util` `parseArgs` (sem dependência), saída legível
  traduzida e `--json` para scripts; comando `wwa status`.
- **Binário único**: fica para a spec 049 (distribuição), com Node SEA ou outra opção avaliada lá; a spec 001 só exige a CLI mostrando o
  status (FR-021).

## R10 · Ambiente de desenvolvimento

- **Decisão**: `compose.yaml` com Postgres 16 e NATS 2 (JetStream) em portas que não colidem com instalações locais (5433 e 4223); script
  `tools/dev` que verifica pré-requisitos (Docker rodando, portas livres), gera `.env` na primeira execução, sobe os serviços e roda
  `turbo run dev`; `pnpm dev:stop` e `pnpm dev:reset`. Mensagens no idioma do sistema (FR-018), pelo `packages/i18n`.
- **Sem Docker**: `pnpm dev --sem-servicos` sobe API e web e o status mostra banco e mensageria como indisponíveis (útil em ambientes sem
  containers, como esta sessão de nuvem).

## R11 · Qualidade e CI

- **Decisão**: `pnpm validate` roda Biome, `turbo run typecheck test` e os verificadores do harness (features, links, fronteiras, i18n,
  dependências, tamanho dos arquivos de contexto); o mesmo comando roda no GitHub Actions em Linux, macOS e Windows, com `turbo --affected`
  nos PRs; varredura de segredos com Gitleaks e `pnpm audit --audit-level high`.
- **Versões fixadas**: o lockfile congelado fixa tudo; o verificador `check-deps` recusa especificadores `*`, `latest` e URLs soltas.
- **Ponta a ponta**: Playwright 1.65 abre o web com a API de verdade e confere o status nos três idiomas.

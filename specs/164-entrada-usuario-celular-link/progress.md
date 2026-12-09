# Progresso · Spec 164 (entrada por usuário, celular e link, E1-008 e E1-009)

## 2026-12-03 · Sessão de código 14

**Feito**
- T001–T003: migração `0030_sign_in_options.sql`: nome de usuário, celular e confirmação na pessoa; o nome é sugerido no banco
  (`wwa_suggest_username`, gatilho antes da inserção) a partir do nome sem acento, senão da parte do e-mail, com sufixo curto se já
  existe; contas antigas ganham o seu. A API de negócio (`wwa_app`) não lê mais o celular. Porta `PhoneCodeSender` e
  `AuthProviders.phone` no core.
- T004–T006: plugin `username` do Better Auth; um campo só na tela de entrar ("E-mail ou nome de usuário"); trocar o nome em Segurança;
  `username.changed` na auditoria.
- T007–T008: plugin `magic-link` sem cadastro, 10 minutos; aceita o nome de usuário; quem tem 2FA recebe um e-mail explicando que
  precisa entrar com senha e código, sem link (o plugin não passa pelo 2FA).
- T009–T010: esqueci a senha com link de 1 hora, `/reset-password`, troca encerra todas as sessões; `password.reset` na auditoria.
- T011–T013: plugin `phone-number` (formato internacional, 6 dígitos, 5 minutos, 3 tentativas); o código só vai para celular confirmado
  ou para quem está logado cadastrando o seu; com 2FA, a mensagem explica e a verificação responde `TWO_FACTOR_USE_PASSWORD`. Em
  desenvolvimento o código cai na caixa de saída; em produção a opção some até haver canal (docs/99 #23).
- T014: `WWA_SUPER_ADMIN_USERNAME` (validado; recusa nome de outra pessoa) no compose de produção, no exemplo de env e no guia do Dokploy.
- T015–T016: limites por minuto (3 pedidos de link, troca e código; tentativas de entrada pelo nome e pelo código); testes.

**Verificado (como uma pessoa verificaria)**
- Banco (`apps/api/src/sign-in-options.db.test.ts`, 5 testes): nome gerado sem acento e único; entrar pelo nome; resposta igual para
  senha errada e nome inexistente; link e troca de senha pelo nome; e-mail, nome ou celular sem conta não recebe nada nem cria conta;
  troca de senha derruba a sessão antiga; 2FA barra link e celular; `wwa_app` sem leitura do celular. Super admin pelo env (adapters).
- Navegador (`apps/web/e2e/sign-in-options.e2e.ts`): trocar o nome e entrar com ele; entrar pelo link; trocar a senha pelo link (senhas
  diferentes avisam) e entrar com a nova; cadastrar o celular com código e entrar só com celular e código. e2e completo: 44 passaram, 2
  pulados (raspagem, sem worker).
- `pnpm validate` verde.

**Pendente**
- E1-009 fica `false`: falta o canal de produção do código (WhatsApp pela Uniq ou SMS), decisão do dono em docs/99 #23.

## 2026-12-03 · Correção depois do CI

- O e2e repetido achou "Muitas tentativas" no código do celular: com mais de um endereço em `x-forwarded-for` (o Vite e, em produção,
  o Caddy acrescentam o proxy anterior) e sem proxies confiáveis, o Better Auth não escolhia IP e todos os clientes dividiam o mesmo
  limite. Em produção isso valia para o site inteiro (3 links por minuto para todos). Agora `trustedProxies` = redes privadas e
  loopback; teste de banco com dois clientes atrás dos mesmos proxies e um IP forjado à esquerda; e2e de entrada e ao vivo repetidos 3
  vezes passaram.

## 2026-12-09 · Canal do celular: WhatsApp pela Uniq

**Feito**
- Decisão do dono do produto: WhatsApp pela Uniq (`docs/99` #23). T017–T018: adaptador `phone/uniq-whatsapp` pela API pública da Uniq
  (o formato veio da referência da API dela; nada de código copiado), escolha do idioma aprovado pela língua da pessoa, ligação por
  `WWA_UNIQ_*` e documentação do deploy.
- O modelo de Autenticação da Meta só leva o código: o aviso a quem tem 2FA não sai pelo WhatsApp; a verificação segue respondendo
  `TWO_FACTOR_USE_PASSWORD`, e a tela mostra o motivo.

**Verificado**
- 8 testes do adaptador contra um servidor local no formato da API da Uniq (corpo e cabeçalhos, mensagem sem código, nova tentativa,
  recusa com o código da Uniq e sem o código de entrada no erro, chave errada, configuração vazia, idiomas).

**Pendente**
- T019: envio real. Precisa da chave da Uniq, do canal oficial e do modelo aprovado nos segredos; até lá E1-009 fica `false`.

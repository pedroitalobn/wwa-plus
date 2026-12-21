# Deploy no Dokploy (compose)

Produção do WWA+ com `compose.prod.yaml`: Postgres 16, NATS 2, migrações, API, trabalhador e a SPA servida pelo Caddy, que repassa `/rpc`,
`/api` e `/v1` para a API pela rede interna, e o backoffice em `/admin/` no mesmo domínio do app. Dois domínios: o do app (`app.wwa.plus`, serviço `web`) e o da API (`api.wwa.plus`, serviço
`api`), este para API pública, CLI, SDK, MCP e webhooks; o front não depende dele. Raspador, backoffice e desktop ficam fora desta primeira
versão. O deploy é feito por uma pessoa (o `AGENTS.md` não deixa uma sessão de agente fazer deploy).

## 1. Gerar os segredos

Em qualquer máquina com Docker (o servidor do Dokploy serve):

```bash
docker run --rm node:22-alpine node -e 'const c=require("node:crypto"),h=n=>c.randomBytes(n).toString("hex"),k=c.generateKeyPairSync("ed25519").privateKey.export({format:"jwk"});console.log(["POSTGRES_PASSWORD="+h(24),"WWA_APP_DB_PASSWORD="+h(24),"WWA_AUTH_DB_PASSWORD="+h(24),"WWA_AUTH_SECRET="+h(32),"WWA_SECRETS_KEY="+c.randomBytes(32).toString("base64"),"WWA_RECEIPTS_SEED="+Buffer.from(k.d,"base64url").toString("base64"),"WWA_RECEIPTS_PUBLIC_KEY="+k.x].join("\n"))'
```

Ou, numa cópia do repositório com Node 22: `node apps/api/src/secrets.ts` (o mesmo gerador). Cole a saída só no Dokploy.

## 2. Criar o serviço

No Dokploy: **Project → Create Service → Compose**.

| Campo | Valor |
|---|---|
| Provider | GitHub, repositório `pedroitalobn/wwa-plus` |
| Branch | `main` (ou a branch que for para produção) |
| Compose Path | `./compose.prod.yaml` |
| Compose Type | Docker Compose |

## 3. Variáveis

Aba **Environment**: copie [`.env.production.example`](../.env.production.example), cole os segredos do passo 1 e preencha:

- `WWA_APP_DOMAIN` e `WWA_API_DOMAIN`: os domínios do app e da API, sem `https://` (`app.wwa.plus` e `api.wwa.plus`), iguais aos do
  passo 4. O endereço público do app fica `https://<WWA_APP_DOMAIN>`.
- `WWA_MAILEROO_API_KEY` e `WWA_EMAIL_FROM`: a chave de envio da Maileroo (do domínio `wwa.plus` verificado) e o remetente desse
  domínio. Sem e-mail a API não sobe em produção: o cadastro exige confirmar o e-mail. Alternativa: `WWA_SMTP_URL` com qualquer SMTP.
- `WWA_SUPER_ADMIN_EMAIL`, `WWA_SUPER_ADMIN_NAME` e `WWA_SUPER_ADMIN_PASSWORD`: o super admin da plataforma. O `migrate` cria ou atualiza
  essa pessoa a cada deploy, com o e-mail confirmado e o papel `super_admin`; trocar a senha aqui troca no próximo deploy. Opcional:
  `WWA_SUPER_ADMIN_USERNAME` para entrar também pelo nome de usuário (3 a 30 caracteres: letras minúsculas, números, `_` e ponto).
- `WWA_UNIQ_API_KEY`, `WWA_UNIQ_WHATSAPP_CHANNEL_ID` e `WWA_UNIQ_OTP_TEMPLATE` (opcionais): entrar com celular e código pelo WhatsApp
  oficial de um canal da Uniq. O modelo é da categoria Autenticação, aprovado pela Meta no canal, com botão "copiar código";
  `WWA_UNIQ_OTP_LANGUAGES` lista os idiomas aprovados (padrão `pt_BR`) e `WWA_UNIQ_WORKSPACE_ID` só é preciso quando a chave alcança mais
  de um workspace. Sem a chave, a opção de celular não aparece na tela de entrar.
- Modelos de IA: cada workspace conecta as próprias chaves na tela **Modelos**, e elas ficam cifradas com a `WWA_SECRETS_KEY` (a mesma na
  API e no trabalhador). Sem chave, os agentes respondem em demonstração. Para oferecer as chaves da instalação a todos os workspaces, com o
  gasto nas suas contas, use `WWA_SHARED_MODEL_KEYS=true` e preencha as que quiser: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  `GEMINI_API_KEY`, `XAI_API_KEY`, `MISTRAL_API_KEY`, `DEEPSEEK_API_KEY`, `MOONSHOT_API_KEY`, `ZAI_API_KEY`, `DASHSCOPE_API_KEY` e
  `MINIMAX_API_KEY`. Só `OPENAI_API_KEY` preenchida, sem ligar o compartilhamento, não é usada.

## 4. Domínios

Aba **Domains → Add Domain**, duas vezes, com HTTPS (Let's Encrypt):

| Host | Serviço | Porta |
|---|---|---|
| `app.wwa.plus` | `web` | 80 |
| `api.wwa.plus` | `api` | 4310 |

No DNS de `wwa.plus`, registros A de `app` e `api` para o IP do servidor. Banco, NATS e trabalhador não têm porta publicada.

Os limites de tentativas (entrada, link no e-mail, troca de senha, código) são por IP de cliente. O Traefik escreve o IP em
`x-forwarded-for` e o Caddy do `web` acrescenta o do Traefik; a API pula os proxies de redes privadas e loopback e fica com o do cliente.
Com uma borda de IP público na frente (ex.: Cloudflare), aponte `WWA_CLIENT_IP_HEADER` para o cabeçalho dela (`cf-connecting-ip`), senão
todos dividem o mesmo limite.

## 5. Deploy e conferência

**Deploy**. A ordem é automática: banco e NATS saudáveis → `migrate` (migrações e logins do banco sem acesso que ignore o RLS; termina)
→ `api` e `worker` → `web` quando a API responde.

- `https://app.wwa.plus/health` e `https://api.wwa.plus/health` devolvem `{"ok":true}`.
- Os logs do `migrate` terminam com "Login do serviço de auth wwa_auth_api pronto".
- Cadastre-se em `/sign-in`, confirme pelo e-mail e crie a organização em "Nova organização" (site e CNPJ).
- Em produção não há semente, identidades de desenvolvimento nem caixa de saída na tela: a primeira pessoa cria a própria organização.
- Backoffice: entre em `/sign-in` com o super admin e abra `https://app.wwa.plus/admin/`. Os logs do `migrate` dizem "Super admin da
  plataforma criado" (ou "pronto").

Cada novo deploy reaplica só as migrações novas. Backup: o volume `postgres` (use o backup do Dokploy ou `pg_dump` agendado).

## O que fica para depois

- Raspador (`apps/scraper`, Python) e cobrança pela Stripe (`WWA_PAYMENTS=stripe`). Outros membros do staff (suporte e financeiro) ainda
  entram por SQL; só o super admin vem do ambiente.
- Login com Google e Microsoft (docs/99 #11): preencha as variáveis e cadastre os retornos `https://app.wwa.plus/api/auth/callback/google` e
  `.../microsoft`.
- Rede de saída: o onboarding consulta `brasilapi.com.br` e o site da empresa; o envio de e-mail usa `smtp.maileroo.com` (ou o host do SMTP).

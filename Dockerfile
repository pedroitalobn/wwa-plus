# syntax=docker/dockerfile:1
# Imagens de produção do WWA+ (docs/99 #17): `server` roda a API, o trabalhador e as migrações (o Node 22 executa os .ts direto) e `web`
# serve a SPA (e o backoffice em /admin/) com o Caddy, que repassa /rpc, /admin/rpc, /api e /v1 para a API pela rede interna.
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true ELECTRON_SKIP_BINARY_DOWNLOAD=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile \
  --filter "@wwa/app-api..." --filter "@wwa/app-worker..." --filter "@wwa/app-web..." --filter "@wwa/app-admin..."

FROM deps AS web-build
RUN pnpm --filter @wwa/app-web build \
  && pnpm --filter @wwa/app-admin exec vite build --base /admin/

FROM deps AS server
ENV NODE_ENV=production WWA_ENV=production
USER node
EXPOSE 4310
CMD ["node", "apps/api/src/main.ts"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv
COPY --from=web-build /app/apps/admin/dist /srv/admin
EXPOSE 80

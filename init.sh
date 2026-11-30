#!/usr/bin/env bash
# Início determinístico de uma sessão: instala exatamente o lockfile e roda todas as verificações.
set -euo pipefail
cd "$(dirname "$0")"

node -e 'const [maj,min]=process.versions.node.split(".").map(Number); if (maj<22||(maj===22&&min<18)) { console.error("Node >= 22.18 é necessário (roda TypeScript direto)."); process.exit(1) }'
command -v pnpm >/dev/null 2>&1 || corepack enable

pnpm install --frozen-lockfile
pnpm validate

echo "Ambiente pronto. Próximo passo: ler progress.md e features.json e pegar uma feature com \"passes\": false."

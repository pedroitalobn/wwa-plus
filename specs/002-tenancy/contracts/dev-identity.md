# Identidade de desenvolvimento

- Existe só quando `WWA_ENV` não é `production`. Em produção o servidor não registra `dev.identities` e ignora `x-wwa-dev-user`.
- A interface mostra o seletor "Entrar como" (lista de `dev.identities`) quando a API responde a `dev.identities`; a escolha fica no
  `localStorage` e vai no cabeçalho `x-wwa-dev-user`.
- A resolução passa pela porta `IdentityResolver` do core, a mesma que a spec 003 implementa com sessões.
- Semente de desenvolvimento (`packages/db/seed/dev.sql`):

| Pessoa | E-mail | Organizações |
|---|---|---|
| Ana Alfa | ana@alfa.example | Alfa Varejo, Alfa Logística (Enterprise "Grupo Alfa") |
| Bruno Beta | bruno@beta.example | Beta Serviços (Enterprise "Beta") |

Workspaces: Alfa Varejo → "Atendimento" e "E-commerce"; Alfa Logística → "Operações"; Beta Serviços → "Suporte". Cada workspace tem
anotações em `live` e em `test`.

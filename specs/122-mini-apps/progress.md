# Progresso · Spec 122 (mini apps, com a 123; E6-002)

## 2026-12-01 · Sessão de código 12

**Feito**
- T001–T005: migração `0028_mini_apps.sql`; núcleo `miniapps/` com as verificações antes de entregar e a checagem de dados sensíveis;
  ferramenta `app_write`; frase do simulado "Faça um mini app de X" (formulário com `banco` e `quem_ve`); memória, Postgres e API.
- T006–T007: runtime isolado (`MiniAppFrame`), tela "Mini apps dos *agentes*" com capacidades, o app rodando e as publicações; página do
  visitante sem a plataforma.

**Verificado (como uma pessoa verificaria)**
- Núcleo: manifesto a mais, a menos, desconhecido ou fora do runtime e rede direta falham; CPF válido, e-mail, telefone, cartão (bandeira
  e Luhn), segredo e valor interno achados e mascarados; número de pedido com 13 dígitos não vira cartão (achado no teste de banco e
  corrigido).
- Banco: o agente grava pela execução; aprovação; a ponte grava no banco do app; publicação pendente não abre; aprovada abre; o visitante
  grava marcado com a publicação; outro workspace não vê o app; revogar fecha.
- API: antes da aprovação a ponte dá FORBIDDEN; membro comum não aprova; capacidade fora do manifesto é FORBIDDEN; publicar com o e-mail
  de terceiro no registro gera o achado; aprovar sem confirmar é recusado; o visitante não lê registros; revogar fecha o link.
- Navegador (`apps/web/e2e/miniapps.e2e.ts`): o app não alcança `window.parent.document` nem a rede (`fetch` falha); antes de aprovar mostra
  "Aguardando a aprovação das capacidades."; aprovado, "Olá, Ana Alfa." e o pedido entra na lista; o pedido de publicação mostra a
  checagem com o e-mail mascarado e o botão de aprovar só libera com a confirmação; o visitante, noutro navegador, vê só o app, envia um
  pedido e não vê os registros; a empresa vê o pedido do visitante; revogar mostra "Este link não existe, venceu ou foi revogado.".
  Captura conferida.

- Suíte e2e completa num banco novo: 40 passaram, 2 pulados; `inbox.e2e.ts` falhou uma vez esperando "Cancelada" e passou nas duas
  repetições isoladas (sensível ao tempo do trabalhador com a suíte cheia; não toca em mini apps). Teste de inventário de RLS atualizado
  com as quatro tabelas novas.

**Limites desta fase**
- Capacidades além de `banco` e `quem_ve`; subdomínio por app e white-label; link mágico; envio pela Uniq; limite de pedidos por
  visitante nas rotas públicas; verificação de renderização e acessibilidade; promover a app da empresa (spec 124).

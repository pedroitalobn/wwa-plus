# 99 · Perguntas pendentes (para o final)

Lista única das decisões e informações que dependem do dono do produto. Atualizada a cada nova referência.

## Abertas

| # | Pergunta | Explicação | Origem |
|---|---|---|---|
| 4 | **Merchant of record** dos parceiros white-label | Quem aparece como **vendedor oficial** na fatura do cliente final e responde por impostos, estornos e chargebacks quando um parceiro revende o WWA+: (a) a **WWA** vende e repassa comissão ao parceiro, ou (b) o **parceiro** vende com a própria conta de pagamento e paga a WWA no atacado. Recomendação: (a) no início, por ser mais simples e seguro | ADR 024 |
| 8 | **Aprovar as ADRs 078 a 097** | 078: a API pública de tarefas segue o padrão aberto UHP (formato da Responses API), então sistemas que já falam esse formato ligam num agente WWA+ sem integração nova. 079: toda tarefa tem "concluído quando" e as ações são liberadas pelo **preço de desfazer**, nunca por nota de confiança do modelo; para mensagens a clientes, pagamentos e notas fiscais, a pessoa assina a regra da classe de ação, não cada ação. 080: agentes e skills escritos uma vez e exportados para qualquer harness. 081: selo **Verificado** da Galeria medido por juiz determinístico. 082: servidor MCP desde a etapa E2. 083: fábrica de conhecimento com Curador. 084: interface com o design system WWA, componentes do shadcn, 21st.dev e AI Elements redesenhados e agentes animados próprios. 085: artefatos e mini apps em três níveis, com runtime isolado e capacidades aprovadas. 086: Time ao vivo com Órbita, Escritório e Lista, só com eventos reais. 087: Gateway MCP único, Composio atrás de adaptador e MCP remoto com OAuth plug and play. 088: times de modelos prontos e revisão cruzada entre fornecedores com consenso. 089: agentes como membros do time, com função e responsável humano. 090: fila de atenção única e Ilha do desktop. 091: Galeria como vitrine única, com conexões, versões revisadas e páginas públicas. 092: criação fluida de agentes e workflows, sem terminal no caminho padrão. 093: Ajustes por hierarquia e as telas de gestão que faltavam. 094: sala limpa para funcionalidades de terceiros, com o REA só onde os termos permitem. 095: OpenMausBot (núcleo Apache) como segunda base candidata do desktop. 096: busca única, adicionar skill em segundos e o Batedor com curadoria humana. 097: lições do OpenBot mapeado (protocolo versionado, cadeia de quem pediu, conteúdo remoto bloqueado, SSO na v0.2). Recomendação: aprovar as vinte | HarnessRouter (doc 05) |

## Referências que não consegui ler

| # | Referência | O que fazer |
|---|---|---|
| 5 | Post do X: https://x.com/ethanlinai/status/2126982898209481103 | Colar o texto ou um print |
| 6 | memcontext.in (sem link; não encontrado nas buscas) | Enviar o link do site ou do repositório |
| 7 | "Inspector" do Zenox (sem link; o Zenox publica Explorer, Librarian, Oracle e UI Planner) | Dizer de onde veio ou mandar o link |

## Para fazer quando você der o comando

- Construção: começa pela etapa **E1** (spec 001 → `/speckit-plan` → `/speckit-tasks` → código), quando você encerrar as referências.
- Jurídico: rascunho em [juridico/01-termos-dos-provedores.md](juridico/01-termos-dos-provedores.md) (aprovado preparar; falta revisão de advogado).

## Resolvidas em 29/11/2026

Blog completo da HF sobre harness adapters (texto recebido; doc 18 atualizado) · 1. MVP núcleo primeiro (etapas E1–E6 no doc 03) · 2. Time: dono do produto + Claude, etapa a etapa, padrão enterprise (ADR 075) ·
3. Modelo por conta do cliente; planos Free + pagos em USD (ADR 074) · 4. ADRs propostas aprovadas em bloco · 5. t3code: só os pacotes ·
6. Construção começa ao comando, após as referências · 7. Documento jurídico: preparar (rascunho criado) · 9. Transversais: três novas
silhuetas (doc 26).

Antes: post sobre graph engineering (doc 25) · "suportar jev" = Jev e modelos de decisão (doc 22) · post do Clement Delangue (doc 18) ·
TypeScript em tudo · MVP em frentes · t3code como base · harness a partir do Hermes · WhatsApp não oficial via Uniq · produto global ·
Uniq integrada, nunca fundida.

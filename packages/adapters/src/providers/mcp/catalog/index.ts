import type { AppEntry } from "@wwa/core";

/**
 * Apps da criação guiada (spec 138). `url` é o servidor MCP oficial de cada um, com OAuth e registro aberto de cliente, então conecta com
 * um clique; endereços da lista pública awesome-remote-mcp-servers (MIT), conferidos em 2026-12-21. `url: null` ainda depende de uma conta
 * nossa ou do fornecedor e aparece como "em breve", sem botão.
 */
export const APP_CATALOG: readonly AppEntry[] = [
  {
    id: "whatsapp",
    name: "WhatsApp (Uniq)",
    url: null,
    works: ["service", "sales"],
    hints: ["whatsapp", "zap", "uniq"],
  },
  {
    id: "gmail",
    name: "Gmail",
    url: null,
    works: ["service", "operations"],
    hints: ["gmail", "e-mail", "email", "correo"],
  },
  {
    id: "google-drive",
    name: "Google Drive",
    url: null,
    works: ["documents"],
    hints: ["drive", "planilha", "google sheets", "spreadsheet"],
  },
  { id: "hubspot", name: "HubSpot", url: null, works: ["sales"], hints: ["hubspot"] },
  { id: "slack", name: "Slack", url: null, works: ["operations"], hints: ["slack"] },
  { id: "github", name: "GitHub", url: null, works: ["code"], hints: ["github", "repositor", "pull request"] },
  {
    id: "notion",
    name: "Notion",
    url: "https://mcp.notion.com/mcp",
    works: ["documents", "operations", "content"],
    hints: ["notion", "wiki"],
  },
  { id: "intercom", name: "Intercom", url: "https://mcp.intercom.com/mcp", works: ["service"], hints: ["intercom"] },
  { id: "attio", name: "Attio", url: "https://mcp.attio.com/mcp", works: ["sales"], hints: ["attio", "crm"] },
  {
    id: "calendly",
    name: "Calendly",
    url: "https://mcp.calendly.com",
    works: ["sales", "service"],
    hints: ["calendly", "agendar", "agendamento", "schedule", "agendar cita"],
  },
  {
    id: "stripe",
    name: "Stripe",
    url: "https://mcp.stripe.com",
    works: ["analysis"],
    hints: ["stripe", "assinatura", "subscription"],
  },
  { id: "paypal", name: "PayPal", url: "https://mcp.paypal.com/mcp", works: ["analysis"], hints: ["paypal"] },
  { id: "square", name: "Square", url: "https://mcp.squareup.com/mcp", works: ["analysis"], hints: ["square"] },
  {
    id: "canva",
    name: "Canva",
    url: "https://mcp.canva.com/mcp",
    works: ["content"],
    hints: ["canva", "arte", "design"],
  },
  {
    id: "gamma",
    name: "Gamma",
    url: "https://mcp.gamma.app/mcp",
    works: ["content"],
    hints: ["gamma", "apresentac", "slides", "presentation"],
  },
  { id: "webflow", name: "Webflow", url: "https://mcp.webflow.com/mcp", works: ["content"], hints: ["webflow"] },
  { id: "wix", name: "Wix", url: "https://mcp.wix.com/mcp", works: ["content"], hints: ["wix"] },
  { id: "linear", name: "Linear", url: "https://mcp.linear.app/mcp", works: ["code", "operations"], hints: ["linear"] },
  { id: "sentry", name: "Sentry", url: "https://mcp.sentry.dev/mcp", works: ["code"], hints: ["sentry"] },
  { id: "asana", name: "Asana", url: "https://mcp.asana.com/v2/mcp", works: ["operations"], hints: ["asana"] },
  { id: "monday", name: "monday.com", url: "https://mcp.monday.com/mcp", works: ["operations"], hints: ["monday"] },
  { id: "todoist", name: "Todoist", url: "https://ai.todoist.net/mcp", works: ["operations"], hints: ["todoist"] },
  {
    id: "airtable",
    name: "Airtable",
    url: "https://mcp.airtable.com/mcp",
    works: ["analysis", "operations"],
    hints: ["airtable"],
  },
  {
    id: "fireflies",
    name: "Fireflies",
    url: "https://api.fireflies.ai/mcp",
    works: ["documents"],
    hints: ["fireflies", "reuniao", "reunioes", "meeting", "reunion"],
  },
  { id: "miro", name: "Miro", url: "https://mcp.miro.com/", works: ["operations"], hints: ["miro"] },
];

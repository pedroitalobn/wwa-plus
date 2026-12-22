import { expect, type Page } from "@playwright/test";

/** Caminhos comuns da interface (spec 118): menu em grupos que abrem e fecham, criação direta de agente e conversa nova. */
const GROUP = {
  "nav-para-mim": "follow",
  "nav-meus-agentes": "follow",
  "nav-time": "follow",
  "nav-workflows": "follow",
  "nav-ao-vivo": "follow",
  "nav-painel": "follow",
  "nav-cerebro": "follow",
  "nav-mapa": "follow",
  "nav-modelos": "resources",
  "nav-conexoes": "resources",
  "nav-galeria": "resources",
  "nav-skills": "resources",
  "nav-apps": "resources",
  "nav-artefatos": "resources",
  "nav-tabelas": "resources",
  "nav-web": "resources",
  "nav-regras": "company",
  "nav-workspace": "company",
  "nav-acessos": "company",
  "nav-cobranca": "company",
  "nav-api": "company",
  "nav-ajustes": "company",
  "nav-status": "company",
} as const;
export type GroupedNav = keyof typeof GROUP;

async function openGroup(page: Page, group: string) {
  const button = page.getByTestId(`nav-group-${group}`);
  await expect(button).toBeVisible();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
}

/** Abre o grupo do item e clica nele. */
export async function nav(page: Page, item: GroupedNav) {
  await openGroup(page, GROUP[item]);
  await page.getByTestId(item).click();
}

/** O item não existe no menu mesmo com o grupo aberto (com o grupo fechado, nenhum item aparece e a conferência não provaria nada). */
export async function expectNoNav(page: Page, item: GroupedNav) {
  await openGroup(page, GROUP[item]);
  await expect(page.getByTestId(item)).toHaveCount(0);
}

/** Cria um agente pela forma direta da tela "Agentes" (nome, área e modelo, sem a criação guiada). */
export async function createAgent(page: Page, name: string, area?: string) {
  const form = page.getByTestId("agente-avancado");
  await expect(form).toBeVisible();
  if ((await form.getAttribute("open")) === null) await page.getByTestId("agente-avancado-abrir").click();
  await page.getByTestId("agente-nome").fill(name);
  if (area !== undefined) await page.getByTestId("agente-area").selectOption(area);
  await page.getByTestId("agente-criar").click();
  await expect(page.getByTestId("agente-escolha").locator("option", { hasText: name })).toHaveCount(1);
}

/** Começa uma conversa pela página inicial: escolhe o agente, dá um nome e envia a primeira mensagem. */
export async function startConversation(page: Page, agent: string, title: string, message: string) {
  await page.getByTestId("nav-inicio").click();
  await page.getByTestId("conversa-agente").selectOption({ label: agent });
  await page.getByTestId("conversa-opcoes").click();
  await page.getByTestId("conversa-titulo").fill(title);
  await page.getByTestId("inicio-mensagem").fill(message);
  await page.getByTestId("inicio-enviar").click();
  await expect(page.getByTestId("conversa")).toBeVisible();
}

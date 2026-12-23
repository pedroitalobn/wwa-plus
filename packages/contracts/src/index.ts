import { agentsContract, approvalsContract, conversationsContract, inboxContract, runsContract } from "./agents.ts";
import { apiKeysContract, webhooksContract } from "./apikeys.ts";
import { artifactsContract } from "./artifacts.ts";
import { attentionContract } from "./attention.ts";
import { authContract } from "./auth.ts";
import { assignmentsContract, authzContract, functionsContract, membersContract, rolesContract } from "./authz.ts";
import { billingContract } from "./billing.ts";
import { brainContract } from "./brain.ts";
import { builderContract } from "./builder.ts";
import { clientsContract, emergencyContract } from "./clients.ts";
import { conductContract } from "./conduct.ts";
import { departmentsContract, directoryContract, membershipsContract, teamsContract } from "./directory.ts";
import { galleryContract } from "./gallery.ts";
import { agendaContract, filesContract, insightsContract } from "./insights.ts";
import { liveContract } from "./live.ts";
import { mapContract } from "./map.ts";
import { mcpContract } from "./mcp.ts";
import { miniAppsContract } from "./miniapps.ts";
import { modelsContract } from "./models.ts";
import { onboardingContract } from "./onboarding.ts";
import { memoryContract, settingsContract } from "./settings.ts";
import { skillsContract } from "./skills.ts";
import { systemContract } from "./system.ts";
import { tablesContract } from "./tables.ts";
import { auditContract, devContract, notesContract, organizationsContract, tenancyContract } from "./tenancy.ts";
import { viewsContract } from "./views.ts";
import { proxiesContract, webContract } from "./web.ts";
import { workflowsContract } from "./workflows.ts";

export * from "./admin.ts";
export * from "./agents.ts";
export * from "./apikeys.ts";
export * from "./artifacts.ts";
export * from "./attention.ts";
export * from "./auth.ts";
export * from "./authz.ts";
export * from "./billing.ts";
export * from "./brain.ts";
export * from "./builder.ts";
export * from "./clients.ts";
export * from "./conduct.ts";
export * from "./desktop.ts";
export * from "./directory.ts";
export * from "./gallery.ts";
export * from "./insights.ts";
export * from "./live.ts";
export * from "./map.ts";
export * from "./mcp.ts";
export * from "./miniapps.ts";
export * from "./models.ts";
export * from "./onboarding.ts";
export * from "./public.ts";
export * from "./settings.ts";
export * from "./skills.ts";
export * from "./system.ts";
export * from "./tables.ts";
export * from "./tasks.ts";
export * from "./tenancy.ts";
export * from "./views.ts";
export * from "./web.ts";
export * from "./workflows.ts";

/** Contrato completo da API. Toda superfície usa este objeto; nenhuma redeclara formatos (FR-004, FR-006). */
export const contract = {
  system: systemContract,
  auth: authContract,
  tenancy: tenancyContract,
  organizations: organizationsContract,
  notes: notesContract,
  audit: auditContract,
  dev: devContract,
  web: webContract,
  proxies: proxiesContract,
  authz: authzContract,
  roles: rolesContract,
  functions: functionsContract,
  assignments: assignmentsContract,
  members: membersContract,
  directory: directoryContract,
  departments: departmentsContract,
  teams: teamsContract,
  memberships: membershipsContract,
  billing: billingContract,
  apiKeys: apiKeysContract,
  webhooks: webhooksContract,
  agents: { ...agentsContract, ...builderContract },
  models: modelsContract,
  runs: runsContract,
  approvals: approvalsContract,
  conversations: conversationsContract,
  inbox: inboxContract,
  attention: attentionContract,
  mcp: mcpContract,
  gallery: galleryContract,
  views: viewsContract,
  live: liveContract,
  tables: tablesContract,
  settings: settingsContract,
  memory: memoryContract,
  map: mapContract,
  brain: brainContract,
  insights: insightsContract,
  agenda: agendaContract,
  workflows: workflowsContract,
  conduct: conductContract,
  files: filesContract,
  skills: skillsContract,
  artifacts: artifactsContract,
  onboarding: onboardingContract,
  miniApps: miniAppsContract,
  clients: clientsContract,
  emergency: emergencyContract,
};

export type Contract = typeof contract;

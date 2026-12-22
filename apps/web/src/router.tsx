import { useQuery } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { api } from "./api.ts";
import { useSession } from "./auth.ts";
import { clearReturn, needsReturn, pendingReturn, rememberReturn } from "./return-path.ts";
import { AccessPage } from "./routes/access.tsx";
import { AgentPage } from "./routes/agent.tsx";
import { AgentsPage } from "./routes/agents.tsx";
import { MiniAppsPage, PublicMiniAppPage } from "./routes/apps.tsx";
import { ArtifactsPage } from "./routes/artifacts.tsx";
import { AuthorizePage, PairPage } from "./routes/authorize.tsx";
import { BillingPage } from "./routes/billing.tsx";
import { SimulatedCheckoutPage } from "./routes/billing-simulated.tsx";
import { BrainPageScreen, BrainScreen } from "./routes/brain.tsx";
import { ConnectionsOAuthPage, ConnectionsPage } from "./routes/connections.tsx";
import { ConversationPage } from "./routes/conversation.tsx";
import { AgendaPage, LibraryPage, PanelPage } from "./routes/dashboard.tsx";
import { ApiKeysPage } from "./routes/developers.tsx";
import { DoneForMePage, MyAgentsPage, TeamPage } from "./routes/done-for-me.tsx";
import { GalleryPage } from "./routes/gallery.tsx";
import { HomePage } from "./routes/home.tsx";
import { InboxPage } from "./routes/inbox.tsx";
import { LiveTeamPage } from "./routes/live.tsx";
import { LivingMapPage } from "./routes/map.tsx";
import { ModelsPage } from "./routes/models.tsx";
import { NewAgentPage } from "./routes/new-agent.tsx";
import { NewOrganizationPage } from "./routes/new-organization.tsx";
import { ResetPasswordPage } from "./routes/reset-password.tsx";
import { RulesScreen } from "./routes/rules.tsx";
import { SecurityPage } from "./routes/security.tsx";
import { AgentDefaultsPage, MemoryPage, SettingsPage } from "./routes/settings.tsx";
import { SignInPage } from "./routes/sign-in.tsx";
import { SkillsPage } from "./routes/skills.tsx";
import { StatusPage } from "./routes/status.tsx";
import { TablesPage } from "./routes/tables.tsx";
import { WebPage } from "./routes/web.tsx";
import { WorkflowScreen } from "./routes/workflow.tsx";
import { WorkflowsScreen } from "./routes/workflows.tsx";
import { WorkspacePage } from "./routes/workspace.tsx";
import { Shell } from "./shell.tsx";

/**
 * Moldura do app. O visitante de um mini app publicado (spec 123) vê só o app (`/p/...`), e a entrada (`/sign-in`, `/reset-password`) é tela cheia. Em
 * produção, quem chega sem sessão vai para a entrada; fora dela, sem sessão, vale a identidade de desenvolvimento escolhida na barra.
 */
function Root() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (path.startsWith("/p/") || path === "/sign-in" || path === "/reset-password") return <Outlet />;
  return <Gate />;
}

function Gate() {
  const session = useSession();
  const href = useRouterState({ select: (state) => state.location.href });
  // O ambiente vem do status da API (sempre responde); decidir pelas identidades de desenvolvimento, que dão erro em produção, fazia a
  // moldura sumir e voltar a cada nova tentativa.
  const system = useQuery({
    queryKey: ["system", "environment"],
    queryFn: () => api.system.status(),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 2,
  });
  const arrived = session.data != null && needsReturn(href);
  useEffect(() => {
    if (arrived) clearReturn();
  }, [arrived]);
  if (session.isPending || system.isPending) return null;
  if (session.data == null && system.data?.environment === "production") {
    rememberReturn(href);
    return <Navigate to="/sign-in" replace />;
  }
  // Consentimento de um assistente (spec 116): tela cheia, e quem precisou entrar antes volta para ela.
  if (needsReturn(href)) return <Outlet />;
  const back = session.data != null && href === "/" ? pendingReturn() : null;
  if (back !== null) return <Navigate to={back} replace />;
  return <Shell />;
}

const rootRoute = createRootRoute({ component: Root });
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search): { agent?: string } => {
    const agent = text(search.agent);
    return agent === undefined ? {} : { agent };
  },
  component: HomePage,
});
const newAgentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/new-agent",
  validateSearch: (search): { objective?: string } => {
    const objective = text(search.objective);
    return objective === undefined ? {} : { objective };
  },
  component: NewAgentPage,
});
const modelsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/models", component: ModelsPage });
const agentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/agents/$id",
  component: function OneAgent() {
    return <AgentPage id={agentRoute.useParams().id} />;
  },
});
const conversationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/conversations/$id",
  component: function OneConversation() {
    return <ConversationPage id={conversationRoute.useParams().id} />;
  },
});
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/workspace",
  component: WorkspacePage,
});
const webRoute = createRoute({ getParentRoute: () => rootRoute, path: "/web", component: WebPage });
const signInRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignInPage });
const authorizeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/authorize",
  validateSearch: (search): { request: string } => ({ request: text(search.request) ?? "" }),
  component: function Authorize() {
    return <AuthorizePage request={authorizeRoute.useSearch().request} />;
  },
});
const pairRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pair",
  validateSearch: (search): { code?: string } => {
    const code = text(search.code);
    return code === undefined ? {} : { code };
  },
  component: function Pair() {
    return <PairPage code={pairRoute.useSearch().code} />;
  },
});
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  component: ResetPasswordPage,
});
const securityRoute = createRoute({ getParentRoute: () => rootRoute, path: "/security", component: SecurityPage });
const accessRoute = createRoute({ getParentRoute: () => rootRoute, path: "/access", component: AccessPage });
const apiKeysRoute = createRoute({ getParentRoute: () => rootRoute, path: "/developers", component: ApiKeysPage });
const agentsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/agents", component: AgentsPage });
const inboxRoute = createRoute({ getParentRoute: () => rootRoute, path: "/inbox", component: InboxPage });
const connectionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/connections",
  component: ConnectionsPage,
});
const connectionsOAuthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/connections/oauth",
  component: ConnectionsOAuthPage,
});
const galleryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/gallery", component: GalleryPage });
const doneForMeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/done-for-me", component: DoneForMePage });
const myAgentsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/my-agents", component: MyAgentsPage });
const teamRoute = createRoute({ getParentRoute: () => rootRoute, path: "/team", component: TeamPage });
const tablesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/tables", component: TablesPage });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage });
const defaultsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings/defaults",
  component: AgentDefaultsPage,
});
const memoryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings/memory", component: MemoryPage });
const miniAppsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/apps", component: MiniAppsPage });
const publicAppRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/p/$token",
  component: function PublicApp() {
    const { token } = publicAppRoute.useParams();
    return <PublicMiniAppPage token={token} />;
  },
});
const newOrganizationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/new-organization",
  component: NewOrganizationPage,
});
const artifactsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/artifacts", component: ArtifactsPage });
const skillsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/skills", component: SkillsPage });
const panelRoute = createRoute({ getParentRoute: () => rootRoute, path: "/dashboard", component: PanelPage });
const agendaRoute = createRoute({ getParentRoute: () => rootRoute, path: "/agenda", component: AgendaPage });
const libraryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/library", component: LibraryPage });
const rulesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/rules", component: RulesScreen });
const workflowsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/workflows", component: WorkflowsScreen });
const workflowRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/workflows/$id",
  component: function Workflow() {
    return <WorkflowScreen id={workflowRoute.useParams().id} />;
  },
});
const brainRoute = createRoute({ getParentRoute: () => rootRoute, path: "/brain", component: BrainScreen });
const brainPageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/brain/$id",
  component: function OneBrainPage() {
    return <BrainPageScreen id={brainPageRoute.useParams().id} />;
  },
});
const mapRoute = createRoute({ getParentRoute: () => rootRoute, path: "/map", component: LivingMapPage });
const liveRoute = createRoute({ getParentRoute: () => rootRoute, path: "/live", component: LiveTeamPage });
const billingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/billing", component: BillingPage });
const simulatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/billing/simulated",
  component: SimulatedCheckoutPage,
});
const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", component: StatusPage });

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    homeRoute,
    newAgentRoute,
    modelsRoute,
    agentRoute,
    conversationRoute,
    workspaceRoute,
    webRoute,
    signInRoute,
    resetPasswordRoute,
    authorizeRoute,
    pairRoute,
    securityRoute,
    accessRoute,
    apiKeysRoute,
    agentsRoute,
    inboxRoute,
    galleryRoute,
    doneForMeRoute,
    liveRoute,
    mapRoute,
    rulesRoute,
    workflowsRoute,
    workflowRoute,
    brainRoute,
    brainPageRoute,
    panelRoute,
    skillsRoute,
    artifactsRoute,
    newOrganizationRoute,
    miniAppsRoute,
    publicAppRoute,
    agendaRoute,
    libraryRoute,
    settingsRoute,
    defaultsRoute,
    memoryRoute,
    tablesRoute,
    myAgentsRoute,
    teamRoute,
    connectionsRoute,
    connectionsOAuthRoute,
    billingRoute,
    simulatedRoute,
    statusRoute,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

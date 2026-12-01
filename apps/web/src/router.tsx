import { createRootRoute, createRoute, createRouter, Outlet, useRouterState } from "@tanstack/react-router";
import { AccessPage } from "./routes/acessos.tsx";
import { AgentsPage } from "./routes/agentes.tsx";
import { AgentDefaultsPage, MemoryPage, SettingsPage } from "./routes/ajustes.tsx";
import { LiveTeamPage } from "./routes/ao-vivo.tsx";
import { MiniAppsPage, PublicMiniAppPage } from "./routes/apps.tsx";
import { ArtifactsPage } from "./routes/artefatos.tsx";
import { ApiKeysPage } from "./routes/chaves.tsx";
import { BillingPage } from "./routes/cobranca.tsx";
import { ConnectionsOAuthPage, ConnectionsPage } from "./routes/conexoes.tsx";
import { SignInPage } from "./routes/entrar.tsx";
import { GalleryPage } from "./routes/galeria.tsx";
import { InboxPage } from "./routes/inbox.tsx";
import { LivingMapPage } from "./routes/mapa.tsx";
import { NewOrganizationPage } from "./routes/nova-organizacao.tsx";
import { AgendaPage, LibraryPage, PanelPage } from "./routes/painel.tsx";
import { DoneForMePage, MyAgentsPage, TeamPage } from "./routes/para-mim.tsx";
import { SecurityPage } from "./routes/seguranca.tsx";
import { SimulatedCheckoutPage } from "./routes/simulado.tsx";
import { SkillsPage } from "./routes/skills.tsx";
import { StatusPage } from "./routes/status.tsx";
import { TablesPage } from "./routes/tabelas.tsx";
import { WebPage } from "./routes/web.tsx";
import { WorkspacePage } from "./routes/workspace.tsx";
import { Shell } from "./shell.tsx";

/** O visitante de um mini app publicado (spec 123) vê só o app: `/p/...` não leva a moldura da plataforma. */
function Root() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return path.startsWith("/p/") ? <Outlet /> : <Shell />;
}
const rootRoute = createRootRoute({ component: Root });
const workspaceRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: WorkspacePage });
const webRoute = createRoute({ getParentRoute: () => rootRoute, path: "/web", component: WebPage });
const signInRoute = createRoute({ getParentRoute: () => rootRoute, path: "/entrar", component: SignInPage });
const securityRoute = createRoute({ getParentRoute: () => rootRoute, path: "/seguranca", component: SecurityPage });
const accessRoute = createRoute({ getParentRoute: () => rootRoute, path: "/acessos", component: AccessPage });
const apiKeysRoute = createRoute({ getParentRoute: () => rootRoute, path: "/desenvolvedores", component: ApiKeysPage });
const agentsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/agentes", component: AgentsPage });
const inboxRoute = createRoute({ getParentRoute: () => rootRoute, path: "/inbox", component: InboxPage });
const connectionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/conexoes",
  component: ConnectionsPage,
});
const connectionsOAuthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/conexoes/oauth",
  component: ConnectionsOAuthPage,
});
const galleryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/galeria", component: GalleryPage });
const doneForMeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/para-mim", component: DoneForMePage });
const myAgentsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/meus-agentes", component: MyAgentsPage });
const teamRoute = createRoute({ getParentRoute: () => rootRoute, path: "/time", component: TeamPage });
const tablesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/tabelas", component: TablesPage });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/ajustes", component: SettingsPage });
const defaultsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ajustes/padroes",
  component: AgentDefaultsPage,
});
const memoryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/ajustes/memoria", component: MemoryPage });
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
  path: "/nova-organizacao",
  component: NewOrganizationPage,
});
const artifactsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/artefatos", component: ArtifactsPage });
const skillsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/skills", component: SkillsPage });
const panelRoute = createRoute({ getParentRoute: () => rootRoute, path: "/painel", component: PanelPage });
const agendaRoute = createRoute({ getParentRoute: () => rootRoute, path: "/agenda", component: AgendaPage });
const libraryRoute = createRoute({ getParentRoute: () => rootRoute, path: "/biblioteca", component: LibraryPage });
const mapRoute = createRoute({ getParentRoute: () => rootRoute, path: "/mapa", component: LivingMapPage });
const liveRoute = createRoute({ getParentRoute: () => rootRoute, path: "/ao-vivo", component: LiveTeamPage });
const billingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/cobranca", component: BillingPage });
const simulatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/cobranca/simulado",
  component: SimulatedCheckoutPage,
});
const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", component: StatusPage });

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    workspaceRoute,
    webRoute,
    signInRoute,
    securityRoute,
    accessRoute,
    apiKeysRoute,
    agentsRoute,
    inboxRoute,
    galleryRoute,
    doneForMeRoute,
    liveRoute,
    mapRoute,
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

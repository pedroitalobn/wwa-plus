import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { StatusPage } from "./routes/status.tsx";
import { WebPage } from "./routes/web.tsx";
import { WorkspacePage } from "./routes/workspace.tsx";
import { Shell } from "./shell.tsx";

const rootRoute = createRootRoute({ component: Shell });
const workspaceRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: WorkspacePage });
const webRoute = createRoute({ getParentRoute: () => rootRoute, path: "/web", component: WebPage });
const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", component: StatusPage });

export const router = createRouter({ routeTree: rootRoute.addChildren([workspaceRoute, webRoute, statusRoute]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

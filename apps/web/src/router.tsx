import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { StatusPage } from "./routes/status.tsx";
import { WorkspacePage } from "./routes/workspace.tsx";
import { Shell } from "./shell.tsx";

const rootRoute = createRootRoute({ component: Shell });
const workspaceRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: WorkspacePage });
const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", component: StatusPage });

export const router = createRouter({ routeTree: rootRoute.addChildren([workspaceRoute, statusRoute]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { WorkspaceProvider } from "@/components/workspace/WorkspaceProvider";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { HomePage } from "@/components/workspace/HomePage";
import { FilesPage } from "@/components/workspace/FilesPage";
import { VisualizerPage } from "@/components/workspace/VisualizerPage";
import { ComparePage } from "@/components/workspace/ComparePage";
import {
  ChatsPage,
  DataSourcesPage,
  ExportsPage,
  HistoryPage,
  InsightsPage,
  OverviewPage,
  ProjectsPage,
  ReportsPage,
  TemplatesPage,
} from "@/components/workspace/WorkspacePages";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <h1 className="font-display text-6xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you are looking for does not exist or has moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "An unexpected rendering error occurred."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              void router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: function RootLayout() {
    const { queryClient } = rootRoute.useRouteContext();
    return (
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider>
          <WorkspaceShell>
            <Outlet />
          </WorkspaceShell>
        </WorkspaceProvider>
        <Toaster />
      </QueryClientProvider>
    );
  },
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): { chat?: string; file?: string } => ({
    ...(typeof search["chat"] === "string" ? { chat: search["chat"] } : {}),
    ...(typeof search["file"] === "string" ? { file: search["file"] } : {}),
  }),
  component: function IndexRoutePage() {
    const { chat, file } = indexRoute.useSearch();
    return <HomePage initialChatId={chat ?? ""} initialFileId={file ?? ""} />;
  },
});

const overviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/overview",
  component: OverviewPage,
});

const filesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/files",
  component: FilesPage,
});

const dataSourcesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/data-sources",
  component: DataSourcesPage,
});

const visualizerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/visualizer",
  validateSearch: (search: Record<string, unknown>): { file?: string } => ({
    ...(typeof search["file"] === "string" ? { file: search["file"] } : {}),
  }),
  component: function VisualizerRoutePage() {
    const { file } = visualizerRoute.useSearch();
    return <VisualizerPage initialFile={file ?? ""} />;
  },
});

const compareRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/compare",
  component: ComparePage,
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reports",
  validateSearch: (search: Record<string, unknown>): { file?: string; report?: string } => ({
    ...(typeof search["file"] === "string" ? { file: search["file"] } : {}),
    ...(typeof search["report"] === "string" ? { report: search["report"] } : {}),
  }),
  component: function ReportsRoutePage() {
    const { file, report } = reportsRoute.useSearch();
    return <ReportsPage initialFile={file ?? ""} initialReport={report ?? ""} />;
  },
});

const insightsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/insights",
  component: InsightsPage,
});

const templatesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/templates",
  component: TemplatesPage,
});

const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects",
  component: ProjectsPage,
});

const historyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/history",
  component: HistoryPage,
});

const chatsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/chats",
  component: ChatsPage,
});

const exportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/exports",
  component: ExportsPage,
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  overviewRoute,
  filesRoute,
  dataSourcesRoute,
  visualizerRoute,
  compareRoute,
  reportsRoute,
  insightsRoute,
  templatesRoute,
  projectsRoute,
  historyRoute,
  chatsRoute,
  exportsRoute,
]);

export const getRouter = () => {
  const queryClient = new QueryClient();
  return createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { routeTree } from "@/router";

describe("App routing", () => {
  const routes = [
    "/",
    "/overview",
    "/files",
    "/data-sources",
    "/visualizer",
    "/compare",
    "/reports",
    "/insights",
    "/templates",
    "/projects",
    "/history",
    "/chats",
    "/exports",
  ];

  it("matches all workspace routes instead of falling back to not found", () => {
    const router = createRouter({
      routeTree,
      context: { queryClient: new QueryClient() },
    });

    for (const path of routes) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId, `Route ${path} should resolve`).not.toBe(rootRouteId);
    }
  });
});

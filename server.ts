import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createApiRouter } from "./server/routes/api.ts";

const PORT = Number(process.env["PORT"] ?? 3000);
const HOST = "0.0.0.0";
const isProd = process.env["NODE_ENV"] === "production";

export async function createServerApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ extended: true, limit: "25mb" }));

  // Mount backend REST API routes
  app.use("/api", createApiRouter());

  // Return clean 404 JSON for unknown API routes
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  const distDir = path.resolve(process.cwd(), "dist");
  const useStaticBuild = isProd && fs.existsSync(path.join(distDir, "index.html"));

  if (useStaticBuild) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  return app;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  createServerApp()
    .then((app) => {
      app.listen(PORT, HOST, () => {
        console.log(`AI Data Storyteller server listening on http://${HOST}:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}

import crypto from "node:crypto";
import express from "express";
import multer from "multer";
import { z } from "zod";
import {
  cleanDatasetServer,
  compareDatasetsServer,
  computeProfile,
} from "../lib/analytics.ts";
import { GeminiServiceError } from "../lib/gemini.ts";
import { datasetToCsv, MAX_FILE_SIZE_BYTES, parseUploadedBuffer } from "../lib/parser.ts";
import { listProviders, resolveProvider } from "../lib/providers/registry.ts";
import {
  deleteWorkspaceRecord,
  getWorkspaceRecord,
  loadWorkspaceState,
  readUploadedBinary,
  saveUploadedBinary,
  saveWorkspaceRecord,
  WORKSPACE_KINDS,
  type ChatMessageRecord,
  type RecordPayload,
} from "../lib/store.ts";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

const kindSchema = z.enum(WORKSPACE_KINDS);

const saveRecordBodySchema = z.object({
  kind: kindSchema,
  id: z.string().min(1).max(128).optional(),
  title: z.string().trim().min(1).max(250),
  payload: z.record(z.unknown()),
});

const providerOptionalSchema = z
  .object({
    provider: z.string().trim().min(1).max(64).optional(),
  })
  .optional();

const askBodySchema = z.object({
  prompt: z.string().trim().min(1).max(10000),
  fileId: z.string().min(1).max(128).optional(),
  chatId: z.string().min(1).max(128).optional(),
  provider: z.string().trim().min(1).max(64).optional(),
  mode: z.enum(["chat", "report", "recommendation"]).default("chat"),
  history: z
    .array(
      z.object({
        id: z.string(),
        role: z.enum(["user", "ai"]),
        content: z.string(),
      }),
    )
    .max(30)
    .optional(),
});

const cleanBodySchema = z.object({
  duplicates: z.boolean().default(true),
  trim: z.boolean().default(true),
  emptyRows: z.boolean().default(true),
});

const compareBodySchema = z.object({
  fileIdA: z.string().min(1),
  fileIdB: z.string().min(1),
});

function handleApiError(res: express.Response, error: unknown): void {
  if (error instanceof GeminiServiceError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: error.issues[0]?.message ?? "Invalid request payload.",
      code: "VALIDATION_ERROR",
    });
    return;
  }
  if (error instanceof multer.MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "File is too large. Maximum upload size is 20 MB."
        : error.message;
    res.status(400).json({ error: message, code: "UPLOAD_ERROR" });
    return;
  }
  const message = error instanceof Error ? error.message : "An unexpected server error occurred.";
  res.status(400).json({ error: message, code: "SERVER_ERROR" });
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health & active modular provider status (never exposes secrets)
  router.get("/health", (_req, res) => {
    const active = resolveProvider();
    res.json({
      status: "ok",
      activeProvider: {
        id: active.id,
        name: active.name,
        mode: active.mode,
      },
      providers: listProviders(),
      timestamp: new Date().toISOString(),
    });
  });

  // List registered analysis/storytelling providers
  router.get("/providers", (_req, res) => {
    const active = resolveProvider();
    res.json({
      activeProviderId: active.id,
      providers: listProviders(),
    });
  });

  // Load full workspace
  router.get("/workspace", async (_req, res) => {
    try {
      const state = await loadWorkspaceState();
      const counts = Object.fromEntries(
        WORKSPACE_KINDS.map((kind) => [kind, state[kind].length]),
      );
      const active = resolveProvider();
      res.json({
        data: state,
        counts,
        activeProvider: {
          id: active.id,
          name: active.name,
          mode: active.mode,
        },
        providers: listProviders(),
      });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Create or update a workspace record
  router.post("/workspace/records", async (req, res) => {
    try {
      const parsed = saveRecordBodySchema.parse(req.body);
      const record = await saveWorkspaceRecord(
        parsed.kind,
        parsed.title,
        parsed.payload as RecordPayload,
        parsed.id,
      );
      res.json({ record });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Delete a workspace record
  router.delete("/workspace/records/:kind/:id", async (req, res) => {
    try {
      const kind = kindSchema.parse(req.params["kind"]);
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const deleted = await deleteWorkspaceRecord(kind, id);
      if (!deleted) {
        res.status(404).json({ error: "Record not found.", code: "NOT_FOUND" });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Upload & parse dataset/document on the backend
  router.post("/datasets/upload", (req, res) => {
    upload.single("file")(req, res, async (uploadErr) => {
      if (uploadErr) {
        handleApiError(res, uploadErr);
        return;
      }
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: "No file uploaded.", code: "NO_FILE" });
          return;
        }

        const parsed = await parseUploadedBuffer(file.originalname, file.buffer);
        const fileId = crypto.randomUUID();
        await saveUploadedBinary(fileId, file.buffer);

        const profile = parsed.dataset ? computeProfile(parsed.dataset) : undefined;
        const record = await saveWorkspaceRecord(
          "files",
          file.originalname,
          {
            text: parsed.text,
            ...(parsed.dataset ? { dataset: parsed.dataset } : {}),
            ...(profile ? { profile } : {}),
            size: parsed.size,
            type: parsed.type,
            path: `/api/datasets/${fileId}/download`,
            ...(parsed.sheetNames ? { sheetNames: parsed.sheetNames } : {}),
            ...(parsed.activeSheet ? { activeSheet: parsed.activeSheet } : {}),
          },
          fileId,
        );

        res.status(201).json({
          record,
          profile: profile ?? null,
          recommendedCharts: profile?.recommendedCharts ?? [],
        });
      } catch (error) {
        handleApiError(res, error);
      }
    });
  });

  // Download original uploaded file
  router.get("/datasets/:id/download", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const record = await getWorkspaceRecord("files", id);
      if (!record) {
        res.status(404).json({ error: "File not found." });
        return;
      }

      const binary = await readUploadedBinary(id);
      const safeName = record.title.replace(/[^a-zA-Z0-9._-]/g, "_");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);

      if (binary) {
        res.setHeader("Content-Type", "application/octet-stream");
        res.send(binary);
        return;
      }

      const textContent = record.payload.dataset
        ? datasetToCsv(record.payload.dataset.columns, record.payload.dataset.rows)
        : (record.payload.text ?? "");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.send(textContent);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Get statistical profile & recommended charts for a dataset
  router.get("/datasets/:id/profile", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const record = await getWorkspaceRecord("files", id);
      if (!record) {
        res.status(404).json({ error: "Dataset not found." });
        return;
      }
      if (!record.payload.dataset) {
        res.status(400).json({ error: "This file does not contain tabular dataset rows." });
        return;
      }
      const profile = computeProfile(record.payload.dataset);
      res.json({ profile, recommendedCharts: profile.recommendedCharts });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Get calculated chart recommendations for a dataset
  router.get("/datasets/:id/charts", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const record = await getWorkspaceRecord("files", id);
      if (!record?.payload.dataset) {
        res.status(404).json({ error: "Tabular dataset not found." });
        return;
      }
      const profile = computeProfile(record.payload.dataset);
      res.json({
        charts: profile.recommendedCharts,
        origin: "calculated",
      });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Clean dataset on backend and save cleaned CSV copy
  router.post("/datasets/:id/clean", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const options = cleanBodySchema.parse(req.body ?? {});
      const record = await getWorkspaceRecord("files", id);
      if (!record?.payload.dataset) {
        res.status(404).json({ error: "Tabular dataset not found." });
        return;
      }

      const cleaned = cleanDatasetServer(record.payload.dataset, options);
      const csv = datasetToCsv(cleaned.columns, cleaned.rows);
      const buffer = Buffer.from(csv, "utf-8");
      const cleanedId = crypto.randomUUID();
      await saveUploadedBinary(cleanedId, buffer);

      const cleanedTitle = `${record.title.replace(/\.[^.]+$/, "")}-cleaned.csv`;
      const profile = computeProfile(cleaned);
      const saved = await saveWorkspaceRecord(
        "files",
        cleanedTitle,
        {
          text: csv,
          dataset: cleaned,
          profile,
          size: buffer.length,
          type: "csv",
          path: `/api/datasets/${cleanedId}/download`,
        },
        cleanedId,
      );

      res.status(201).json({ record: saved, profile });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Compare two datasets on the backend
  router.post("/datasets/compare", async (req, res) => {
    try {
      const { fileIdA, fileIdB } = compareBodySchema.parse(req.body);
      const fileA = await getWorkspaceRecord("files", fileIdA);
      const fileB = await getWorkspaceRecord("files", fileIdB);
      if (!fileA?.payload.dataset || !fileB?.payload.dataset) {
        res.status(400).json({ error: "Both selected files must be tabular datasets (CSV/Excel)." });
        return;
      }
      const comparison = compareDatasetsServer(fileA.payload.dataset, fileB.payload.dataset);
      res.json({ comparison, titleA: fileA.title, titleB: fileB.title, origin: "calculated" });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Full dataset analysis via modular provider (defaults to Built-in Statistical Engine, no API key required)
  router.post("/datasets/:id/analyze", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const body = providerOptionalSchema.parse(req.body);
      const record = await getWorkspaceRecord("files", id);
      if (!record) {
        res.status(404).json({ error: "File not found." });
        return;
      }

      const profile = record.payload.dataset ? computeProfile(record.payload.dataset) : undefined;
      const provider = resolveProvider(body?.provider);
      const analysis = await provider.analyze({
        title: record.title,
        dataset: record.payload.dataset,
        profile,
        text: record.payload.text,
      });

      const analysisRecord = await saveWorkspaceRecord("analyses", `Analysis · ${record.title}`, {
        fileId: record.id,
        status: "Completed",
        content: analysis.content,
        category: "analysis",
        origin: analysis.origin,
        providerId: analysis.providerId,
        providerName: analysis.providerName,
      });

      res.json({
        content: analysis.content,
        origin: analysis.origin,
        providerId: analysis.providerId,
        providerName: analysis.providerName,
        profile: profile ?? null,
        recommendedCharts: profile?.recommendedCharts ?? [],
        analysisRecord,
      });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Structured Data Storytelling via modular provider (defaults to Built-in Statistical Engine)
  router.post("/datasets/:id/story", async (req, res) => {
    try {
      const id = z.string().min(1).max(128).parse(req.params["id"]);
      const body = providerOptionalSchema.parse(req.body);
      const record = await getWorkspaceRecord("files", id);
      if (!record) {
        res.status(404).json({ error: "File not found." });
        return;
      }

      const profile = record.payload.dataset ? computeProfile(record.payload.dataset) : undefined;
      const provider = resolveProvider(body?.provider);
      const output = await provider.generateStory({
        title: record.title,
        dataset: record.payload.dataset,
        profile,
        text: record.payload.text,
      });

      const reportRecord = await saveWorkspaceRecord("reports", output.story.title, {
        fileId: record.id,
        content: output.story.markdown,
        story: output.story,
        category: "story",
        origin: output.origin,
        providerId: output.providerId,
        providerName: output.providerName,
        ...(output.story.recommendedCharts[0]
          ? {
              chart: {
                type: output.story.recommendedCharts[0].type,
                x: output.story.recommendedCharts[0].x,
                y: output.story.recommendedCharts[0].y,
                fileId: record.id,
                title: output.story.recommendedCharts[0].title,
              },
            }
          : {}),
      });

      await saveWorkspaceRecord("analyses", `Data Story · ${record.title}`, {
        fileId: record.id,
        status: "Completed",
        content: output.story.markdown,
        category: "story",
        origin: output.origin,
        providerId: output.providerId,
        providerName: output.providerName,
      });

      res.json({
        story: output.story,
        origin: output.origin,
        providerId: output.providerId,
        providerName: output.providerName,
        profile: profile ?? null,
        reportRecord,
      });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // Natural-language Question Answering via modular provider
  router.post("/chat/ask", async (req, res) => {
    try {
      const body = askBodySchema.parse(req.body);

      const fileRecord = body.fileId ? await getWorkspaceRecord("files", body.fileId) : undefined;
      const profile = fileRecord?.payload.dataset
        ? computeProfile(fileRecord.payload.dataset)
        : undefined;

      let history: ChatMessageRecord[] = body.history ?? [];
      if (history.length === 0 && body.chatId) {
        const chatRecord = await getWorkspaceRecord("chats", body.chatId);
        history = chatRecord?.payload.messages ?? [];
      }

      const provider = resolveProvider(body.provider);
      const result = await provider.answerQuestion(
        body.prompt,
        {
          title: fileRecord?.title ?? "Workspace",
          dataset: fileRecord?.payload.dataset,
          profile,
          text: fileRecord?.payload.text,
          history,
        },
        body.mode,
      );

      await saveWorkspaceRecord("analyses", body.prompt.slice(0, 80), {
        ...(fileRecord ? { fileId: fileRecord.id } : {}),
        ...(body.chatId ? { chatId: body.chatId } : {}),
        status: "Completed",
        category: body.mode,
        content: result.content,
        origin: result.origin,
        providerId: result.providerId,
        providerName: result.providerName,
      });

      res.json({
        content: result.content,
        origin: result.origin,
        providerId: result.providerId,
        providerName: result.providerName,
        evidenceUsed: result.evidenceUsed,
        ...(result.chart && fileRecord
          ? {
              chart: {
                type: result.chart.type,
                x: result.chart.x,
                y: result.chart.y,
                fileId: fileRecord.id,
                title: result.chart.title,
                reason: result.chart.reason,
              },
            }
          : {}),
      });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  return router;
}

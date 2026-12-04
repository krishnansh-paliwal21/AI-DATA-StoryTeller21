import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { Dataset, DatasetProfile, RecommendedChartSpec } from "./analytics.ts";

export const WORKSPACE_KINDS = [
  "files",
  "chats",
  "projects",
  "insights",
  "reports",
  "analyses",
  "exports",
  "sources",
] as const;

export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number];

export interface DataStoryStructure {
  title: string;
  subtitle: string;
  introduction: string;
  keyFindings: { headline: string; detail: string; evidence: string }[];
  trendsAndPatterns: { title: string; description: string; metric: string }[];
  anomaliesAndRisks: { observation: string; impact: string }[];
  numericalEvidence: { metric: string; value: string; context: string }[];
  conclusions: string;
  recommendations: { action: string; rationale: string; priority: "high" | "medium" | "low" }[];
  recommendedCharts: RecommendedChartSpec[];
  markdown: string;
}

export type AnalysisOrigin = "calculated" | "ai-assisted";

export interface ChatMessageRecord {
  id: string;
  role: "user" | "ai";
  content: string;
  origin?: AnalysisOrigin;
  providerId?: string;
  providerName?: string;
  evidenceUsed?: string[];
  chart?: {
    type: string;
    x: string;
    y: string;
    fileId: string;
    title?: string;
    reason?: string;
  };
  story?: DataStoryStructure;
}

export interface RecordPayload {
  text?: string;
  dataset?: Dataset;
  profile?: DatasetProfile;
  size?: number;
  type?: string;
  path?: string;
  sheetNames?: string[];
  activeSheet?: string;
  fileId?: string;
  projectId?: string;
  description?: string;
  category?: string;
  status?: string;
  origin?: AnalysisOrigin;
  providerId?: string;
  providerName?: string;
  messages?: ChatMessageRecord[];
  chatId?: string;
  content?: string;
  story?: DataStoryStructure;
  chart?: {
    type: string;
    x: string;
    y: string;
    fileId: string;
    title?: string;
    reason?: string;
  };
  fileIds?: string[];
  reportIds?: string[];
  chatIds?: string[];
  analysisIds?: string[];
  format?: string;
  sourceId?: string;
}

export interface WorkRecord {
  id: string;
  user_id: string;
  title: string;
  payload: RecordPayload;
  created_at: string;
  updated_at: string;
}

export type WorkspaceState = Record<WorkspaceKind, WorkRecord[]>;

const DATA_ROOT = path.resolve(process.cwd(), ".data");
const UPLOADS_DIR = path.resolve(DATA_ROOT, "uploads");
const DB_FILE = path.resolve(DATA_ROOT, "workspace.json");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createEmptyState(): WorkspaceState {
  return {
    files: [],
    chats: [],
    projects: [],
    insights: [],
    reports: [],
    analyses: [],
    exports: [],
    sources: [],
  };
}

let cache: WorkspaceState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureDirs(): Promise<void> {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

function resolveConfinedUploadPath(fileId: string): string {
  if (!UUID_RE.test(fileId)) {
    throw new Error("Invalid file identifier.");
  }
  const resolved = path.resolve(UPLOADS_DIR, `${fileId}.bin`);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Resolved file path escaped upload directory.");
  }
  return resolved;
}

export async function loadWorkspaceState(): Promise<WorkspaceState> {
  if (cache) return cache;
  await ensureDirs();
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    const state = createEmptyState();
    for (const kind of WORKSPACE_KINDS) {
      if (Array.isArray(parsed[kind])) {
        state[kind] = parsed[kind] as WorkRecord[];
      }
    }
    cache = state;
    return state;
  } catch {
    cache = createEmptyState();
    return cache;
  }
}

async function persistState(state: WorkspaceState): Promise<void> {
  cache = state;
  writeQueue = writeQueue.then(async () => {
    await ensureDirs();
    const tmp = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state), "utf-8");
    await fs.rename(tmp, DB_FILE);
  });
  await writeQueue;
}

export async function saveWorkspaceRecord(
  kind: WorkspaceKind,
  title: string,
  payload: RecordPayload,
  id?: string,
): Promise<WorkRecord> {
  const state = await loadWorkspaceState();
  const now = new Date().toISOString();
  const recordId = id && id.trim() ? id : crypto.randomUUID();
  const existing = state[kind].find((r) => r.id === recordId);

  const record: WorkRecord = {
    id: recordId,
    user_id: "workspace-user",
    title: title.trim(),
    payload,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  state[kind] = [record, ...state[kind].filter((r) => r.id !== recordId)];
  await persistState(state);
  return record;
}

export async function getWorkspaceRecord(
  kind: WorkspaceKind,
  id: string,
): Promise<WorkRecord | undefined> {
  const state = await loadWorkspaceState();
  return state[kind].find((r) => r.id === id);
}

export async function deleteWorkspaceRecord(kind: WorkspaceKind, id: string): Promise<boolean> {
  const state = await loadWorkspaceState();
  const existed = state[kind].some((r) => r.id === id);
  if (!existed) return false;

  if (kind === "files" && UUID_RE.test(id)) {
    const filePath = resolveConfinedUploadPath(id);
    await fs.unlink(filePath).catch(() => {});
  }

  state[kind] = state[kind].filter((r) => r.id !== id);
  await persistState(state);
  return true;
}

export async function saveUploadedBinary(fileId: string, buffer: Buffer): Promise<string> {
  await ensureDirs();
  const filePath = resolveConfinedUploadPath(fileId);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

export async function readUploadedBinary(fileId: string): Promise<Buffer | null> {
  try {
    const filePath = resolveConfinedUploadPath(fileId);
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

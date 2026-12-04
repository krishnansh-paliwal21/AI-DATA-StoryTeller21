import type {
  AnalysisOrigin,
  DataStory,
  Kind,
  Payload,
  ProviderDescriptor,
  RecommendedChartSpec,
  ServerDatasetProfile,
  WorkRecord,
  WorkspaceData,
} from "./models";
import type { ChatMessage } from "@/components/analyzer/types";

async function parseApiResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const data = (await response.json()) as T & { error?: string };
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    return data;
  }
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `Request failed with status ${response.status}`);
  }
  return text as unknown as T;
}

export async function fetchWorkspace(): Promise<{
  data: WorkspaceData;
  counts: Record<string, number>;
  activeProvider: { id: string; name: string; mode: AnalysisOrigin };
  providers: ProviderDescriptor[];
}> {
  const response = await fetch("/api/workspace");
  return parseApiResponse(response);
}

export async function saveWorkspaceRecordApi(
  kind: Kind,
  title: string,
  payload: Payload,
  id?: string,
): Promise<WorkRecord> {
  const response = await fetch("/api/workspace/records", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, title, payload, ...(id ? { id } : {}) }),
  });
  const data = await parseApiResponse<{ record: WorkRecord }>(response);
  return data.record;
}

export async function deleteWorkspaceRecordApi(kind: Kind, id: string): Promise<void> {
  const response = await fetch(
    `/api/workspace/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
  await parseApiResponse<{ ok: boolean }>(response);
}

export async function uploadDatasetApi(file: File): Promise<{
  record: WorkRecord;
  profile: ServerDatasetProfile | null;
  recommendedCharts: RecommendedChartSpec[];
}> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/datasets/upload", {
    method: "POST",
    body: formData,
  });
  return parseApiResponse(response);
}

export async function cleanDatasetApi(
  fileId: string,
  options: { duplicates: boolean; trim: boolean; emptyRows: boolean },
): Promise<{ record: WorkRecord; profile: ServerDatasetProfile }> {
  const response = await fetch(`/api/datasets/${encodeURIComponent(fileId)}/clean`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  return parseApiResponse(response);
}

export async function analyzeDatasetApi(
  fileId: string,
  provider?: string,
): Promise<{
  content: string;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
  profile: ServerDatasetProfile | null;
  recommendedCharts: RecommendedChartSpec[];
  analysisRecord: WorkRecord;
}> {
  const response = await fetch(`/api/datasets/${encodeURIComponent(fileId)}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(provider ? { provider } : {}),
  });
  return parseApiResponse(response);
}

export async function generateDataStoryApi(
  fileId: string,
  provider?: string,
): Promise<{
  story: DataStory;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
  profile: ServerDatasetProfile | null;
  reportRecord: WorkRecord;
}> {
  const response = await fetch(`/api/datasets/${encodeURIComponent(fileId)}/story`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(provider ? { provider } : {}),
  });
  return parseApiResponse(response);
}

export async function askQuestionApi(params: {
  prompt: string;
  fileId?: string;
  chatId?: string;
  provider?: string;
  mode?: "chat" | "report" | "recommendation";
  history?: ChatMessage[];
}): Promise<{
  content: string;
  origin: AnalysisOrigin;
  providerId: string;
  providerName: string;
  evidenceUsed?: string[];
  chart?: {
    type: string;
    x: string;
    y: string;
    fileId: string;
    title?: string;
    reason?: string;
  };
}> {
  const response = await fetch("/api/chat/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: params.prompt,
      mode: params.mode ?? "chat",
      ...(params.fileId ? { fileId: params.fileId } : {}),
      ...(params.chatId ? { chatId: params.chatId } : {}),
      ...(params.provider ? { provider: params.provider } : {}),
      ...(params.history
        ? {
            history: params.history.slice(-12).map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
            })),
          }
        : {}),
    }),
  });
  return parseApiResponse(response);
}

export async function compareDatasetsApi(
  fileIdA: string,
  fileIdB: string,
): Promise<{
  titleA: string;
  titleB: string;
  origin: AnalysisOrigin;
  comparison: {
    rowsA: number;
    rowsB: number;
    rowChange: number;
    missingA: number;
    missingB: number;
    commonColumns: string[];
    statistics: {
      column: string;
      meanA: number;
      meanB: number;
      sumA: number | null;
      sumB: number | null;
      change: number;
      changePct: number | null;
    }[];
  };
}> {
  const response = await fetch("/api/datasets/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileIdA, fileIdB }),
  });
  return parseApiResponse(response);
}

export type AnalysisOrigin = "calculated" | "ai-assisted";

export type ChatMessage = {
  id: string;
  role: "user" | "ai";
  content: string;
  origin?: AnalysisOrigin | undefined;
  providerId?: string | undefined;
  providerName?: string | undefined;
  evidenceUsed?: string[] | undefined;
  chart?:
    | {
        type: string;
        x: string;
        y: string;
        fileId: string;
        title?: string | undefined;
        reason?: string | undefined;
      }
    | undefined;
  story?:
    | {
        title: string;
        subtitle: string;
        introduction: string;
        keyFindings: { headline: string; detail: string; evidence: string }[];
        trendsAndPatterns: { title: string; description: string; metric: string }[];
        anomaliesAndRisks: { observation: string; impact: string }[];
        numericalEvidence: { metric: string; value: string; context: string }[];
        conclusions: string;
        recommendations: {
          action: string;
          rationale: string;
          priority: "high" | "medium" | "low";
        }[];
        recommendedCharts: {
          id: string;
          title: string;
          type: "bar" | "line" | "area" | "pie" | "scatter";
          x: string;
          y: string;
          reason: string;
        }[];
        markdown: string;
      }
    | undefined;
};

export type UploadedDoc = {
  name: string;
  size: number;
  type: string;
  id?: string;
};

export type Chat = {
  id: string;
  title: string;
  messages: ChatMessage[];
  doc: UploadedDoc | null;
  createdAt?: string;
};

export const ACCEPTED_EXT = ["pdf", "docx", "xlsx", "xls", "csv", "txt"];
export const MAX_SIZE = 20 * 1024 * 1024;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateFile(file: { name: string; size: number }): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ACCEPTED_EXT.includes(ext)) return "Unsupported format. Use CSV, XLSX, XLS, PDF, DOCX or TXT.";
  if (file.size > MAX_SIZE) return "File is too large. Maximum size is 20 MB.";
  if (file.size === 0) return "File is empty.";
  return null;
}

export const uid = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);

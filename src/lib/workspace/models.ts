import { z } from "zod";

export const kinds = [
  "files",
  "chats",
  "projects",
  "insights",
  "reports",
  "analyses",
  "exports",
  "sources",
] as const;

export type Kind = (typeof kinds)[number];

export const cellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const datasetSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.record(cellSchema)),
});
export type Dataset = z.infer<typeof datasetSchema>;

export interface RecommendedChartSpec {
  id: string;
  title: string;
  type: "bar" | "line" | "area" | "pie" | "scatter";
  x: string;
  y: string;
  reason: string;
}

export interface DataStory {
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

export interface ServerDatasetProfile {
  rows: number;
  columns: number;
  duplicates: number;
  missing: number;
  missingPct: number;
  anomalies: number;
  fields: {
    name: string;
    type: "number" | "date" | "text" | "boolean";
    count: number;
    missing: number;
    missingPct: number;
    unique: number;
    min: number | null;
    max: number | null;
    sum: number | null;
    mean: number | null;
    median: number | null;
    stdDev: number | null;
    q1: number | null;
    q3: number | null;
    minDate: string | null;
    maxDate: string | null;
    topValues: { value: string; count: number; percentage: number }[];
    anomalies: { row: number; value: number; zScore: number; method: "z-score" | "iqr" }[];
    inconsistent: number;
  }[];
  correlations: {
    colA: string;
    colB: string;
    r: number;
    strength: "strong" | "moderate" | "weak";
    direction: "positive" | "negative";
    sampleSize: number;
  }[];
  groupBreakdowns: {
    groupColumn: string;
    metricColumn: string;
    groups: { label: string; count: number; sum: number; mean: number; sharePct: number }[];
  }[];
  trends: {
    dateColumn: string;
    metricColumn: string;
    startPeriod: string;
    endPeriod: string;
    startValue: number;
    endValue: number;
    changePct: number | null;
    direction: "upward" | "downward" | "stable";
    peakPeriod: string;
    peakValue: number;
    troughPeriod: string;
    troughValue: number;
  }[];
  recommendedCharts: RecommendedChartSpec[];
}

export const chartRefSchema = z.object({
  type: z.string(),
  x: z.string(),
  y: z.string(),
  fileId: z.string(),
  title: z.string().optional(),
  reason: z.string().optional(),
});

export type AnalysisOrigin = "calculated" | "ai-assisted";

export interface ProviderDescriptor {
  id: string;
  name: string;
  mode: AnalysisOrigin;
  configured: boolean;
  description: string;
}

export const payloadSchema = z.object({
  text: z.string().optional(),
  dataset: datasetSchema.optional(),
  profile: z.any().optional(),
  size: z.number().optional(),
  type: z.string().optional(),
  path: z.string().optional(),
  sheetNames: z.array(z.string()).optional(),
  activeSheet: z.string().optional(),
  fileId: z.string().optional(),
  projectId: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  origin: z.enum(["calculated", "ai-assisted"]).optional(),
  providerId: z.string().optional(),
  providerName: z.string().optional(),
  messages: z
    .array(
      z.object({
        id: z.string(),
        role: z.enum(["user", "ai"]),
        content: z.string(),
        origin: z.enum(["calculated", "ai-assisted"]).optional(),
        providerId: z.string().optional(),
        providerName: z.string().optional(),
        evidenceUsed: z.array(z.string()).optional(),
        chart: chartRefSchema.optional(),
        story: z.any().optional(),
      }),
    )
    .optional(),
  chatId: z.string().optional(),
  content: z.string().optional(),
  story: z.any().optional(),
  chart: chartRefSchema.optional(),
  fileIds: z.array(z.string()).optional(),
  reportIds: z.array(z.string()).optional(),
  chatIds: z.array(z.string()).optional(),
  analysisIds: z.array(z.string()).optional(),
  format: z.string().optional(),
  sourceId: z.string().optional(),
});

export type Payload = Omit<z.infer<typeof payloadSchema>, "profile" | "story"> & {
  profile?: ServerDatasetProfile | undefined;
  story?: DataStory | undefined;
};

export const recordSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string(),
  payload: payloadSchema,
  created_at: z.string(),
  updated_at: z.string(),
});

export type WorkRecord = Omit<z.infer<typeof recordSchema>, "payload"> & {
  payload: Payload;
};

export type WorkspaceData = Record<Kind, WorkRecord[]>;

export const emptyWorkspace = (): WorkspaceData => ({
  files: [],
  chats: [],
  projects: [],
  insights: [],
  reports: [],
  analyses: [],
  exports: [],
  sources: [],
});

export function pageHead(title: string, description: string) {
  const full = `${title} — AI Data Storyteller`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}

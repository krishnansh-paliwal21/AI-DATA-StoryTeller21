import { createContext, useContext, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  emptyWorkspace,
  type AnalysisOrigin,
  type DataStory,
  type Kind,
  type Payload,
  type ProviderDescriptor,
  type RecommendedChartSpec,
  type WorkRecord,
  type WorkspaceData,
} from "@/lib/workspace/models";
import {
  analyzeDatasetApi,
  askQuestionApi,
  cleanDatasetApi,
  deleteWorkspaceRecordApi,
  fetchWorkspace,
  generateDataStoryApi,
  saveWorkspaceRecordApi,
  uploadDatasetApi,
} from "@/lib/workspace/api";
import { downloadBlob } from "@/lib/workspace/exports";
import type { ChatMessage } from "@/components/analyzer/types";

type AskResult = {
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
};

type WorkspaceContextValue = {
  data: WorkspaceData;
  counts: Record<string, number>;
  activeProvider: { id: string; name: string; mode: AnalysisOrigin };
  providers: ProviderDescriptor[];
  user: { id: string; email: string } | null;
  loading: boolean;
  error: string | null;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
  activeChat: string;
  setActiveChat: (id: string) => void;
  selectedFile: string;
  setSelectedFile: (id: string) => void;
  save: (kind: Kind, title: string, payload: Payload, id?: string) => Promise<WorkRecord>;
  remove: (kind: Kind, id: string) => Promise<void>;
  upload: (file: File) => Promise<WorkRecord>;
  cleanFile: (
    fileId: string,
    options: { duplicates: boolean; trim: boolean; emptyRows: boolean },
  ) => Promise<WorkRecord>;
  download: (file: WorkRecord) => Promise<void>;
  analyzeFile: (fileId: string) => Promise<{
    content: string;
    origin: AnalysisOrigin;
    providerId: string;
    providerName: string;
    recommendedCharts: RecommendedChartSpec[];
  }>;
  generateStory: (fileId: string) => Promise<{
    story: DataStory;
    origin: AnalysisOrigin;
    providerId: string;
    providerName: string;
    reportRecord: WorkRecord;
  }>;
  ask: (
    prompt: string,
    fileId?: string,
    chatId?: string,
    mode?: "chat" | "report" | "recommendation",
    history?: ChatMessage[],
  ) => Promise<string>;
  askDetailed: (params: {
    prompt: string;
    fileId?: string;
    chatId?: string;
    mode?: "chat" | "report" | "recommendation";
    history?: ChatMessage[];
  }) => Promise<AskResult>;
  refresh: () => void;
};

const DEFAULT_PROVIDER = {
  id: "local-calculated",
  name: "Built-in Statistical Engine",
  mode: "calculated" as const,
};

const Context = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [authOpen, setAuthOpen] = useState(false);
  const [activeChat, setActiveChat] = useState("");
  const [selectedFile, setSelectedFile] = useState("");
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["workspace"],
    queryFn: fetchWorkspace,
    retry: 1,
    staleTime: 10_000,
  });

  const data = query.data?.data ?? emptyWorkspace();
  const counts = query.data?.counts ?? {};
  const activeProvider = query.data?.activeProvider ?? DEFAULT_PROVIDER;
  const providers = query.data?.providers ?? [];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["workspace"] });
  };

  const upsertCache = (kind: Kind, record: WorkRecord) => {
    queryClient.setQueryData<Awaited<ReturnType<typeof fetchWorkspace>>>(["workspace"], (old) => {
      const base = old ?? {
        data: emptyWorkspace(),
        counts: {},
        activeProvider,
        providers,
      };
      const existing = base.data[kind];
      const nextList = [record, ...existing.filter((r) => r.id !== record.id)];
      return {
        ...base,
        data: { ...base.data, [kind]: nextList },
        counts: { ...base.counts, [kind]: nextList.length },
      };
    });
  };

  const removeFromCache = (kind: Kind, id: string) => {
    queryClient.setQueryData<Awaited<ReturnType<typeof fetchWorkspace>>>(["workspace"], (old) => {
      if (!old) return old;
      const nextList = old.data[kind].filter((r) => r.id !== id);
      return {
        ...old,
        data: { ...old.data, [kind]: nextList },
        counts: { ...old.counts, [kind]: nextList.length },
      };
    });
  };

  const save = async (kind: Kind, title: string, payload: Payload, id?: string) => {
    const record = await saveWorkspaceRecordApi(kind, title, payload, id);
    upsertCache(kind, record);
    return record;
  };

  const remove = async (kind: Kind, id: string) => {
    await deleteWorkspaceRecordApi(kind, id);
    removeFromCache(kind, id);
    if (kind === "chats" && activeChat === id) setActiveChat("");
    if (kind === "files" && selectedFile === id) setSelectedFile("");
  };

  const upload = async (file: File) => {
    const result = await uploadDatasetApi(file);
    upsertCache("files", result.record);
    setSelectedFile(result.record.id);
    return result.record;
  };

  const cleanFile = async (
    fileId: string,
    options: { duplicates: boolean; trim: boolean; emptyRows: boolean },
  ) => {
    const result = await cleanDatasetApi(fileId, options);
    upsertCache("files", result.record);
    return result.record;
  };

  const download = async (file: WorkRecord) => {
    const url = file.payload.path || `/api/datasets/${encodeURIComponent(file.id)}/download`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("Could not download the original file.");
    }
    const blob = await response.blob();
    downloadBlob(blob, file.title);
  };

  const analyzeFile = async (fileId: string) => {
    const result = await analyzeDatasetApi(fileId);
    upsertCache("analyses", result.analysisRecord);
    return {
      content: result.content,
      origin: result.origin,
      providerId: result.providerId,
      providerName: result.providerName,
      recommendedCharts: result.recommendedCharts,
    };
  };

  const generateStory = async (fileId: string) => {
    const result = await generateDataStoryApi(fileId);
    upsertCache("reports", result.reportRecord);
    refresh();
    return {
      story: result.story,
      origin: result.origin,
      providerId: result.providerId,
      providerName: result.providerName,
      reportRecord: result.reportRecord,
    };
  };

  const askDetailed = async (params: {
    prompt: string;
    fileId?: string;
    chatId?: string;
    mode?: "chat" | "report" | "recommendation";
    history?: ChatMessage[];
  }): Promise<AskResult> => {
    const result = await askQuestionApi(params);
    refresh();
    return result;
  };

  const ask = async (
    prompt: string,
    fileId?: string,
    chatId?: string,
    mode: "chat" | "report" | "recommendation" = "chat",
    history?: ChatMessage[],
  ) => {
    const result = await askDetailed({
      prompt,
      mode,
      ...(fileId ? { fileId } : {}),
      ...(chatId ? { chatId } : {}),
      ...(history ? { history } : {}),
    });
    return result.content;
  };

  return (
    <Context.Provider
      value={{
        data,
        counts,
        activeProvider,
        providers,
        user: { id: "workspace-user", email: "workspace@local" },
        loading: query.isLoading,
        error: query.error instanceof Error ? query.error.message : null,
        authOpen,
        setAuthOpen,
        activeChat,
        setActiveChat,
        selectedFile,
        setSelectedFile,
        save,
        remove,
        upload,
        cleanFile,
        download,
        analyzeFile,
        generateStory,
        ask,
        askDetailed,
        refresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("Workspace provider is missing");
  return context;
}

export async function action(task: () => Promise<unknown>, success?: string) {
  try {
    await task();
    if (success) toast.success(success);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "This action could not complete.");
  }
}

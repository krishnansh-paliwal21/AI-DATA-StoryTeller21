import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BarChart3, BookOpen, Sparkles } from "lucide-react";
import { toast } from "sonner";
import logoIcon from "@/assets/logo-icon.png.asset.json";
import { Button } from "@/components/ui/button";
import { DocumentUpload, UploadedFileCard } from "@/components/analyzer/DocumentUpload";
import { MessageInput } from "@/components/analyzer/MessageInput";
import { ChatWindow } from "@/components/analyzer/ChatWindow";
import { uid, type ChatMessage, type UploadedDoc } from "@/components/analyzer/types";
import { useWorkspace } from "@/components/workspace/WorkspaceProvider";

const TOOLS = [
  {
    title: "Upload a Dataset",
    desc: "Upload a CSV, Excel (XLSX/XLS), PDF, DOCX, or TXT file up to 20 MB for instant backend profiling.",
    action: "upload" as const,
    cta: "Upload now",
  },
  {
    title: "Generate AI Data Story",
    desc: "Create a structured narrative with executive overview, key findings, numerical evidence, and charts.",
    action: "story" as const,
    cta: "Build story",
  },
  {
    title: "Find Trends & Anomalies",
    desc: "Spot shifts over time, variable correlations, and statistical outliers backed by real numbers.",
    action: "analyze" as const,
    cta: "Analyze now",
  },
  {
    title: "Build a Comparison Table",
    desc: "Ask natural-language questions and turn raw figures into clear markdown tables and visuals.",
    action: "prompt" as const,
    prompt:
      "Create a clear comparison table of the main metrics, segment breakdowns, and standout observations in this dataset.",
    cta: "Try it",
  },
];

export function HomePage({
  initialChatId = "",
  initialFileId = "",
}: {
  initialChatId?: string;
  initialFileId?: string;
}) {
  const w = useWorkspace();
  const [loading, setLoading] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { setActiveChat, setSelectedFile } = w;

  useEffect(() => {
    if (initialChatId) {
      setActiveChat(initialChatId);
    }
  }, [initialChatId, setActiveChat]);

  useEffect(() => {
    if (initialFileId) {
      setSelectedFile(initialFileId);
    }
  }, [initialFileId, setSelectedFile]);

  const activeChatRecord = w.activeChat
    ? w.data.chats.find((c) => c.id === w.activeChat)
    : undefined;

  const activeFileId = activeChatRecord?.payload.fileId || w.selectedFile || "";
  const activeFileRecord = activeFileId
    ? w.data.files.find((f) => f.id === activeFileId)
    : undefined;

  const activeDoc: UploadedDoc | null = activeFileRecord
    ? {
        id: activeFileRecord.id,
        name: activeFileRecord.title,
        size: activeFileRecord.payload.size ?? 0,
        type: activeFileRecord.payload.type ?? "csv",
      }
    : null;

  const messages: ChatMessage[] = activeChatRecord
    ? (activeChatRecord.payload.messages ?? [])
    : localMessages;

  const persistMessages = async (
    nextMessages: ChatMessage[],
    titleFallback: string,
    fileId?: string,
  ): Promise<string> => {
    const existingId = activeChatRecord?.id;
    const title = activeChatRecord?.title || titleFallback.slice(0, 48);
    const saved = await w.save(
      "chats",
      title,
      {
        messages: nextMessages,
        ...(fileId ? { fileId } : activeFileId ? { fileId: activeFileId } : {}),
      },
      existingId,
    );
    w.setActiveChat(saved.id);
    setLocalMessages([]);
    return saved.id;
  };

  const handleUploaded = async (doc: UploadedDoc) => {
    if (doc.id) {
      w.setSelectedFile(doc.id);
      if (activeChatRecord) {
        await w.save(
          "chats",
          activeChatRecord.title,
          { ...activeChatRecord.payload, fileId: doc.id },
          activeChatRecord.id,
        );
      }
    }
    setErrorBanner(null);
    toast.success(`${doc.name} parsed and ready for AI analysis`);
  };

  const removeDoc = async () => {
    w.setSelectedFile("");
    if (activeChatRecord) {
      const nextPayload = { ...activeChatRecord.payload };
      delete nextPayload.fileId;
      await w.save("chats", activeChatRecord.title, nextPayload, activeChatRecord.id);
    }
  };

  const sendQuestion = async (text: string) => {
    if (loading) return;
    setErrorBanner(null);
    const userMsg: ChatMessage = { id: uid(), role: "user", content: text };
    const nextWithUser = [...messages, userMsg];
    setLocalMessages(nextWithUser);
    setLoading(true);

    let chatId = activeChatRecord?.id;
    try {
      chatId = await persistMessages(nextWithUser, text, activeFileId || undefined);
      const response = await w.askDetailed({
        prompt: text,
        ...(activeFileId ? { fileId: activeFileId } : {}),
        chatId,
        mode: "chat",
        history: messages,
      });

      const aiMsg: ChatMessage = {
        id: uid(),
        role: "ai",
        content: response.content,
        origin: response.origin,
        providerId: response.providerId,
        providerName: response.providerName,
        ...(response.evidenceUsed ? { evidenceUsed: response.evidenceUsed } : {}),
        ...(response.chart ? { chart: response.chart } : {}),
      };
      await persistMessages([...nextWithUser, aiMsg], text, activeFileId || undefined);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to analyze your question.";
      setErrorBanner(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const runFullAnalysis = async () => {
    if (!activeFileRecord) {
      setShowUpload(true);
      toast("Upload a dataset first to run a full statistical analysis.");
      return;
    }
    if (loading) return;
    setErrorBanner(null);
    const promptLabel = `Run a complete statistical analysis of ${activeFileRecord.title}`;
    const userMsg: ChatMessage = { id: uid(), role: "user", content: promptLabel };
    const nextWithUser = [...messages, userMsg];
    setLocalMessages(nextWithUser);
    setLoading(true);

    try {
      await persistMessages(nextWithUser, `Analysis · ${activeFileRecord.title}`, activeFileRecord.id);
      const result = await w.analyzeFile(activeFileRecord.id);
      const firstChart = result.recommendedCharts[0];
      const aiMsg: ChatMessage = {
        id: uid(),
        role: "ai",
        content: result.content,
        origin: result.origin,
        providerId: result.providerId,
        providerName: result.providerName,
        ...(firstChart
          ? {
              chart: {
                type: firstChart.type,
                x: firstChart.x,
                y: firstChart.y,
                fileId: activeFileRecord.id,
                title: firstChart.title,
                reason: firstChart.reason,
              },
            }
          : {}),
      };
      await persistMessages(
        [...nextWithUser, aiMsg],
        `Analysis · ${activeFileRecord.title}`,
        activeFileRecord.id,
      );
      toast.success("Statistical analysis complete");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Dataset analysis failed.";
      setErrorBanner(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const runDataStory = async () => {
    if (!activeFileRecord) {
      setShowUpload(true);
      toast("Upload a CSV or Excel dataset first to generate a Data Story.");
      return;
    }
    if (loading) return;
    setErrorBanner(null);
    const promptLabel = `Generate a structured Data Story for ${activeFileRecord.title}`;
    const userMsg: ChatMessage = { id: uid(), role: "user", content: promptLabel };
    const nextWithUser = [...messages, userMsg];
    setLocalMessages(nextWithUser);
    setLoading(true);

    try {
      await persistMessages(nextWithUser, `Data Story · ${activeFileRecord.title}`, activeFileRecord.id);
      const result = await w.generateStory(activeFileRecord.id);
      const firstChart = result.story.recommendedCharts[0];
      const aiMsg: ChatMessage = {
        id: uid(),
        role: "ai",
        content: result.story.markdown,
        story: result.story,
        origin: result.origin,
        providerId: result.providerId,
        providerName: result.providerName,
        ...(firstChart
          ? {
              chart: {
                type: firstChart.type,
                x: firstChart.x,
                y: firstChart.y,
                fileId: activeFileRecord.id,
                title: firstChart.title,
                reason: firstChart.reason,
              },
            }
          : {}),
      };
      await persistMessages([...nextWithUser, aiMsg], result.story.title, activeFileRecord.id);
      toast.success("Data Story generated and saved to Reports");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Data Story generation failed.";
      setErrorBanner(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const regenerate = async () => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser || loading) return;
    const trimmed =
      messages[messages.length - 1]?.role === "ai" ? messages.slice(0, -1) : messages;
    setLoading(true);
    setErrorBanner(null);
    try {
      const response = await w.askDetailed({
        prompt: lastUser.content,
        ...(activeFileId ? { fileId: activeFileId } : {}),
        ...(activeChatRecord?.id ? { chatId: activeChatRecord.id } : {}),
        mode: "chat",
        history: trimmed.slice(0, -1),
      });
      const aiMsg: ChatMessage = {
        id: uid(),
        role: "ai",
        content: response.content,
        origin: response.origin,
        providerId: response.providerId,
        providerName: response.providerName,
        ...(response.evidenceUsed ? { evidenceUsed: response.evidenceUsed } : {}),
        ...(response.chart ? { chart: response.chart } : {}),
      };
      await persistMessages([...trimmed, aiMsg], lastUser.content, activeFileId || undefined);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Could not regenerate response.";
      setErrorBanner(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const openUpload = () => {
    setShowUpload(true);
    setUploadKey((k) => k + 1);
  };

  const datasetMeta = activeFileRecord?.payload.dataset
    ? `${activeFileRecord.payload.dataset.rows.length.toLocaleString()} rows · ${activeFileRecord.payload.dataset.columns.length} cols`
    : undefined;

  const inputBar = (
    <MessageInput
      onSend={(t) => void sendQuestion(t)}
      loading={loading}
      onAttach={openUpload}
      onGenerateStory={() => void runDataStory()}
      onRunAnalysis={() => void runFullAnalysis()}
      onRecommendCharts={() =>
        void sendQuestion(
          "Recommend the best charts for this dataset and explain which exact columns to plot.",
        )
      }
      hasDataset={Boolean(activeFileRecord)}
    />
  );

  const hasMessages = messages.length > 0;

  if (hasMessages) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div data-chat-scroll className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
          <div className="mx-auto max-w-4xl space-y-5">
            {activeDoc && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <UploadedFileCard
                    doc={activeDoc}
                    meta={datasetMeta}
                    onRemove={() => void removeDoc()}
                    onReplace={openUpload}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={loading} onClick={() => void runDataStory()}>
                    <BookOpen className="size-3.5" /> Data Story
                  </Button>
                  {activeFileRecord?.payload.dataset && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/visualizer" search={{ file: activeFileRecord.id }}>
                        <BarChart3 className="size-3.5" /> Visualize
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            )}
            {showUpload && !activeDoc && (
              <div className="flex justify-center">
                <DocumentUpload
                  key={`chat-upload-${uploadKey}`}
                  doc={activeDoc}
                  onUploaded={(d) => {
                    void handleUploaded(d);
                    setShowUpload(false);
                  }}
                  onRemove={() => void removeDoc()}
                />
              </div>
            )}
            {errorBanner && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {errorBanner}
              </div>
            )}
            <ChatWindow messages={messages} loading={loading} onRegenerate={() => void regenerate()} />
          </div>
        </div>
        <div className="mx-auto w-full max-w-4xl px-3 pb-4 md:px-6">{inputBar}</div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 pb-10 md:px-10">
      <div className="mx-auto flex max-w-4xl flex-col items-center pt-6 md:pt-10">
        <img
          src={logoIcon.url}
          alt="AI Data Storyteller"
          className="logo-mark rise-in float-y size-20 object-contain md:size-24"
        />
        <h2
          className="rise-in mt-8 text-center font-display text-3xl font-medium md:text-4xl"
          style={{ animationDelay: "80ms" }}
        >
          Welcome Back <span className="text-gradient-accent text-shimmer">✨</span>
        </h2>
        <p
          className="rise-in mt-3 text-center font-display text-3xl font-medium md:text-5xl"
          style={{ animationDelay: "160ms" }}
        >
          What Can I Help You Analyze Today?
        </p>

        <div className="rise-in mt-10 w-full" style={{ animationDelay: "240ms" }}>
          {inputBar}
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="mt-4 w-full rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {errorBanner}
          </div>
        )}

        {(showUpload || activeDoc) && (
          <div className="rise-in mt-4 flex w-full flex-col items-center gap-3">
            <DocumentUpload
              key={`home-upload-${uploadKey}`}
              doc={activeDoc}
              onUploaded={(d) => void handleUploaded(d)}
              onRemove={() => void removeDoc()}
            />
            {activeFileRecord && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" disabled={loading} onClick={() => void runDataStory()}>
                  <BookOpen className="size-4" /> Generate AI Data Story
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading}
                  onClick={() => void runFullAnalysis()}
                >
                  <Sparkles className="size-4" /> Full AI Analysis
                </Button>
                {activeFileRecord.payload.dataset && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/visualizer" search={{ file: activeFileRecord.id }}>
                      <BarChart3 className="size-4" /> Open Visualizer
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {w.data.files.length > 0 && !activeDoc && (
          <div className="mt-5 flex w-full flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
            <span>Recent datasets:</span>
            {w.data.files.slice(0, 4).map((file) => (
              <Button
                key={file.id}
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => w.setSelectedFile(file.id)}
              >
                {file.title}
              </Button>
            ))}
          </div>
        )}

        <h3
          className="rise-in mt-14 w-full font-display text-2xl font-medium text-foreground/80 md:text-3xl"
          style={{ animationDelay: "320ms" }}
        >
          Kickstart Your Analysis with These Tools
        </h3>
        <div className="mt-6 grid w-full gap-4 md:grid-cols-2">
          {TOOLS.map((t, i) => (
            <button
              key={t.title}
              type="button"
              disabled={loading}
              onClick={() => {
                if (t.action === "upload") openUpload();
                else if (t.action === "story") void runDataStory();
                else if (t.action === "analyze") void runFullAnalysis();
                else if (t.prompt) void sendQuestion(t.prompt);
              }}
              className="tool-card rise-in glass rounded-3xl border border-border bg-surface p-6 text-left disabled:opacity-60"
              style={{ animationDelay: `${400 + i * 80}ms` }}
            >
              <div className="text-lg font-medium">{t.title}</div>
              <p className="mt-2 text-sm text-muted-foreground">{t.desc}</p>
              <div className="mt-5 flex items-center gap-1.5 border-t border-border pt-4 text-sm">
                {t.cta} <ArrowRight className="size-3.5" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

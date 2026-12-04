import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { ChartPreview } from "@/components/workspace/ChartPreview";
import { DataStoryView } from "@/components/workspace/DataStoryView";
import { useWorkspace, action } from "@/components/workspace/WorkspaceProvider";
import type { ChatMessage } from "./types";

function Action({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onClick}
          aria-label={label}
          className={cn(
            "grid size-7 place-items-center rounded-md text-subtle hover:bg-hover hover:text-foreground",
            active && "text-primary",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function AIResponse({
  msg,
  onRegenerate,
  isLast,
}: {
  msg: ChatMessage;
  onRegenerate: () => void;
  isLast: boolean;
}) {
  const w = useWorkspace();
  const [copied, setCopied] = useState(false);
  const [fb, setFb] = useState<"up" | "down" | null>(null);

  const chartFile = msg.chart?.fileId
    ? w.data.files.find((f) => f.id === msg.chart?.fileId)
    : undefined;
  const storyFile = msg.story
    ? w.data.files.find((f) => f.id === (msg.chart?.fileId || w.selectedFile))
    : undefined;

  const isCalculated = (msg.origin ?? "calculated") === "calculated";

  return (
    <div className="rise-in flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-gradient-accent">
        <Sparkles className="size-3.5 text-primary-foreground" />
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="rounded-xl glass border border-border bg-surface px-4 py-3.5">
          {!msg.story && (
            <div className="mb-2 flex flex-wrap items-center gap-2 border-b border-border/60 pb-2 text-[11px]">
              <span
                className={`rounded border px-1.5 py-0.5 font-medium ${
                  isCalculated
                    ? "border-primary/35 bg-primary/10 text-primary"
                    : "border-border-strong bg-elevated text-foreground"
                }`}
              >
                {isCalculated ? "Calculated Findings" : "AI-Assisted Explanation"}
              </span>
              {msg.providerName && <span className="text-subtle">{msg.providerName}</span>}
              {msg.evidenceUsed && msg.evidenceUsed.length > 0 && (
                <span className="text-subtle">· Evidence: {msg.evidenceUsed.join(", ")}</span>
              )}
            </div>
          )}
          {msg.story ? (
            <DataStoryView
              story={msg.story}
              dataset={storyFile?.payload.dataset}
              fileId={storyFile?.id}
              origin={msg.origin}
              providerName={msg.providerName}
            />
          ) : (
            <Markdown content={msg.content} />
          )}
        </div>

        {!msg.story && msg.chart && chartFile?.payload.dataset && (
          <div className="rounded-xl glass border border-border bg-background/85 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-primary">
                  Calculated Visualization
                </div>
                <div className="font-display text-sm font-semibold text-foreground">
                  {msg.chart.title ?? `${msg.chart.y} by ${msg.chart.x}`}
                </div>
                {msg.chart.reason && (
                  <p className="text-xs text-muted-foreground">{msg.chart.reason}</p>
                )}
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/visualizer" search={{ file: chartFile.id }}>
                  Customize <ArrowUpRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <ChartPreview
              dataset={chartFile.payload.dataset}
              type={msg.chart.type}
              x={msg.chart.x}
              y={msg.chart.y}
            />
          </div>
        )}

        <div className="mt-1 flex gap-0.5">
          <Action
            label={copied ? "Copied" : "Copy"}
            onClick={() => {
              navigator.clipboard?.writeText(msg.content).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </Action>
          <Action
            label="Save insight"
            onClick={() =>
              void action(
                () =>
                  w.save("insights", msg.story?.title || msg.content.slice(0, 60), {
                    content: msg.content,
                    category: msg.story ? "story" : "insight",
                    ...(msg.origin ? { origin: msg.origin } : {}),
                    ...(msg.providerName ? { providerName: msg.providerName } : {}),
                    ...(msg.chart ? { chart: msg.chart, fileId: msg.chart.fileId } : {}),
                  }),
                "Saved to Insights",
              )
            }
          >
            <Bookmark className="size-3.5" />
          </Action>
          {isLast && (
            <Action label="Regenerate" onClick={onRegenerate}>
              <RotateCcw className="size-3.5" />
            </Action>
          )}
          <Action
            label="Good response"
            active={fb === "up"}
            onClick={() => setFb(fb === "up" ? null : "up")}
          >
            <ThumbsUp className="size-3.5" />
          </Action>
          <Action
            label="Bad response"
            active={fb === "down"}
            onClick={() => setFb(fb === "down" ? null : "down")}
          >
            <ThumbsDown className="size-3.5" />
          </Action>
        </div>
      </div>
    </div>
  );
}

export function ChatWindow({
  messages,
  loading,
  onRegenerate,
}: {
  messages: ChatMessage[];
  loading: boolean;
  onRegenerate: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    const scroller = el?.closest<HTMLElement>("[data-chat-scroll]");
    if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  }, [messages.length, loading]);
  const lastAi = [...messages].reverse().find((m) => m.role === "ai")?.id;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="rise-in flex justify-end">
            <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-primary/25 bg-primary/15 px-4 py-2.5 text-sm">
              {m.content}
            </div>
          </div>
        ) : (
          <AIResponse
            key={m.id}
            msg={m}
            isLast={m.id === lastAi && !loading}
            onRegenerate={onRegenerate}
          />
        ),
      )}
      {loading && (
        <div className="flex gap-3">
          <span className="grid size-7 place-items-center rounded-lg bg-gradient-accent">
            <Sparkles className="size-3.5 text-primary-foreground" />
          </span>
          <div className="flex items-center gap-2 rounded-xl glass border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              {[0, 150, 300].map((d) => (
                <span
                  key={d}
                  className="size-1.5 animate-bounce rounded-full bg-primary"
                  style={{ animationDelay: `${d}ms` }}
                />
              ))}
            </span>
            <span>Computing dataset insights…</span>
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

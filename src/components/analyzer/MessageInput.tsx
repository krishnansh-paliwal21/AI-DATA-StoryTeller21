import { useRef, useState } from "react";
import {
  ArrowUp,
  BarChart3,
  BookOpen,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Search,
  Sparkles,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function MessageInput({
  onSend,
  loading,
  onAttach,
  onGenerateStory,
  onRunAnalysis,
  onRecommendCharts,
  hasDataset = false,
}: {
  onSend: (t: string) => void;
  loading: boolean;
  onAttach: () => void;
  onGenerateStory?: () => void;
  onRunAnalysis?: () => void;
  onRecommendCharts?: () => void;
  hasDataset?: boolean;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = value.trim().length > 0 && !loading;

  const send = () => {
    if (!canSend) return;
    onSend(value.trim());
    setValue("");
    if (ref.current) ref.current.style.height = "auto";
  };

  const chip =
    "flex h-10 items-center gap-2 rounded-xl border border-border bg-elevated px-3.5 text-sm text-foreground/90 transition hover:border-primary/40 hover:bg-hover disabled:opacity-50";

  return (
    <div className="glass w-full rounded-3xl border border-border bg-surface p-3 shadow-2xl transition-colors focus-within:border-primary/40 focus-within:shadow-glow">
      <textarea
        ref={ref}
        rows={2}
        value={value}
        placeholder={
          hasDataset
            ? "Ask a question about your uploaded dataset..."
            : "Upload a CSV or Excel dataset, or ask anything..."
        }
        onChange={(e) => {
          setValue(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        className="max-h-40 w-full resize-none bg-transparent px-2 pt-1 text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            if (onRunAnalysis && hasDataset) {
              onRunAnalysis();
            } else {
              setValue("What are the key trends, patterns, and anomalies in this dataset?");
              ref.current?.focus();
            }
          }}
          className={chip}
        >
          <Search className="size-4" />
          <span className="hidden sm:inline">{hasDataset ? "Analyze Data" : "Explore"}</span>
        </button>
        <button type="button" onClick={onAttach} disabled={loading} className={chip}>
          <Paperclip className="size-4" />
          <span className="hidden sm:inline">Upload File</span>
        </button>
        {onGenerateStory && hasDataset && (
          <button
            type="button"
            onClick={onGenerateStory}
            disabled={loading}
            className="flex h-10 items-center gap-2 rounded-xl border border-primary/35 bg-primary/15 px-3.5 text-sm font-medium text-primary transition hover:bg-primary/25 disabled:opacity-50"
          >
            <BookOpen className="size-4" />
            <span className="hidden sm:inline">Generate Story</span>
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="More analysis actions"
              className="grid size-10 place-items-center rounded-full border border-border bg-elevated text-foreground/80 hover:bg-hover"
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem
              disabled={!hasDataset || loading}
              onClick={() => onGenerateStory?.()}
            >
              <BookOpen className="size-4" /> Generate Structured Data Story
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!hasDataset || loading}
              onClick={() => onRunAnalysis?.()}
            >
              <Sparkles className="size-4" /> Full Statistical AI Analysis
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!hasDataset || loading}
              onClick={() => onRecommendCharts?.()}
            >
              <BarChart3 className="size-4" /> Recommend Charts
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={send}
                disabled={!canSend}
                aria-label="Send message"
                className="grid size-10 place-items-center rounded-full bg-foreground text-background transition hover:scale-105 disabled:opacity-60 disabled:hover:scale-100"
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            </TooltipTrigger>
            <TooltipContent>Send question</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

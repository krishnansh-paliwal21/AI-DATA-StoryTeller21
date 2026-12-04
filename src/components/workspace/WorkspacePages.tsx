import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  Database,
  Download,
  FileChartColumn,
  FileText,
  FolderPlus,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Page,
  Empty,
  DatasetPicker,
  SearchBox,
  Stat,
  RecordActions,
  EditDialog,
  dateLabel,
} from "./Common";
import { useWorkspace, action } from "./WorkspaceProvider";
import { ChartPreview } from "./ChartPreview";
import { DataStoryView } from "./DataStoryView";
import { Markdown } from "@/components/analyzer/Markdown";
import { downloadBlob, reportPDF } from "@/lib/workspace/exports";
import type { WorkRecord } from "@/lib/workspace/models";

export function OverviewPage() {
  const w = useWorkspace();
  const navigate = useNavigate();

  return (
    <Page
      title="Overview"
      subtitle="Live summary of your uploaded datasets, data stories, insights, and active Q&A sessions."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/files">
              <Plus /> Upload dataset
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/reports">
              <BookOpen /> New Data Story
            </Link>
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Uploaded Datasets" value={w.data.files.length} note="CSV, Excel & documents" />
        <Stat label="AI Data Stories" value={w.data.reports.length} note="Structured reports" />
        <Stat label="Saved Insights" value={w.data.insights.length} note="Charts & findings" />
        <Stat label="Q&A Sessions" value={w.data.chats.length} note="Persistent conversations" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg">Recent Datasets</h2>
            <Button asChild variant="link" size="sm" className="px-0">
              <Link to="/files">
                View all <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {w.data.files.length === 0 ? (
            <Empty
              title="No datasets yet"
              description="Upload a CSV or Excel file to start analyzing your data."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/files">Upload file</Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {w.data.files.slice(0, 5).map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{file.title}</div>
                    <div className="text-xs text-subtle">
                      {file.payload.dataset
                        ? `${file.payload.dataset.rows.length.toLocaleString()} rows · ${file.payload.dataset.columns.length} cols`
                        : file.payload.type?.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        w.setSelectedFile(file.id);
                        void navigate({ to: "/", search: { file: file.id } });
                      }}
                    >
                      Ask AI
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        w.setSelectedFile(file.id);
                        void navigate({ to: "/reports", search: { file: file.id } });
                      }}
                    >
                      Story
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg">Recent AI Data Stories</h2>
            <Button asChild variant="link" size="sm" className="px-0">
              <Link to="/reports">
                Open builder <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {w.data.reports.length === 0 ? (
            <Empty
              title="No data stories yet"
              description="Generate a structured narrative with numerical evidence and charts from any dataset."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/reports">Create Data Story</Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {w.data.reports.slice(0, 5).map((report) => (
                <div
                  key={report.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{report.title}</div>
                    <div className="text-xs text-subtle">{dateLabel(report.created_at)}</div>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/reports" search={{ report: report.id }}>
                      Read
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}

export function ReportsPage({
  initialFile = "",
  initialReport = "",
}: {
  initialFile?: string;
  initialReport?: string;
}) {
  const w = useWorkspace();
  const [fileId, setFileId] = useState(initialFile || w.selectedFile || "");
  const [activeReportId, setActiveReportId] = useState(initialReport);
  const [busy, setBusy] = useState(false);
  const storyContainerRef = useRef<HTMLDivElement>(null);

  const selectedFile =
    w.data.files.find((f) => f.id === (fileId || w.selectedFile)) ?? w.data.files[0];
  const activeReport =
    w.data.reports.find((r) => r.id === activeReportId) ?? w.data.reports[0];
  const reportFile = activeReport?.payload.fileId
    ? w.data.files.find((f) => f.id === activeReport.payload.fileId)
    : undefined;

  const generate = async () => {
    if (!selectedFile) {
      toast.error("Upload a dataset first in My Files.");
      return;
    }
    setBusy(true);
    try {
      const result = await w.generateStory(selectedFile.id);
      setActiveReportId(result.reportRecord.id);
      toast.success("Structured AI Data Story generated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not generate Data Story.");
    } finally {
      setBusy(false);
    }
  };

  const exportMarkdown = async () => {
    if (!activeReport) return;
    const md = activeReport.payload.story?.markdown ?? activeReport.payload.content ?? "";
    downloadBlob(
      new Blob([md], { type: "text/markdown;charset=utf-8" }),
      `${activeReport.title.replace(/[^a-zA-Z0-9._-]+/g, "_")}.md`,
    );
    await w.save("exports", activeReport.title, {
      format: "Markdown",
      ...(activeReport.payload.fileId ? { fileId: activeReport.payload.fileId } : {}),
    });
    toast.success("Markdown exported");
  };

  const exportPdf = async () => {
    if (!activeReport) return;
    const md = activeReport.payload.story?.markdown ?? activeReport.payload.content ?? "";
    const chartEl = storyContainerRef.current?.querySelector<HTMLElement>("[data-chart]") ?? null;
    const blob = await reportPDF(activeReport.title, md, chartEl);
    downloadBlob(blob, `${activeReport.title.replace(/[^a-zA-Z0-9._-]+/g, "_")}.pdf`);
    await w.save("exports", activeReport.title, {
      format: "PDF",
      ...(activeReport.payload.fileId ? { fileId: activeReport.payload.fileId } : {}),
    });
    toast.success("PDF report exported");
  };

  return (
    <Page
      title="AI Data Stories & Reports"
      subtitle="Automatically turn your dataset statistics, trends, and anomalies into structured narratives with supporting charts."
      actions={
        <Button onClick={() => void generate()} disabled={busy || !selectedFile}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Generating Story…" : "Generate Data Story"}
        </Button>
      }
    >
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-border bg-surface p-4">
        <div className="min-w-[240px] flex-1">
          <DatasetPicker value={selectedFile?.id ?? ""} onChange={setFileId} />
        </div>
        {!w.data.files.length && (
          <Button asChild variant="outline">
            <Link to="/files">Upload CSV or Excel</Link>
          </Button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-subtle">
            Saved Stories ({w.data.reports.length})
          </div>
          {w.data.reports.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-4 text-xs text-muted-foreground">
              Select a dataset above and click <strong>Generate Data Story</strong> to build your
              first report.
            </div>
          ) : (
            w.data.reports.map((report) => (
              <div
                key={report.id}
                className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition ${
                  activeReport?.id === report.id
                    ? "border-primary/50 bg-primary/10"
                    : "border-border bg-surface hover:bg-hover"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveReportId(report.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-sm font-medium text-foreground">{report.title}</div>
                  <div className="mt-0.5 text-xs text-subtle">{dateLabel(report.created_at)}</div>
                </button>
                <RecordActions record={report} kind="reports" />
              </div>
            ))
          )}
        </aside>

        <div className="min-w-0 space-y-4">
          {activeReport ? (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => void exportMarkdown()}>
                  <Download className="size-3.5" /> Export Markdown
                </Button>
                <Button size="sm" onClick={() => void action(exportPdf)}>
                  <FileChartColumn className="size-3.5" /> Export PDF
                </Button>
              </div>
              <div
                ref={storyContainerRef}
                className="rounded-2xl border border-border bg-surface p-6"
              >
                {activeReport.payload.story ? (
                  <DataStoryView
                    story={activeReport.payload.story}
                    dataset={reportFile?.payload.dataset}
                    fileId={reportFile?.id}
                    origin={activeReport.payload.origin}
                    providerName={activeReport.payload.providerName}
                  />
                ) : (
                  <Markdown content={activeReport.payload.content ?? ""} />
                )}
              </div>
            </>
          ) : (
            <Empty
              title="No data story selected"
              description="Choose a dataset and click Generate Data Story to create a structured narrative backed by real calculations."
            />
          )}
        </div>
      </div>
    </Page>
  );
}

export function InsightsPage() {
  const w = useWorkspace();
  const [search, setSearch] = useState("");
  const items = w.data.insights.filter((i) =>
    i.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Page
      title="Saved Insights"
      subtitle="Bookmarked findings and custom visualizations from your dataset analyses."
    >
      <div className="max-w-md">
        <SearchBox value={search} onChange={setSearch} placeholder="Search insights…" />
      </div>
      {!items.length ? (
        <Empty
          title="No saved insights yet"
          description="Bookmark any AI response in chat or save a chart in the Data Visualizer."
          action={
            <Button asChild variant="outline">
              <Link to="/visualizer">Open Visualizer</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((item) => {
            const chartSpec = item.payload.chart;
            const file = chartSpec?.fileId
              ? w.data.files.find((f) => f.id === chartSpec.fileId)
              : undefined;
            return (
              <div key={item.id} className="space-y-3 rounded-xl border border-border bg-surface p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-base font-medium">{item.title}</div>
                    <div className="text-xs text-subtle">
                      {item.payload.category?.toUpperCase() ?? "INSIGHT"} ·{" "}
                      {dateLabel(item.created_at)}
                    </div>
                  </div>
                  <RecordActions record={item} kind="insights" />
                </div>
                {chartSpec && file?.payload.dataset && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <ChartPreview
                      dataset={file.payload.dataset}
                      type={chartSpec.type}
                      x={chartSpec.x}
                      y={chartSpec.y}
                    />
                  </div>
                )}
                {item.payload.content && (
                  <div className="max-h-64 overflow-y-auto text-sm">
                    <Markdown content={item.payload.content} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Page>
  );
}

const TEMPLATES = [
  {
    id: "exec-story",
    title: "Executive Data Story",
    desc: "Generate a complete structured narrative with overview, key findings, supporting numerical table, and recommendations.",
    prompt:
      "Write an executive data story summarizing the dataset, top drivers, trends, anomalies, and prioritized recommendations backed by exact numbers.",
  },
  {
    id: "trends",
    title: "Trends & Seasonality Audit",
    desc: "Analyze chronological changes, peak/trough periods, growth rates, and inflection points.",
    prompt:
      "Analyze all trends, growth rates, peak periods, trough periods, and patterns in this dataset with exact supporting figures.",
  },
  {
    id: "anomalies",
    title: "Anomaly & Outlier Investigation",
    desc: "Inspect statistical outliers, missing values, duplicates, and unusual records requiring attention.",
    prompt:
      "Investigate every statistical anomaly, outlier row, missing data gap, and data quality issue in this dataset and explain their business impact.",
  },
  {
    id: "correlations",
    title: "Variable Relationship Deep-Dive",
    desc: "Examine Pearson correlations and explain which variables move together or inversely.",
    prompt:
      "Explain the strongest positive and negative numeric relationships in this dataset, citing correlation coefficients and practical implications.",
  },
  {
    id: "segments",
    title: "Segment & Category Performance",
    desc: "Compare performance across categories with totals, averages, and percentage shares.",
    prompt:
      "Compare performance across all major categories in this dataset using a markdown table with totals, averages, and percentage shares.",
  },
  {
    id: "charts",
    title: "Visualization Blueprint",
    desc: "Get data-driven recommendations for the best bar, line, scatter, and pie charts for your dataset.",
    prompt:
      "Recommend the top 4 visualizations for this dataset with exact X and Y column names and the story each chart tells.",
  },
];

export function TemplatesPage() {
  const w = useWorkspace();
  const [fileId, setFileId] = useState(w.selectedFile || "");
  const [runningId, setRunningId] = useState<string | null>(null);
  const [result, setResult] = useState<{ title: string; content: string } | null>(null);

  const selectedFile =
    w.data.files.find((f) => f.id === (fileId || w.selectedFile)) ?? w.data.files[0];

  const runTemplate = async (template: (typeof TEMPLATES)[number]) => {
    if (!selectedFile) {
      toast.error("Upload a dataset first to run a template.");
      return;
    }
    setRunningId(template.id);
    try {
      const content = await w.ask(template.prompt, selectedFile.id, undefined, "report");
      setResult({ title: `${template.title} · ${selectedFile.title}`, content });
      toast.success(`${template.title} completed`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Template execution failed.");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <Page
      title="Analysis Templates"
      subtitle="Run reusable, evidence-backed statistical analysis workflows on any uploaded dataset."
    >
      <div className="max-w-md">
        <DatasetPicker value={selectedFile?.id ?? ""} onChange={setFileId} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((t) => (
          <div
            key={t.id}
            className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5"
          >
            <div>
              <div className="flex items-center gap-2 font-display text-base font-medium">
                <Layers className="size-4 text-primary" /> {t.title}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{t.desc}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="mt-5 w-full"
              disabled={!selectedFile || runningId !== null}
              onClick={() => void runTemplate(t)}
            >
              {runningId === t.id ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Running analysis…
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" /> Run template
                </>
              )}
            </Button>
          </div>
        ))}
      </div>

      {result && (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl">{result.title}</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void action(
                  () =>
                    w.save("reports", result.title, {
                      content: result.content,
                      ...(selectedFile ? { fileId: selectedFile.id } : {}),
                    }),
                  "Saved to Reports",
                )
              }
            >
              Save as Report
            </Button>
          </div>
          <Markdown content={result.content} />
        </div>
      )}
    </Page>
  );
}

export function ProjectsPage() {
  const w = useWorkspace();
  const [creating, setCreating] = useState(false);

  return (
    <Page
      title="My Projects"
      subtitle="Organize related datasets, stories, and conversations into focused analysis workspaces."
      actions={
        <Button onClick={() => setCreating(true)}>
          <FolderPlus /> New project
        </Button>
      }
    >
      {w.data.projects.length === 0 ? (
        <Empty
          title="No projects yet"
          description="Create a project to group your datasets and reports by initiative or quarter."
          action={
            <Button variant="outline" onClick={() => setCreating(true)}>
              Create project
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {w.data.projects.map((project) => (
            <div key={project.id} className="rounded-xl border border-border bg-surface p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-medium">{project.title}</h2>
                  <div className="mt-1 text-xs text-subtle">
                    Created {dateLabel(project.created_at)}
                  </div>
                </div>
                <RecordActions record={project} kind="projects" />
              </div>
              {project.payload.description && (
                <p className="mt-3 text-sm text-muted-foreground">{project.payload.description}</p>
              )}
            </div>
          ))}
        </div>
      )}
      <EditDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New Project"
        onSave={async (name, description) => {
          await w.save("projects", name, { description });
          toast.success("Project created");
        }}
      />
    </Page>
  );
}

export function HistoryPage() {
  const w = useWorkspace();
  const [viewing, setViewing] = useState<WorkRecord | null>(null);

  return (
    <Page
      title="Analysis History"
      subtitle="Complete audit trail of every dataset analysis, data story, and Q&A run."
    >
      {w.data.analyses.length === 0 ? (
        <Empty
          title="No analysis history yet"
          description="Upload a dataset and run an analysis or ask a question to see your history here."
        />
      ) : (
        <div className="space-y-2">
          {w.data.analyses.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-foreground">{item.title}</div>
                <div className="mt-0.5 text-xs text-subtle">
                  {item.payload.category?.toUpperCase() ?? "ANALYSIS"} ·{" "}
                  {item.payload.status ?? "Completed"} · {dateLabel(item.created_at)}
                </div>
              </div>
              <RecordActions record={item} kind="analyses" onOpen={() => setViewing(item)} />
            </div>
          ))}
        </div>
      )}
      {viewing && (
        <Dialog open onOpenChange={(o) => !o && setViewing(null)}>
          <DialogContent className="max-h-[85dvh] max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{viewing.title}</DialogTitle>
              <DialogDescription>{dateLabel(viewing.created_at)}</DialogDescription>
            </DialogHeader>
            <Markdown content={viewing.payload.content ?? ""} />
          </DialogContent>
        </Dialog>
      )}
    </Page>
  );
}

export function ChatsPage() {
  const w = useWorkspace();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const chats = w.data.chats.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Page
      title="Recent Chats"
      subtitle="Resume any natural-language Q&A session with its full dataset context preserved."
      actions={
        <Button
          onClick={() => {
            w.setActiveChat("");
            void navigate({ to: "/", search: {} });
          }}
        >
          <MessageSquare /> New chat
        </Button>
      }
    >
      <div className="max-w-md">
        <SearchBox value={search} onChange={setSearch} placeholder="Search conversations…" />
      </div>
      {chats.length === 0 ? (
        <Empty
          title="No conversations yet"
          description="Ask a question on the main dashboard to start a new dataset Q&A session."
        />
      ) : (
        <div className="space-y-2">
          {chats.map((chat) => {
            const linkedFile = chat.payload.fileId
              ? w.data.files.find((f) => f.id === chat.payload.fileId)
              : undefined;
            return (
              <div
                key={chat.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      w.setActiveChat(chat.id);
                      if (chat.payload.fileId) w.setSelectedFile(chat.payload.fileId);
                      void navigate({ to: "/", search: { chat: chat.id } });
                    }}
                    className="truncate text-left font-medium text-foreground hover:text-primary"
                  >
                    {chat.title}
                  </button>
                  <div className="mt-0.5 text-xs text-subtle">
                    {(chat.payload.messages?.length ?? 0)} messages
                    {linkedFile ? ` · Dataset: ${linkedFile.title}` : ""} ·{" "}
                    {dateLabel(chat.updated_at)}
                  </div>
                </div>
                <RecordActions
                  record={chat}
                  kind="chats"
                  onOpen={() => {
                    w.setActiveChat(chat.id);
                    void navigate({ to: "/", search: { chat: chat.id } });
                  }}
                />
              </div>
            );
          })}
        </div>
      )}
    </Page>
  );
}

export function ExportsPage() {
  const w = useWorkspace();

  return (
    <Page
      title="Export Center"
      subtitle="Download your original uploaded files, cleaned CSVs, chart PNGs, and AI Data Story PDFs."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="font-display text-lg">Download Datasets</h2>
          {w.data.files.length === 0 ? (
            <Empty title="No files available" description="Upload datasets in My Files first." />
          ) : (
            <div className="space-y-2">
              {w.data.files.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="size-4 shrink-0 text-primary" />
                    <span className="truncate text-sm">{file.title}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void action(() => w.download(file), "Download started")}
                  >
                    <Download className="size-3.5" /> Download
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-lg">Export History</h2>
          {w.data.exports.length === 0 ? (
            <Empty
              title="No exports recorded yet"
              description="Export a chart PNG from the Visualizer or a PDF/Markdown story from Reports."
            />
          ) : (
            <div className="space-y-2">
              {w.data.exports.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{exp.title}</div>
                    <div className="text-xs text-subtle">
                      {exp.payload.format ?? "FILE"} · {dateLabel(exp.created_at)}
                    </div>
                  </div>
                  <RecordActions record={exp} kind="exports" />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}

export function DataSourcesPage() {
  const w = useWorkspace();

  return (
    <Page
      title="Data Sources"
      subtitle="Supported file ingestion pipelines and active datasets loaded in your workspace."
      actions={
        <Button asChild>
          <Link to="/files">
            <Plus /> Upload dataset
          </Link>
        </Button>
      }
    >
      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            name: "CSV Spreadsheets",
            status: "Active",
            desc: "Server-side PapaParse parser with automatic type inference, missing-value tracking, and outlier detection.",
          },
          {
            name: "Excel Workbooks (XLSX / XLS)",
            status: "Active",
            desc: "Multi-sheet Excel ingestion with automatic date normalization and numeric profiling.",
          },
          {
            name: "Documents (PDF / DOCX / TXT)",
            status: "Active",
            desc: "Full text extraction for narrative documents, contracts, and executive summaries.",
          },
        ].map((src) => (
          <div key={src.name} className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-base font-medium">
                <Database className="size-4 text-primary" /> {src.name}
              </div>
              <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-primary">
                {src.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{src.desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-surface p-5">
        <div className="font-display text-base font-medium">
          Active Uploaded Sources ({w.data.files.length})
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Every uploaded file is stored on the backend and indexed for statistical analysis, storytelling, visualization, and dataset comparison.
        </p>
      </div>
    </Page>
  );
}

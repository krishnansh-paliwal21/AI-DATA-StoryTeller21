import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  ChartLine,
  ChartPie,
  ChartScatter,
  ChartArea,
  Download,
  Bookmark,
  Sparkles,
  GitCompareArrows,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useWorkspace, action } from "./WorkspaceProvider";
import { Page, Empty, DatasetPicker, Picker } from "./Common";
import { ChartPreview } from "./ChartPreview";
import { recommendChart, profile } from "@/lib/workspace/data";
import { downloadBlob } from "@/lib/workspace/exports";
import { Markdown } from "@/components/analyzer/Markdown";

const chartTypes = [
  { id: "bar", name: "Bar chart", icon: BarChart3 },
  { id: "line", name: "Line chart", icon: ChartLine },
  { id: "pie", name: "Pie chart", icon: ChartPie },
  { id: "scatter", name: "Scatter plot", icon: ChartScatter },
  { id: "area", name: "Area chart", icon: ChartArea },
];

export function VisualizerPage({ initialFile = "" }: { initialFile?: string }) {
  const w = useWorkspace();
  const [fileId, setFile] = useState(initialFile);
  const [type, setType] = useState("bar");
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const [title, setTitle] = useState("");
  const [grid, setGrid] = useState(true);
  const [ai, setAI] = useState("");
  const [busy, setBusy] = useState(false);
  const chart = useRef<HTMLDivElement>(null);

  const tabularFiles = w.data.files.filter((f) => Boolean(f.payload.dataset));
  const resolvedId = fileId || w.selectedFile || tabularFiles[0]?.id || "";
  const file = w.data.files.find((f) => f.id === resolvedId);
  const dataset = file?.payload.dataset;
  const serverRecs = file?.payload.profile?.recommendedCharts ?? [];
  const fallbackRec = dataset ? recommendChart(dataset) : null;
  const primaryRec = serverRecs[0] ?? fallbackRec;

  const actualType = x || y ? type : (primaryRec?.type ?? type);
  const actualX = x || primaryRec?.x || "";
  const actualY = y || primaryRec?.y || "";

  const numericColumns =
    file?.payload.profile?.fields.filter((f) => f.type === "number") ??
    (dataset ? profile(dataset).fields.filter((f) => f.type === "number") : []);

  return (
    <Page
      title="Data Visualizer"
      subtitle="Give your numbers a clearer story with server-recommended charts built from actual dataset values."
      actions={
        <Button asChild variant="outline">
          <Link to="/compare">
            <GitCompareArrows />
            Compare datasets
          </Link>
        </Button>
      }
    >
      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-5">
          <div className="max-w-md">
            <DatasetPicker
              value={file?.id ?? ""}
              onChange={(id) => {
                setFile(id);
                setX("");
                setY("");
                setTitle("");
                setAI("");
              }}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {chartTypes.map((t) => (
              <Button
                key={t.id}
                variant={actualType === t.id ? "default" : "outline"}
                size="sm"
                title={t.name}
                aria-label={t.name}
                onClick={() => {
                  setType(t.id);
                  if (!x && actualX) setX(actualX);
                  if (!y && actualY) setY(actualY);
                }}
              >
                <t.icon className="size-4" />
                <span className="hidden sm:inline">{t.name}</span>
              </Button>
            ))}
          </div>

          <div ref={chart} className="min-w-0 rounded-lg border border-border bg-background p-5">
            <h2 className="mb-5 font-display text-xl">
              {title || primaryRec?.title || file?.title || "Chart preview"}
            </h2>
            {dataset ? (
              <ChartPreview
                dataset={dataset}
                type={actualType}
                x={actualX}
                y={actualY}
                grid={grid}
              />
            ) : (
              <Empty
                title="No dataset selected"
                description="Upload a CSV or Excel file to create your first chart."
                action={
                  <Button asChild variant="outline">
                    <Link to="/files">My Files</Link>
                  </Button>
                }
              />
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!dataset || !actualY}
              onClick={() =>
                void action(async () => {
                  if (!chart.current) return;
                  const { toPng } = await import("html-to-image");
                  const url = await toPng(chart.current, { pixelRatio: 2 });
                  const blob = await (await fetch(url)).blob();
                  downloadBlob(blob, `${title || file?.title || "chart"}.png`);
                  if (file) {
                    await w.save("exports", title || file.title, {
                      format: "PNG",
                      fileId: file.id,
                      chart: { type: actualType, x: actualX, y: actualY, fileId: file.id },
                    });
                  }
                }, "Chart exported")
              }
            >
              <Download />
              Export PNG
            </Button>
            <Button
              variant="outline"
              disabled={!dataset || !actualY}
              onClick={() =>
                void action(async () => {
                  if (file) {
                    await w.save("insights", title || `${actualType} · ${file.title}`, {
                      category: "chart",
                      fileId: file.id,
                      chart: {
                        type: actualType,
                        x: actualX,
                        y: actualY,
                        fileId: file.id,
                        title: title || `${actualY} by ${actualX}`,
                      },
                    });
                  }
                }, "Chart saved to Insights")
              }
            >
              <Bookmark />
              Save chart
            </Button>
          </div>

          {serverRecs.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-medium uppercase tracking-wide text-primary">
                Recommended Charts for This Dataset
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {serverRecs.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => {
                      setType(rec.type);
                      setX(rec.x);
                      setY(rec.y);
                      setTitle(rec.title);
                    }}
                    className="tool-card rounded-xl border border-border bg-surface p-4 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">{rec.title}</span>
                      <span className="rounded bg-primary/15 px-2 py-0.5 text-[10px] uppercase text-primary">
                        {rec.type}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">{rec.reason}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {ai && (
            <div className="rounded-xl border border-border bg-surface p-5">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-primary">
                Visualization Guidance ({w.activeProvider.mode === "calculated" ? "Calculated" : "AI-Assisted"})
              </div>
              <Markdown content={ai} />
            </div>
          )}
        </div>

        <div className="space-y-5 border-t border-border pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <h2 className="font-display text-base">Customization</h2>
          <label className="grid gap-2 text-xs text-muted-foreground">
            Chart title
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Untitled chart"
            />
          </label>
          <Picker
            label="X axis"
            value={actualX}
            onChange={(val) => {
              setX(val);
              if (!y && actualY) setY(actualY);
            }}
            options={(dataset?.columns ?? []).map((c) => ({ value: c, label: c }))}
          />
          <Picker
            label="Y axis (numeric)"
            value={actualY}
            onChange={(val) => {
              setY(val);
              if (!x && actualX) setX(actualX);
            }}
            options={numericColumns.map((f) => ({ value: f.name, label: f.name }))}
          />
          <label className="flex items-center justify-between text-xs text-muted-foreground">
            Grid lines
            <Switch checked={grid} onCheckedChange={setGrid} />
          </label>
          <p className="text-xs text-subtle">
            Category values are aggregated cleanly. Scatter plots retain individual numeric pairs.
          </p>
          <Button
            variant="outline"
            disabled={!file || busy}
            className="w-full"
            onClick={async () => {
              setBusy(true);
              await action(async () => {
                const answer = await w.ask(
                  "Recommend the most insightful chart types and exact column pairs to plot for this dataset, explaining what patterns each chart reveals.",
                  file?.id,
                  undefined,
                  "recommendation",
                );
                setAI(answer);
              });
              setBusy(false);
            }}
          >
            <Sparkles />
            {busy ? "Analyzing structure…" : "Recommend Charts"}
          </Button>
        </div>
      </div>
    </Page>
  );
}

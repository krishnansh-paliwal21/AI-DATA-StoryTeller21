import { useRef, useState } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import {
  Upload,
  Grid2X2,
  List,
  FileText,
  Download,
  MessageSquare,
  ScanSearch,
  WandSparkles,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useWorkspace, action } from "./WorkspaceProvider";
import { Page, Empty, SearchBox, Picker, RecordActions, Stat } from "./Common";
import type { WorkRecord } from "@/lib/workspace/models";
import { profile } from "@/lib/workspace/data";
import { formatSize } from "@/components/analyzer/types";

export function FilesPage() {
  const w = useWorkspace();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [grid, setGrid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<WorkRecord | null>(null);
  const [drag, setDrag] = useState(false);

  const upload = async (files: FileList | null) => {
    if (!files || busy) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        await action(() => w.upload(file), `${file.name} uploaded and profiled`);
      }
    } finally {
      setBusy(false);
    }
  };

  const files = w.data.files.filter(
    (f) =>
      f.title.toLowerCase().includes(search.toLowerCase()) &&
      (type === "all" || f.payload.type === type),
  );

  return (
    <Page
      title="My Files"
      subtitle="Upload CSV, Excel, PDF, DOCX, or TXT files for server-side profiling, cleaning, storytelling, and Q&A."
      actions={
        <Button onClick={() => input.current?.click()} disabled={busy}>
          <Upload />
          {busy ? "Processing…" : "Upload files"}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        aria-label="Upload files"
        hidden
        multiple
        accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = "";
        }}
      />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void upload(e.dataTransfer.files);
        }}
        className={`flex min-h-36 flex-col items-center justify-center rounded-lg border border-dashed py-7 ${
          drag ? "border-primary bg-primary/10" : "border-border-strong bg-surface"
        }`}
      >
        <Upload className="mb-3 size-6 text-primary" />
        <Button variant="link" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Parsing and profiling on server…" : "Drop your files here, or browse"}
        </Button>
        <p className="text-xs text-subtle">CSV · XLSX · XLS · PDF · DOCX · TXT / up to 20 MB</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search files…" />
        <div className="w-36">
          <Picker
            label="File type"
            value={type}
            onChange={setType}
            options={["all", "csv", "xlsx", "xls", "pdf", "docx", "txt"].map((v) => ({
              value: v,
              label: v === "all" ? "All types" : v.toUpperCase(),
            }))}
          />
        </div>
        <div className="flex gap-1">
          <Button
            variant={grid ? "secondary" : "ghost"}
            size="icon"
            aria-label="Grid view"
            onClick={() => setGrid(true)}
          >
            <Grid2X2 />
          </Button>
          <Button
            variant={!grid ? "secondary" : "ghost"}
            size="icon"
            aria-label="List view"
            onClick={() => setGrid(false)}
          >
            <List />
          </Button>
        </div>
      </div>

      {!files.length ? (
        <Empty title="No files found" description="Upload a CSV, Excel, or document file to begin." />
      ) : (
        <div className={grid ? "grid gap-4 lg:grid-cols-2 xl:grid-cols-3" : "grid gap-2"}>
          {files.map((file) => (
            <div key={file.id} className="min-w-0 rounded-lg border border-border bg-surface p-4">
              <div className="flex items-start gap-3">
                <FileText className="size-8 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <Button
                    variant="link"
                    onClick={() => setPreview(file)}
                    className="block h-auto max-w-full truncate p-0 text-left text-foreground"
                  >
                    {file.title}
                  </Button>
                  <div className="mt-1 text-xs text-subtle">
                    {file.payload.type?.toUpperCase()} · {formatSize(file.payload.size ?? 0)}
                  </div>
                </div>
              </div>
              {file.payload.dataset && (
                <div className="my-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span>{file.payload.dataset.rows.length.toLocaleString()} rows</span>
                  <span>{file.payload.dataset.columns.length} columns</span>
                  {file.payload.profile && (
                    <span className="text-primary">
                      {file.payload.profile.anomalies} anomalies
                    </span>
                  )}
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      w.setSelectedFile(file.id);
                      void navigate({ to: "/", search: { file: file.id } });
                    }}
                  >
                    <MessageSquare />
                    Analyze
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      w.setSelectedFile(file.id);
                      void navigate({ to: "/reports", search: { file: file.id } });
                    }}
                  >
                    <BookOpen />
                    Story
                  </Button>
                </div>
                <div className="flex">
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Download"
                    aria-label={`Download ${file.title}`}
                    onClick={() => void action(() => w.download(file))}
                  >
                    <Download />
                  </Button>
                  <RecordActions record={file} kind="files" onOpen={() => setPreview(file)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {preview && <FileInspector file={preview} onClose={() => setPreview(null)} />}
    </Page>
  );
}

export function FileInspector({ file, onClose }: { file: WorkRecord; onClose: () => void }) {
  const w = useWorkspace();
  const [dedupe, setDedupe] = useState(true);
  const [trim, setTrim] = useState(true);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);

  const ds = file.payload.dataset;
  const serverProfile = file.payload.profile;
  const fallbackProfile = ds ? profile(ds) : null;
  const p = serverProfile ?? fallbackProfile;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{file.title}</DialogTitle>
          <DialogDescription>
            {ds
              ? "Server-computed statistical profile, correlations, anomalies, and dataset preview"
              : "Extracted document text"}
          </DialogDescription>
        </DialogHeader>

        {ds && p ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Rows" value={p.rows.toLocaleString()} />
              <Stat label="Columns" value={p.columns} />
              <Stat label="Missing cells" value={p.missing} />
              <Stat label="Duplicate rows" value={p.duplicates} />
            </div>

            <h3 className="flex items-center gap-2 font-display">
              <ScanSearch className="size-4 text-primary" />
              Column Profile
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-subtle">
                  <tr>
                    {["Column", "Type", "Missing", "Unique", "Min", "Max", "Mean", "Anomalies"].map(
                      (t) => (
                        <th key={t} className="p-2">
                          {t}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {p.fields.map((f) => (
                    <tr key={f.name} className="border-t border-border">
                      <td className="p-2 font-medium text-foreground">{f.name}</td>
                      <td>{f.type}</td>
                      <td>{f.missing}</td>
                      <td>{f.unique}</td>
                      <td>{f.min?.toLocaleString() ?? "—"}</td>
                      <td>{f.max?.toLocaleString() ?? "—"}</td>
                      <td>{f.mean?.toFixed(2) ?? "—"}</td>
                      <td>{f.anomalies.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {serverProfile && serverProfile.correlations.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-display text-sm">Top Numeric Correlations</h3>
                <div className="flex flex-wrap gap-2">
                  {serverProfile.correlations.slice(0, 6).map((c) => (
                    <span
                      key={`${c.colA}-${c.colB}`}
                      className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-muted-foreground"
                    >
                      <strong className="text-foreground">
                        {c.colA} ↔ {c.colB}
                      </strong>
                      : r = {c.r} ({c.strength} {c.direction})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {p.anomalies > 0 && (
              <div className="rounded-lg border border-primary/25 bg-primary/10 p-3 text-xs text-primary">
                Unusual values detected:{" "}
                {p.fields
                  .flatMap((f) => f.anomalies.slice(0, 4).map((a) => `${f.name} (row ${a.row}): ${a.value}`))
                  .slice(0, 8)
                  .join("; ")}
              </div>
            )}

            <h3 className="font-display">Smart Data Cleaning</h3>
            <div className="flex flex-wrap gap-4 text-xs">
              {(
                [
                  [dedupe, setDedupe, "Remove duplicates"],
                  [trim, setTrim, "Trim whitespace"],
                  [empty, setEmpty, "Remove empty rows"],
                ] as const
              ).map(([checked, setChecked, label]) => (
                <label key={label} className="flex items-center gap-2">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => setChecked(v === true)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await action(
                    () =>
                      w.cleanFile(file.id, {
                        duplicates: dedupe,
                        trim,
                        emptyRows: empty,
                      }),
                    "Cleaned copy saved on server — original unchanged",
                  );
                  setBusy(false);
                }}
              >
                <WandSparkles />
                {busy ? "Cleaning on server…" : "Save cleaned copy"}
              </Button>
              <Button asChild variant="outline">
                <Link to="/visualizer" search={{ file: file.id }}>
                  Visualize dataset
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/reports" search={{ file: file.id }}>
                  Generate AI Data Story
                </Link>
              </Button>
            </div>

            <h3 className="font-display">Preview · first 50 rows</h3>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    {ds.columns.map((c) => (
                      <th
                        key={c}
                        className="sticky top-0 whitespace-nowrap bg-background p-2 text-primary"
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ds.rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      {ds.columns.map((c) => (
                        <td key={c} className="max-w-60 truncate p-2">
                          {String(r[c] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {file.payload.text}
          </pre>
        )}
      </DialogContent>
    </Dialog>
  );
}

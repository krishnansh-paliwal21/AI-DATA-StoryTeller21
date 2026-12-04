import { useEffect, useState } from "react";
import { Page, Empty, DatasetPicker, Stat } from "./Common";
import { useWorkspace } from "./WorkspaceProvider";
import { compareDatasetsApi } from "@/lib/workspace/api";

export function ComparePage() {
  const w = useWorkspace();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [comparison, setComparison] = useState<
    Awaited<ReturnType<typeof compareDatasetsApi>>["comparison"] | null
  >(null);

  useEffect(() => {
    if (!a || !b) {
      setComparison(null);
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    void compareDatasetsApi(a, b)
      .then((res) => {
        if (alive) setComparison(res.comparison);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Comparison failed.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [a, b]);

  return (
    <Page
      title="Data Comparison"
      subtitle="Compare two uploaded datasets side by side using server-side statistical calculations."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <DatasetPicker value={a} onChange={setA} />
        <DatasetPicker value={b} onChange={setB} />
      </div>
      {error && (
        <div role="alert" className="text-sm text-destructive">
          {error}
        </div>
      )}
      {loading && <div className="text-sm text-muted-foreground">Computing comparison…</div>}
      {comparison ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Stat label="Dataset A rows" value={comparison.rowsA.toLocaleString()} />
            <Stat label="Dataset B rows" value={comparison.rowsB.toLocaleString()} />
            <Stat
              label="Row change (B − A)"
              value={
                comparison.rowChange > 0
                  ? `+${comparison.rowChange.toLocaleString()}`
                  : comparison.rowChange.toLocaleString()
              }
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Missing cells: A {comparison.missingA} / B {comparison.missingB} · Shared columns:{" "}
            {comparison.commonColumns.join(", ") || "none"}
          </p>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-elevated text-subtle">
                <tr>
                  <th className="p-3">Numeric column</th>
                  <th className="p-3">Mean A</th>
                  <th className="p-3">Mean B</th>
                  <th className="p-3">Change</th>
                  <th className="p-3">% Change</th>
                </tr>
              </thead>
              <tbody>
                {comparison.statistics.map((s) => (
                  <tr key={s.column} className="border-t border-border">
                    <td className="p-3 font-medium text-foreground">{s.column}</td>
                    <td className="p-3">{s.meanA.toFixed(2)}</td>
                    <td className="p-3">{s.meanB.toFixed(2)}</td>
                    <td className="p-3 text-primary">
                      {s.change >= 0 ? `+${s.change.toFixed(2)}` : s.change.toFixed(2)}
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {s.changePct !== null ? `${s.changePct >= 0 ? "+" : ""}${s.changePct}%` : "—"}
                    </td>
                  </tr>
                ))}
                {comparison.statistics.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-muted-foreground">
                      No matching numeric columns found between these two datasets.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        !loading && (
          <Empty
            title="Select two datasets"
            description="Compare CSV or Excel files with matching numeric columns."
          />
        )
      )}
    </Page>
  );
}

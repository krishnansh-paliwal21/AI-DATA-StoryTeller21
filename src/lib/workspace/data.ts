import Papa from "papaparse";
import type { Dataset } from "./models";

export function parseCSV(text: string): Dataset {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
  });
  if (result.errors.some((e) => e.type === "Quotes")) {
    throw new Error("CSV contains an unclosed quoted value.");
  }
  const columns = result.meta.fields ?? [];
  if (!columns.length) throw new Error("No columns found.");
  return {
    columns,
    rows: result.data.map((row) =>
      Object.fromEntries(columns.map((c) => [c, row[c]?.trim() ?? null])),
    ),
  };
}

export function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  if (!raw) return null;
  const cleaned = raw.replace(/^[$€£¥₹]\s*/, "").replace(/,/g, "").replace(/%$/, "");
  if (!cleaned || !/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function profile(dataset: Dataset) {
  const { rows, columns } = dataset;
  const duplicates =
    rows.length - new Set(rows.map((r) => JSON.stringify(columns.map((c) => r[c] ?? null)))).size;
  const fields = columns.map((name) => {
    const values = rows.map((r) => r[name]);
    const present = values.filter(
      (v) => v !== null && v !== undefined && String(v).trim() !== "",
    );
    const numbers = present
      .map(numberValue)
      .filter((n): n is number => n !== null);
    const numeric = present.length > 0 && numbers.length >= present.length * 0.9;
    const mean = numbers.length
      ? numbers.reduce((a, b) => a + b, 0) / numbers.length
      : 0;
    const deviation = numbers.length
      ? Math.sqrt(numbers.reduce((a, b) => a + (b - mean) ** 2, 0) / numbers.length)
      : 0;
    return {
      name,
      type: numeric
        ? ("number" as const)
        : present.length &&
            present.every(
              (v) => !Number.isNaN(Date.parse(String(v))) && /[-/]/.test(String(v)),
            )
          ? ("date" as const)
          : ("text" as const),
      missing: rows.length - present.length,
      unique: new Set(present).size,
      min: numeric && numbers.length ? Math.min(...numbers) : null,
      max: numeric && numbers.length ? Math.max(...numbers) : null,
      mean: numeric && numbers.length ? mean : null,
      anomalies:
        numeric && deviation > 0
          ? rows.flatMap((row, i) => {
              const n = numberValue(row[name]);
              return n !== null && Math.abs(n - mean) > 3 * deviation
                ? [{ row: i + 1, value: n }]
                : [];
            })
          : [],
      inconsistent: present.filter((v) => typeof v === "string" && v !== v.trim()).length,
    };
  });
  return {
    rows: rows.length,
    columns: columns.length,
    duplicates,
    fields,
    missing: fields.reduce((sum, f) => sum + f.missing, 0),
    anomalies: fields.reduce((sum, f) => sum + f.anomalies.length, 0),
  };
}

export function cleanDataset(
  dataset: Dataset,
  { duplicates, trim, emptyRows }: { duplicates: boolean; trim: boolean; emptyRows: boolean },
): Dataset {
  const seen = new Set<string>();
  return {
    columns: dataset.columns,
    rows: dataset.rows
      .map((row) =>
        Object.fromEntries(
          dataset.columns.map((c) => [
            c,
            trim && typeof row[c] === "string" ? row[c].trim() : (row[c] ?? null),
          ]),
        ),
      )
      .filter((row) => {
        if (
          emptyRows &&
          Object.values(row).every((v) => v === null || String(v).trim() === "")
        ) {
          return false;
        }
        const key = JSON.stringify(row);
        if (duplicates && seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
  };
}

export function recommendChart(dataset: Dataset) {
  const p = profile(dataset);
  const numeric = p.fields.filter((f) => f.type === "number");
  const date = p.fields.find((f) => f.type === "date");
  return date && numeric.length
    ? {
        id: `line-${date.name}-${numeric[0]?.name ?? ""}`,
        title: `${numeric[0]?.name ?? ""} over ${date.name}`,
        type: "line" as const,
        x: date.name,
        y: numeric[0]?.name ?? "",
        reason: "A date column and numeric measure suit a time-series line chart.",
      }
    : numeric.length > 1
      ? {
          id: `scatter-${numeric[0]?.name ?? ""}-${numeric[1]?.name ?? ""}`,
          title: `${numeric[1]?.name ?? ""} vs ${numeric[0]?.name ?? ""}`,
          type: "scatter" as const,
          x: numeric[0]?.name ?? "",
          y: numeric[1]?.name ?? "",
          reason: "Two numeric columns suit a scatter plot for exploring relationships.",
        }
      : {
          id: `bar-${dataset.columns.find((c) => c !== numeric[0]?.name) ?? dataset.columns[0] ?? ""}-${numeric[0]?.name ?? ""}`,
          title: `${numeric[0]?.name ?? ""} by ${dataset.columns.find((c) => c !== numeric[0]?.name) ?? dataset.columns[0] ?? ""}`,
          type: "bar" as const,
          x: dataset.columns.find((c) => c !== numeric[0]?.name) ?? dataset.columns[0] ?? "",
          y: numeric[0]?.name ?? "",
          reason: "A categorical column and numeric measure suit a bar chart.",
        };
}

export function csvText(dataset: Dataset) {
  return Papa.unparse({
    fields: dataset.columns,
    data: dataset.rows.map((r) => dataset.columns.map((c) => r[c] ?? "")),
  });
}

export function compareDatasets(a: Dataset, b: Dataset) {
  const pa = profile(a);
  const pb = profile(b);
  return {
    rowsA: pa.rows,
    rowsB: pb.rows,
    rowChange: pb.rows - pa.rows,
    missingA: pa.missing,
    missingB: pb.missing,
    commonColumns: a.columns.filter((c) => b.columns.includes(c)),
    statistics: pa.fields
      .filter((f) => f.mean !== null)
      .flatMap((f) => {
        const other = pb.fields.find((g) => g.name === f.name && g.mean !== null);
        return other
          ? [
              {
                column: f.name,
                meanA: f.mean,
                meanB: other.mean,
                change: (other.mean ?? 0) - (f.mean ?? 0),
              },
            ]
          : [];
      }),
  };
}

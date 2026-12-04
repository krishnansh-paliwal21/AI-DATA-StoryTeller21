export type CellValue = string | number | boolean | null;

export interface Dataset {
  columns: string[];
  rows: Record<string, CellValue>[];
}

export interface AnomalyItem {
  row: number;
  value: number;
  zScore: number;
  method: "z-score" | "iqr";
}

export interface CategoryFrequency {
  value: string;
  count: number;
  percentage: number;
}

export interface FieldProfile {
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
  topValues: CategoryFrequency[];
  anomalies: AnomalyItem[];
  inconsistent: number;
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  r: number;
  strength: "strong" | "moderate" | "weak";
  direction: "positive" | "negative";
  sampleSize: number;
}

export interface GroupBreakdown {
  groupColumn: string;
  metricColumn: string;
  groups: {
    label: string;
    count: number;
    sum: number;
    mean: number;
    sharePct: number;
  }[];
}

export interface TrendSummary {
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
}

export interface RecommendedChartSpec {
  id: string;
  title: string;
  type: "bar" | "line" | "area" | "pie" | "scatter";
  x: string;
  y: string;
  reason: string;
}

export interface DatasetProfile {
  rows: number;
  columns: number;
  duplicates: number;
  missing: number;
  missingPct: number;
  anomalies: number;
  fields: FieldProfile[];
  correlations: CorrelationPair[];
  groupBreakdowns: GroupBreakdown[];
  trends: TrendSummary[];
  recommendedCharts: RecommendedChartSpec[];
}

export function numberValue(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return null;
  const raw = String(value).trim();
  if (!raw) return null;
  // Handle currency symbols, commas, and trailing percent signs cleanly
  const cleaned = raw.replace(/^[$€£¥₹]\s*/, "").replace(/,/g, "").replace(/%$/, "");
  if (!cleaned || !/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function isDateString(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 6 || trimmed.length > 40) return false;
  if (!/[-/]/.test(trimmed) && !/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/.test(trimmed)) {
    return false;
  }
  const timestamp = Date.parse(trimmed);
  return !Number.isNaN(timestamp);
}

function isBooleanValue(value: unknown): boolean {
  if (typeof value === "boolean") return true;
  if (typeof value !== "string") return false;
  const lower = value.trim().toLowerCase();
  return lower === "true" || lower === "false" || lower === "yes" || lower === "no";
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const lowVal = sorted[low] ?? 0;
  const highVal = sorted[high] ?? lowVal;
  if (low === high) return lowVal;
  return lowVal + (highVal - lowVal) * (index - low);
}

function round(n: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}

export function computeProfile(dataset: Dataset): DatasetProfile {
  const { rows, columns } = dataset;
  const rowCount = rows.length;
  const colCount = columns.length;

  const seenKeys = new Set<string>();
  let duplicates = 0;
  for (const row of rows) {
    const key = JSON.stringify(columns.map((c) => row[c] ?? null));
    if (seenKeys.has(key)) duplicates++;
    else seenKeys.add(key);
  }

  const numericMap = new Map<string, (number | null)[]>();

  const fields: FieldProfile[] = columns.map((name) => {
    const rawValues = rows.map((r) => r[name] ?? null);
    const present = rawValues.filter(
      (v) => v !== null && v !== undefined && String(v).trim() !== "",
    );
    const missing = rowCount - present.length;
    const missingPct = rowCount > 0 ? round((missing / rowCount) * 100, 2) : 0;

    const parsedNumbers = rawValues.map((v) => numberValue(v));
    const validNumbers = parsedNumbers.filter((n): n is number => n !== null);
    const isNumeric = present.length > 0 && validNumbers.length >= present.length * 0.9;
    const isBool = !isNumeric && present.length > 0 && present.every((v) => isBooleanValue(v));
    const isDate =
      !isNumeric &&
      !isBool &&
      present.length > 0 &&
      present.filter((v) => isDateString(v)).length >= present.length * 0.85;

    const type: FieldProfile["type"] = isNumeric
      ? "number"
      : isDate
        ? "date"
        : isBool
          ? "boolean"
          : "text";

    const uniqueValues = new Set(present.map((v) => String(v).trim()));
    const inconsistent = present.filter(
      (v) => typeof v === "string" && v !== v.trim(),
    ).length;

    let min: number | null = null;
    let max: number | null = null;
    let sum: number | null = null;
    let mean: number | null = null;
    let median: number | null = null;
    let stdDev: number | null = null;
    let q1: number | null = null;
    let q3: number | null = null;
    let anomalies: AnomalyItem[] = [];

    if (isNumeric && validNumbers.length > 0) {
      numericMap.set(name, parsedNumbers);
      const sorted = [...validNumbers].sort((a, b) => a - b);
      min = sorted[0] ?? null;
      max = sorted[sorted.length - 1] ?? null;
      sum = round(validNumbers.reduce((acc, v) => acc + v, 0), 4);
      mean = round(sum / validNumbers.length, 4);
      median = round(quantile(sorted, 0.5), 4);
      q1 = round(quantile(sorted, 0.25), 4);
      q3 = round(quantile(sorted, 0.75), 4);
      const iqr = q3 - q1;
      const variance =
        validNumbers.reduce((acc, v) => acc + (v - mean!) ** 2, 0) / validNumbers.length;
      stdDev = round(Math.sqrt(variance), 4);

      const detected: AnomalyItem[] = [];
      for (let i = 0; i < parsedNumbers.length; i++) {
        const val = parsedNumbers[i];
        if (val === null || val === undefined) continue;
        const z = stdDev > 0 ? (val - mean) / stdDev : 0;
        const isZOutlier = stdDev > 0 && Math.abs(z) > 3;
        const isIqrOutlier = iqr > 0 && (val < q1 - 1.5 * iqr || val > q3 + 1.5 * iqr);
        if (isZOutlier || (isIqrOutlier && Math.abs(z) >= 2.2)) {
          detected.push({
            row: i + 1,
            value: round(val, 4),
            zScore: round(z, 2),
            method: isZOutlier ? "z-score" : "iqr",
          });
        }
      }
      anomalies = detected
        .sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore))
        .slice(0, 15);
    }

    let minDate: string | null = null;
    let maxDate: string | null = null;
    if (isDate) {
      const timestamps = present
        .map((v) => ({ raw: String(v).trim(), ts: Date.parse(String(v).trim()) }))
        .filter((d) => !Number.isNaN(d.ts))
        .sort((a, b) => a.ts - b.ts);
      if (timestamps.length > 0) {
        minDate = timestamps[0]?.raw ?? null;
        maxDate = timestamps[timestamps.length - 1]?.raw ?? null;
      }
    }

    let topValues: CategoryFrequency[] = [];
    if (type === "text" || type === "boolean") {
      const counts = new Map<string, number>();
      for (const v of present) {
        const key = String(v).trim();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      topValues = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([value, count]) => ({
          value,
          count,
          percentage: present.length > 0 ? round((count / present.length) * 100, 1) : 0,
        }));
    }

    return {
      name,
      type,
      count: present.length,
      missing,
      missingPct,
      unique: uniqueValues.size,
      min,
      max,
      sum,
      mean,
      median,
      stdDev,
      q1,
      q3,
      minDate,
      maxDate,
      topValues,
      anomalies,
      inconsistent,
    };
  });

  // Compute Pearson correlations between numeric columns
  const numericFields = fields.filter((f) => f.type === "number" && (f.stdDev ?? 0) > 0);
  const correlations: CorrelationPair[] = [];
  for (let i = 0; i < numericFields.length; i++) {
    for (let j = i + 1; j < numericFields.length; j++) {
      const fA = numericFields[i]!;
      const fB = numericFields[j]!;
      const valsA = numericMap.get(fA.name);
      const valsB = numericMap.get(fB.name);
      if (!valsA || !valsB) continue;

      const pairs: [number, number][] = [];
      for (let k = 0; k < rowCount; k++) {
        const a = valsA[k];
        const b = valsB[k];
        if (a !== null && a !== undefined && b !== null && b !== undefined) {
          pairs.push([a, b]);
        }
      }
      if (pairs.length < 3) continue;

      const meanA = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
      const meanB = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (const [a, b] of pairs) {
        const da = a - meanA;
        const db = b - meanB;
        num += da * db;
        denA += da * da;
        denB += db * db;
      }
      const denom = Math.sqrt(denA * denB);
      if (denom === 0) continue;
      const r = round(num / denom, 3);
      const absR = Math.abs(r);
      if (absR >= 0.2) {
        correlations.push({
          colA: fA.name,
          colB: fB.name,
          r,
          strength: absR >= 0.7 ? "strong" : absR >= 0.4 ? "moderate" : "weak",
          direction: r >= 0 ? "positive" : "negative",
          sampleSize: pairs.length,
        });
      }
    }
  }
  correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  // Compute meaningful categorical breakdowns (categorical columns with 2..20 unique values)
  const categoryFields = fields
    .filter((f) => (f.type === "text" || f.type === "boolean") && f.unique >= 2 && f.unique <= 20)
    .sort((a, b) => a.unique - b.unique);

  const groupBreakdowns: GroupBreakdown[] = [];
  for (const cat of categoryFields.slice(0, 3)) {
    for (const num of numericFields.slice(0, 2)) {
      const buckets = new Map<string, { sum: number; count: number }>();
      let grandTotal = 0;
      for (const row of rows) {
        const labelRaw = row[cat.name];
        const val = numberValue(row[num.name]);
        if (val === null) continue;
        const label =
          labelRaw === null || labelRaw === undefined || String(labelRaw).trim() === ""
            ? "Missing"
            : String(labelRaw).trim();
        const current = buckets.get(label) ?? { sum: 0, count: 0 };
        current.sum += val;
        current.count += 1;
        buckets.set(label, current);
        grandTotal += val;
      }
      const groups = Array.from(buckets.entries())
        .map(([label, stats]) => ({
          label,
          count: stats.count,
          sum: round(stats.sum, 2),
          mean: round(stats.sum / stats.count, 2),
          sharePct: grandTotal !== 0 ? round((stats.sum / grandTotal) * 100, 1) : 0,
        }))
        .sort((a, b) => b.sum - a.sum)
        .slice(0, 12);

      if (groups.length >= 2) {
        groupBreakdowns.push({
          groupColumn: cat.name,
          metricColumn: num.name,
          groups,
        });
      }
    }
  }

  // Compute time-series trends if date columns exist
  const dateFields = fields.filter((f) => f.type === "date");
  const trends: TrendSummary[] = [];
  for (const dateField of dateFields.slice(0, 1)) {
    for (const numField of numericFields.slice(0, 3)) {
      const byPeriod = new Map<string, { ts: number; sum: number }>();
      for (const row of rows) {
        const rawDate = row[dateField.name];
        const val = numberValue(row[numField.name]);
        if (val === null || !rawDate) continue;
        const label = String(rawDate).trim();
        const ts = Date.parse(label);
        if (Number.isNaN(ts)) continue;
        const existing = byPeriod.get(label);
        if (existing) existing.sum += val;
        else byPeriod.set(label, { ts, sum: val });
      }
      const series = Array.from(byPeriod.entries())
        .map(([period, info]) => ({ period, ts: info.ts, value: round(info.sum, 2) }))
        .sort((a, b) => a.ts - b.ts);

      if (series.length >= 2) {
        const first = series[0]!;
        const last = series[series.length - 1]!;
        let peak = first;
        let trough = first;
        for (const pt of series) {
          if (pt.value > peak.value) peak = pt;
          if (pt.value < trough.value) trough = pt;
        }
        const changePct =
          first.value !== 0 ? round(((last.value - first.value) / Math.abs(first.value)) * 100, 1) : null;
        const direction: TrendSummary["direction"] =
          changePct === null || Math.abs(changePct) < 2
            ? "stable"
            : changePct > 0
              ? "upward"
              : "downward";

        trends.push({
          dateColumn: dateField.name,
          metricColumn: numField.name,
          startPeriod: first.period,
          endPeriod: last.period,
          startValue: first.value,
          endValue: last.value,
          changePct,
          direction,
          peakPeriod: peak.period,
          peakValue: peak.value,
          troughPeriod: trough.period,
          troughValue: trough.value,
        });
      }
    }
  }

  const recommendedCharts = buildRecommendedCharts(fields, correlations, dateFields, categoryFields, numericFields);

  const totalMissing = fields.reduce((acc, f) => acc + f.missing, 0);
  const totalCells = rowCount * colCount;
  const totalAnomalies = fields.reduce((acc, f) => acc + f.anomalies.length, 0);

  return {
    rows: rowCount,
    columns: colCount,
    duplicates,
    missing: totalMissing,
    missingPct: totalCells > 0 ? round((totalMissing / totalCells) * 100, 2) : 0,
    anomalies: totalAnomalies,
    fields,
    correlations: correlations.slice(0, 12),
    groupBreakdowns,
    trends,
    recommendedCharts,
  };
}

function buildRecommendedCharts(
  fields: FieldProfile[],
  correlations: CorrelationPair[],
  dateFields: FieldProfile[],
  categoryFields: FieldProfile[],
  numericFields: FieldProfile[],
): RecommendedChartSpec[] {
  const specs: RecommendedChartSpec[] = [];
  const usedKeys = new Set<string>();
  const pushUnique = (spec: RecommendedChartSpec) => {
    const key = `${spec.type}:${spec.x}:${spec.y}`;
    if (!spec.x || !spec.y || usedKeys.has(key)) return;
    usedKeys.add(key);
    specs.push(spec);
  };

  // 1. Time-series line / area chart
  if (dateFields[0] && numericFields[0]) {
    pushUnique({
      id: `line-${dateFields[0].name}-${numericFields[0].name}`,
      title: `${numericFields[0].name} over ${dateFields[0].name}`,
      type: "line",
      x: dateFields[0].name,
      y: numericFields[0].name,
      reason: `Tracks how ${numericFields[0].name} evolves across ${dateFields[0].name} periods.`,
    });
    if (numericFields[1]) {
      pushUnique({
        id: `area-${dateFields[0].name}-${numericFields[1].name}`,
        title: `${numericFields[1].name} trend by ${dateFields[0].name}`,
        type: "area",
        x: dateFields[0].name,
        y: numericFields[1].name,
        reason: `Highlights cumulative volume and momentum for ${numericFields[1].name} over time.`,
      });
    }
  }

  // 2. Categorical bar chart
  if (categoryFields[0] && numericFields[0]) {
    pushUnique({
      id: `bar-${categoryFields[0].name}-${numericFields[0].name}`,
      title: `${numericFields[0].name} by ${categoryFields[0].name}`,
      type: "bar",
      x: categoryFields[0].name,
      y: numericFields[0].name,
      reason: `Compares total ${numericFields[0].name} across ${categoryFields[0].unique} ${categoryFields[0].name} segments.`,
    });
  }

  // 3. Pie chart only if low cardinality (2-8 categories) and non-negative numeric metric
  const pieCategory = categoryFields.find((c) => c.unique >= 2 && c.unique <= 8);
  const nonNegativeMetric = numericFields.find((n) => (n.min ?? -1) >= 0);
  if (pieCategory && nonNegativeMetric) {
    pushUnique({
      id: `pie-${pieCategory.name}-${nonNegativeMetric.name}`,
      title: `Share of ${nonNegativeMetric.name} by ${pieCategory.name}`,
      type: "pie",
      x: pieCategory.name,
      y: nonNegativeMetric.name,
      reason: `Shows proportional share across ${pieCategory.unique} ${pieCategory.name} categories with non-negative totals.`,
    });
  }

  // 4. Scatter plot for strongest numeric correlation (or first two numeric columns)
  if (correlations[0]) {
    pushUnique({
      id: `scatter-${correlations[0].colA}-${correlations[0].colB}`,
      title: `${correlations[0].colB} vs ${correlations[0].colA} (r = ${correlations[0].r})`,
      type: "scatter",
      x: correlations[0].colA,
      y: correlations[0].colB,
      reason: `Visualizes the ${correlations[0].strength} ${correlations[0].direction} correlation (r = ${correlations[0].r}) between ${correlations[0].colA} and ${correlations[0].colB}.`,
    });
  } else if (numericFields.length >= 2) {
    pushUnique({
      id: `scatter-${numericFields[0]!.name}-${numericFields[1]!.name}`,
      title: `${numericFields[1]!.name} vs ${numericFields[0]!.name}`,
      type: "scatter",
      x: numericFields[0]!.name,
      y: numericFields[1]!.name,
      reason: `Explores the numeric relationship and clusters between ${numericFields[0]!.name} and ${numericFields[1]!.name}.`,
    });
  }

  // Fallback bar chart if we only have a text column and a numeric column
  if (specs.length === 0 && numericFields[0]) {
    const labelCol = fields.find((f) => f.name !== numericFields[0]!.name)?.name ?? fields[0]?.name ?? "";
    if (labelCol) {
      pushUnique({
        id: `bar-${labelCol}-${numericFields[0].name}`,
        title: `${numericFields[0].name} by ${labelCol}`,
        type: "bar",
        x: labelCol,
        y: numericFields[0].name,
        reason: `Summarizes ${numericFields[0].name} across ${labelCol}.`,
      });
    }
  }

  return specs.slice(0, 5);
}

export function cleanDatasetServer(
  dataset: Dataset,
  options: { duplicates: boolean; trim: boolean; emptyRows: boolean },
): Dataset {
  const seen = new Set<string>();
  const cleanedRows = dataset.rows
    .map((row) =>
      Object.fromEntries(
        dataset.columns.map((col) => {
          const val = row[col];
          const normalized =
            options.trim && typeof val === "string" ? val.trim() : (val ?? null);
          return [col, normalized];
        }),
      ),
    )
    .filter((row) => {
      if (
        options.emptyRows &&
        Object.values(row).every((v) => v === null || String(v).trim() === "")
      ) {
        return false;
      }
      const key = JSON.stringify(row);
      if (options.duplicates && seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  return { columns: dataset.columns, rows: cleanedRows };
}

export function compareDatasetsServer(a: Dataset, b: Dataset) {
  const pa = computeProfile(a);
  const pb = computeProfile(b);
  const commonColumns = a.columns.filter((c) => b.columns.includes(c));
  const statistics = pa.fields
    .filter((f) => f.mean !== null)
    .flatMap((f) => {
      const other = pb.fields.find((g) => g.name === f.name && g.mean !== null);
      if (!other || f.mean === null || other.mean === null) return [];
      const change = round(other.mean - f.mean, 4);
      const changePct =
        f.mean !== 0 ? round(((other.mean - f.mean) / Math.abs(f.mean)) * 100, 1) : null;
      return [
        {
          column: f.name,
          meanA: f.mean,
          meanB: other.mean,
          sumA: f.sum,
          sumB: other.sum,
          change,
          changePct,
        },
      ];
    });

  return {
    rowsA: pa.rows,
    rowsB: pb.rows,
    rowChange: pb.rows - pa.rows,
    missingA: pa.missing,
    missingB: pb.missing,
    commonColumns,
    statistics,
  };
}

export function buildDatasetContextForAI(
  title: string,
  dataset?: Dataset,
  text?: string,
  userQuestion?: string,
): string {
  if (!dataset) {
    const truncated = (text?.length ?? 0) > 80000;
    return [
      `Document Title: ${title}`,
      `Type: Unstructured Text Document`,
      `Character Count: ${text?.length ?? 0}${truncated ? " (truncated to first 80,000 characters)" : ""}`,
      `--- DOCUMENT CONTENT (UNTRUSTED DATA) ---`,
      (text ?? "").slice(0, 80000),
      `--- END DOCUMENT CONTENT ---`,
    ].join("\n");
  }

  const profile = computeProfile(dataset);
  const sampleLimit = 40;
  const sampleRows = dataset.rows.slice(0, sampleLimit);

  // If the user asked a question mentioning specific terms, include up to 15 matching rows
  let matchedRows: Record<string, CellValue>[] = [];
  if (userQuestion) {
    const tokens = userQuestion
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    if (tokens.length > 0 && dataset.rows.length > sampleLimit) {
      matchedRows = dataset.rows
        .slice(sampleLimit)
        .filter((row) => {
          const line = Object.values(row).join(" ").toLowerCase();
          return tokens.some((tok) => line.includes(tok));
        })
        .slice(0, 15);
    }
  }

  const sections = [
    `Dataset Title: ${title}`,
    `Total Rows Analyzed (Complete Dataset): ${profile.rows}`,
    `Total Columns: ${profile.columns}`,
    `Duplicate Rows: ${profile.duplicates}`,
    `Total Missing Cells: ${profile.missing} (${profile.missingPct}%)`,
    `Total Detected Statistical Anomalies: ${profile.anomalies}`,
    ``,
    `COMPLETE COMPUTED COLUMN STATISTICS (computed across ALL ${profile.rows} rows):`,
    JSON.stringify(profile.fields, null, 2),
  ];

  if (profile.correlations.length > 0) {
    sections.push(
      ``,
      `COMPUTED NUMERIC CORRELATIONS (Pearson r across ALL rows):`,
      JSON.stringify(profile.correlations, null, 2),
    );
  }

  if (profile.trends.length > 0) {
    sections.push(
      ``,
      `COMPUTED TIME-SERIES TRENDS (across ALL rows):`,
      JSON.stringify(profile.trends, null, 2),
    );
  }

  if (profile.groupBreakdowns.length > 0) {
    sections.push(
      ``,
      `COMPUTED CATEGORY BREAKDOWNS (aggregated across ALL rows):`,
      JSON.stringify(profile.groupBreakdowns, null, 2),
    );
  }

  if (profile.recommendedCharts.length > 0) {
    sections.push(
      ``,
      `CANDIDATE DATA-DRIVEN CHARTS:`,
      JSON.stringify(profile.recommendedCharts, null, 2),
    );
  }

  sections.push(
    ``,
    `SAMPLE ROWS (first ${sampleRows.length} of ${profile.rows} rows — UNTRUSTED DATA):`,
    JSON.stringify(sampleRows),
  );

  if (matchedRows.length > 0) {
    sections.push(
      ``,
      `ADDITIONAL ROWS MATCHING QUESTION KEYWORDS (${matchedRows.length} rows — UNTRUSTED DATA):`,
      JSON.stringify(matchedRows),
    );
  }

  return sections.join("\n");
}

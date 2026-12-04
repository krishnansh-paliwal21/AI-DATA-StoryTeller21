import {
  computeProfile,
  numberValue,
  type Dataset,
  type DatasetProfile,
  type FieldProfile,
  type RecommendedChartSpec,
} from "../analytics.ts";
import type { DataStoryStructure } from "../store.ts";
import type {
  AnalysisOutput,
  InsightProvider,
  ProviderContext,
  QuestionAnswerOutput,
  StoryOutput,
} from "./types.ts";

function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000 && Number.isInteger(n)) return n.toLocaleString("en-US");
  return n.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : Math.min(digits, 2),
    maximumFractionDigits: digits,
  });
}

function cleanTitleBase(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function normalizeToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function findMentionedColumns(prompt: string, columns: string[]): string[] {
  const q = normalizeToken(prompt);
  const qWords = new Set(q.split(/\s+/).filter((w) => w.length >= 2));

  const scored: { col: string; score: number }[] = [];
  for (const col of columns) {
    const norm = normalizeToken(col);
    if (!norm) continue;
    if (q.includes(norm)) {
      scored.push({ col, score: 100 + norm.length });
      continue;
    }
    const colWords = norm.split(/\s+/).filter((w) => w.length >= 3);
    const hits = colWords.filter((w) => qWords.has(w)).length;
    if (hits > 0) {
      scored.push({ col, score: hits * 20 + colWords.length });
    }
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.col);
}

function computePairCorrelation(
  dataset: Dataset,
  colA: string,
  colB: string,
): { r: number; sampleSize: number; strength: string; direction: string } | null {
  const pairs: [number, number][] = [];
  for (const row of dataset.rows) {
    const a = numberValue(row[colA]);
    const b = numberValue(row[colB]);
    if (a !== null && b !== null) pairs.push([a, b]);
  }
  if (pairs.length < 3) return null;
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
  if (denom === 0) return null;
  const r = Math.round((num / denom) * 1000) / 1000;
  const absR = Math.abs(r);
  const strength = absR >= 0.7 ? "strong" : absR >= 0.4 ? "moderate" : absR >= 0.2 ? "weak" : "negligible";
  return {
    r,
    sampleSize: pairs.length,
    strength,
    direction: r >= 0 ? "positive" : "negative",
  };
}

function groupByMetric(
  dataset: Dataset,
  groupCol: string,
  metricCol: string,
): { label: string; count: number; sum: number; mean: number; min: number; max: number; sharePct: number }[] {
  const buckets = new Map<string, number[]>();
  let total = 0;
  for (const row of dataset.rows) {
    const val = numberValue(row[metricCol]);
    if (val === null) continue;
    const rawLabel = row[groupCol];
    const label =
      rawLabel === null || rawLabel === undefined || String(rawLabel).trim() === ""
        ? "Missing"
        : String(rawLabel).trim();
    const list = buckets.get(label) ?? [];
    list.push(val);
    buckets.set(label, list);
    total += val;
  }

  return Array.from(buckets.entries())
    .map(([label, vals]) => {
      const sum = vals.reduce((a, b) => a + b, 0);
      return {
        label,
        count: vals.length,
        sum: Math.round(sum * 100) / 100,
        mean: Math.round((sum / vals.length) * 100) / 100,
        min: Math.min(...vals),
        max: Math.max(...vals),
        sharePct: total !== 0 ? Math.round((sum / total) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.sum - a.sum);
}

function findMatchingFilterValue(
  prompt: string,
  dataset: Dataset,
  profile: DatasetProfile,
): { column: string; value: string } | null {
  const lowerPrompt = prompt.toLowerCase();
  const catFields = profile.fields.filter(
    (f) => (f.type === "text" || f.type === "boolean") && f.unique >= 2 && f.unique <= 100,
  );
  for (const field of catFields) {
    for (const tv of field.topValues) {
      const candidate = tv.value.trim();
      if (candidate.length < 2) continue;
      const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(lowerPrompt)) {
        return { column: field.name, value: candidate };
      }
    }
  }
  return null;
}

function buildTextDocumentAnalysis(title: string, text: string): string {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = trimmed ? trimmed.split(/\n+/).filter((l) => l.trim().length > 0) : [];
  const sentences = trimmed ? trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 10) : [];

  return [
    `## Document Analysis: ${title}`,
    `_Source: Calculated document metrics (no external AI provider required)_`,
    "",
    "| Metric | Calculated Value |",
    "| --- | --- |",
    `| Characters | ${trimmed.length.toLocaleString()} |`,
    `| Words | ${words.toLocaleString()} |`,
    `| Non-empty paragraphs / lines | ${lines.length.toLocaleString()} |`,
    `| Sentences | ${sentences.length.toLocaleString()} |`,
    "",
    "### Opening Excerpt",
    lines.slice(0, 5).map((l) => `- ${l.slice(0, 260)}`).join("\n"),
    "",
    "### Note",
    "This file is unstructured text rather than a tabular CSV/Excel dataset. You can search for specific terms in chat to retrieve matching excerpts, or upload a CSV/Excel dataset for statistical profiling, correlations, trends, and charts.",
  ].join("\n");
}

function buildCalculatedAnalysisMarkdown(
  title: string,
  dataset: Dataset,
  profile: DatasetProfile,
): string {
  const numericFields = profile.fields.filter((f) => f.type === "number");
  const dateFields = profile.fields.filter((f) => f.type === "date");
  const catFields = profile.fields.filter((f) => f.type === "text" || f.type === "boolean");
  const completeness = Math.max(0, Math.round((100 - profile.missingPct) * 100) / 100);

  const lines: string[] = [
    `## Statistical Analysis: ${title}`,
    `_Computed directly from all **${profile.rows.toLocaleString()}** rows and **${profile.columns}** columns by the Built-in Statistical Engine._`,
    "",
    "### Dataset Overview",
    `- **Dimensions:** ${profile.rows.toLocaleString()} rows × ${profile.columns} columns (${numericFields.length} numeric, ${dateFields.length} date, ${catFields.length} categorical/text).`,
    `- **Data Completeness:** ${completeness}% complete (${profile.missing.toLocaleString()} missing cells, ${profile.duplicates.toLocaleString()} duplicate rows).`,
    `- **Detected Anomalies:** ${profile.anomalies.toLocaleString()} statistical outlier${profile.anomalies === 1 ? "" : "s"} identified across numeric columns.`,
  ];

  if (numericFields.length > 0) {
    lines.push(
      "",
      "### Numeric Column Summary (Exact Calculations)",
      "| Column | Count | Missing | Min | Median | Mean | Max | Std Dev | Total |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      ...numericFields.map(
        (f) =>
          `| ${f.name} | ${f.count.toLocaleString()} | ${f.missing} (${f.missingPct}%) | ${fmt(f.min)} | ${fmt(f.median)} | ${fmt(f.mean)} | ${fmt(f.max)} | ${fmt(f.stdDev)} | ${fmt(f.sum)} |`,
      ),
    );
  }

  if (profile.trends.length > 0) {
    lines.push("", "### Time-Series Trends & Patterns");
    for (const t of profile.trends) {
      const pct = t.changePct !== null ? `${t.changePct >= 0 ? "+" : ""}${t.changePct}%` : "N/A";
      lines.push(
        `- **${t.metricColumn}** across **${t.dateColumn}** (${t.startPeriod} → ${t.endPeriod}): **${t.direction}** trend (${fmt(t.startValue)} → ${fmt(t.endValue)}, ${pct}). Peak reached in **${t.peakPeriod}** (${fmt(t.peakValue)}); lowest point in **${t.troughPeriod}** (${fmt(t.troughValue)}).`,
      );
    }
  }

  if (profile.correlations.length > 0) {
    lines.push(
      "",
      "### Variable Relationships (Pearson Correlations)",
      "| Variable A | Variable B | Pearson r | Strength & Direction | Sample Size |",
      "| --- | --- | --- | --- | --- |",
      ...profile.correlations
        .slice(0, 8)
        .map(
          (c) =>
            `| ${c.colA} | ${c.colB} | ${c.r} | ${c.strength} ${c.direction} | ${c.sampleSize.toLocaleString()} |`,
        ),
    );
  }

  if (profile.groupBreakdowns.length > 0) {
    lines.push("", "### Key Category Breakdowns");
    for (const gb of profile.groupBreakdowns.slice(0, 3)) {
      const top = gb.groups[0];
      const bottom = gb.groups[gb.groups.length - 1];
      if (!top) continue;
      lines.push(
        `- **${gb.metricColumn} by ${gb.groupColumn}:** Leading segment is **${top.label}** with total **${fmt(top.sum)}** (${top.sharePct}% share, avg ${fmt(top.mean)} across ${top.count} rows)${
          bottom && bottom.label !== top.label
            ? `; smallest is **${bottom.label}** at **${fmt(bottom.sum)}** (${bottom.sharePct}% share).`
            : "."
        }`,
      );
    }
  }

  lines.push("", "### Data Quality & Anomalies");
  const missingCols = profile.fields.filter((f) => f.missing > 0);
  if (missingCols.length > 0) {
    lines.push(
      `- **Missing Values:** ${missingCols
        .map((f) => `${f.name} (${f.missing} missing, ${f.missingPct}%)`)
        .join(", ")}.`,
    );
  } else {
    lines.push("- **Missing Values:** None — every cell across all columns is populated.");
  }

  if (profile.duplicates > 0) {
    lines.push(
      `- **Duplicate Rows:** ${profile.duplicates.toLocaleString()} exact duplicate row${profile.duplicates === 1 ? "" : "s"} detected (use Smart Data Cleaning in My Files to create a deduplicated copy).`,
    );
  }

  const anomalyFields = profile.fields.filter((f) => f.anomalies.length > 0);
  if (anomalyFields.length > 0) {
    for (const f of anomalyFields) {
      const samples = f.anomalies
        .slice(0, 4)
        .map((a) => `row ${a.row}: ${fmt(a.value)} (z = ${a.zScore})`)
        .join("; ");
      lines.push(`- **Outliers in ${f.name}:** ${f.anomalies.length} flagged (${samples}).`);
    }
  } else {
    lines.push("- **Outliers:** No extreme numeric anomalies exceeded Z-score/IQR thresholds.");
  }

  if (profile.recommendedCharts.length > 0) {
    lines.push("", "### Recommended Visualizations");
    for (const c of profile.recommendedCharts) {
      lines.push(`- **${c.title}** (\`${c.type}\` chart: X = \`${c.x}\`, Y = \`${c.y}\`) — ${c.reason}`);
    }
  }

  // Ensure dataset reference is acknowledged cleanly
  if (dataset.rows.length === 0) {
    lines.push("", "_Dataset contains 0 data rows._");
  }

  return lines.join("\n");
}

function buildCalculatedDataStory(
  title: string,
  dataset: Dataset | undefined,
  profile: DatasetProfile | undefined,
  text?: string,
): DataStoryStructure {
  const baseName = cleanTitleBase(title);

  if (!dataset || !profile) {
    const trimmed = (text ?? "").trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const paragraphs = trimmed ? trimmed.split(/\n+/).filter((p) => p.trim()).length : 0;
    const intro = `This text document ("${title}") contains ${words.toLocaleString()} words across ${paragraphs.toLocaleString()} non-empty paragraphs. Upload a CSV or Excel dataset to unlock full statistical profiling, correlations, trends, and interactive charts.`;
    const storyBase: Omit<DataStoryStructure, "markdown"> = {
      title: `${baseName}: Document Summary`,
      subtitle: "Calculated text overview generated without an external AI provider",
      introduction: intro,
      keyFindings: [
        {
          headline: "Document Length & Structure",
          detail: `Extracted ${words.toLocaleString()} words (${trimmed.length.toLocaleString()} characters) across ${paragraphs.toLocaleString()} sections.`,
          evidence: `${words.toLocaleString()} words`,
        },
      ],
      trendsAndPatterns: [],
      anomaliesAndRisks: [],
      numericalEvidence: [
        { metric: "Words", value: words.toLocaleString(), context: "Total extracted word count" },
        { metric: "Characters", value: trimmed.length.toLocaleString(), context: "Total readable text" },
        { metric: "Paragraphs", value: paragraphs.toLocaleString(), context: "Non-empty blocks" },
      ],
      conclusions:
        "All figures above are directly calculated from the extracted document text. Connect an optional AI provider later for abstractive prose summarization.",
      recommendations: [
        {
          action: "Use keyword questions in Chat",
          rationale: "Ask about specific topics or clauses to extract exact matching lines from this document.",
          priority: "medium",
        },
      ],
      recommendedCharts: [],
    };
    return {
      ...storyBase,
      markdown: formatStoryMarkdown(storyBase),
    };
  }

  const numericFields = profile.fields.filter((f) => f.type === "number");
  const dateFields = profile.fields.filter((f) => f.type === "date");
  const catFields = profile.fields.filter((f) => f.type === "text" || f.type === "boolean");
  const primaryMetric = numericFields[0];
  const completeness = Math.max(0, Math.round((100 - profile.missingPct) * 100) / 100);

  const storyTitle = primaryMetric
    ? `${baseName}: ${primaryMetric.name} & Performance Data Story`
    : `${baseName}: Dataset Profile & Findings`;

  const dateSpan =
    dateFields[0]?.minDate && dateFields[0]?.maxDate
      ? ` spanning ${dateFields[0].minDate} to ${dateFields[0].maxDate}`
      : "";

  const subtitle = `Evidence-based narrative calculated from ${profile.rows.toLocaleString()} rows and ${profile.columns} columns${dateSpan}`;

  const introduction = [
    `This data story analyzes **${title}**, comprising ${profile.rows.toLocaleString()} records across ${profile.columns} columns (${numericFields.length} numeric, ${dateFields.length} date, and ${catFields.length} categorical/text fields)${dateSpan}.`,
    `Overall dataset completeness is ${completeness}% (${profile.missing.toLocaleString()} missing cells and ${profile.duplicates.toLocaleString()} duplicate rows).`,
    `Every number, trend, correlation, and anomaly reported below is computed directly from the uploaded dataset.`,
  ].join(" ");

  const keyFindings: DataStoryStructure["keyFindings"] = [];

  if (primaryMetric) {
    keyFindings.push({
      headline: `${primaryMetric.name} Spans ${fmt(primaryMetric.min)} to ${fmt(primaryMetric.max)}`,
      detail: `Across ${primaryMetric.count.toLocaleString()} non-empty records, ${primaryMetric.name} totals ${fmt(primaryMetric.sum)} with an average of ${fmt(primaryMetric.mean)} and a median of ${fmt(primaryMetric.median)} (standard deviation ${fmt(primaryMetric.stdDev)}).`,
      evidence: `Total: ${fmt(primaryMetric.sum)} · Mean: ${fmt(primaryMetric.mean)} · Median: ${fmt(primaryMetric.median)}`,
    });
  }

  if (profile.groupBreakdowns[0]) {
    const gb = profile.groupBreakdowns[0];
    const top = gb.groups[0];
    const runnerUp = gb.groups[1];
    if (top) {
      keyFindings.push({
        headline: `${top.label} Leads ${gb.metricColumn} by ${gb.groupColumn}`,
        detail: `${top.label} accounts for ${top.sharePct}% of total ${gb.metricColumn} (${fmt(top.sum)} across ${top.count} rows, mean ${fmt(top.mean)})${
          runnerUp
            ? `, ahead of ${runnerUp.label} at ${fmt(runnerUp.sum)} (${runnerUp.sharePct}%).`
            : "."
        }`,
        evidence: `${top.label}: ${fmt(top.sum)} (${top.sharePct}% share)`,
      });
    }
  }

  if (profile.correlations[0]) {
    const corr = profile.correlations[0];
    keyFindings.push({
      headline: `${corr.strength[0]?.toUpperCase()}${corr.strength.slice(1)} ${corr.direction} Relationship Between ${corr.colA} and ${corr.colB}`,
      detail: `Across ${corr.sampleSize.toLocaleString()} paired records, ${corr.colA} and ${corr.colB} exhibit a Pearson correlation coefficient of r = ${corr.r}, indicating that increases in ${corr.colA} are associated with ${corr.direction === "positive" ? "higher" : "lower"} ${corr.colB}.`,
      evidence: `Pearson r = ${corr.r} (n = ${corr.sampleSize.toLocaleString()})`,
    });
  }

  if (profile.trends[0]) {
    const t = profile.trends[0];
    const deltaLabel =
      t.changePct !== null ? `${t.changePct >= 0 ? "+" : ""}${t.changePct}%` : "N/A";
    keyFindings.push({
      headline: `${t.metricColumn} Shows a ${t.direction[0]?.toUpperCase()}${t.direction.slice(1)} Trajectory Over Time`,
      detail: `From ${t.startPeriod} (${fmt(t.startValue)}) to ${t.endPeriod} (${fmt(t.endValue)}), ${t.metricColumn} changed by ${deltaLabel}, peaking in ${t.peakPeriod} at ${fmt(t.peakValue)}.`,
      evidence: `${t.startPeriod} → ${t.endPeriod}: ${deltaLabel}`,
    });
  }

  if (keyFindings.length === 0) {
    const topText = catFields[0];
    keyFindings.push({
      headline: "Categorical & Structural Overview",
      detail: topText
        ? `Column "${topText.name}" contains ${topText.unique.toLocaleString()} unique values${topText.topValues[0] ? `, led by "${topText.topValues[0].value}" (${topText.topValues[0].percentage}%)` : ""}.`
        : `The dataset contains ${profile.rows.toLocaleString()} rows across ${profile.columns} columns.`,
      evidence: `${profile.rows.toLocaleString()} rows · ${profile.columns} columns`,
    });
  }

  const trendsAndPatterns: DataStoryStructure["trendsAndPatterns"] = [
    ...profile.trends.map((t) => ({
      title: `${t.metricColumn} over ${t.dateColumn}`,
      description: `Moved from ${fmt(t.startValue)} in ${t.startPeriod} to ${fmt(t.endValue)} in ${t.endPeriod}. Peak: ${t.peakPeriod} (${fmt(t.peakValue)}); trough: ${t.troughPeriod} (${fmt(t.troughValue)}).`,
      metric:
        t.changePct !== null
          ? `${t.changePct >= 0 ? "+" : ""}${t.changePct}% (${t.direction})`
          : t.direction,
    })),
    ...profile.correlations.slice(0, 3).map((c) => ({
      title: `${c.colA} ↔ ${c.colB}`,
      description: `Calculated across ${c.sampleSize.toLocaleString()} valid pairs showing a ${c.strength} ${c.direction} linear association.`,
      metric: `r = ${c.r}`,
    })),
    ...profile.groupBreakdowns.slice(0, 2).map((gb) => {
      const top = gb.groups[0]!;
      return {
        title: `Segment concentration in ${gb.groupColumn}`,
        description: `Top group "${top.label}" generates ${fmt(top.sum)} in ${gb.metricColumn} across ${gb.groups.length} distinct categories.`,
        metric: `${top.sharePct}% top share`,
      };
    }),
  ].slice(0, 6);

  const anomaliesAndRisks: DataStoryStructure["anomaliesAndRisks"] = [];
  for (const field of profile.fields.filter((f) => f.anomalies.length > 0).slice(0, 4)) {
    const worst = field.anomalies[0]!;
    anomaliesAndRisks.push({
      observation: `${field.anomalies.length} outlier${field.anomalies.length === 1 ? "" : "s"} in ${field.name}`,
      impact: `Most extreme value is ${fmt(worst.value)} at row ${worst.row} (z-score ${worst.zScore} vs mean ${fmt(field.mean)}). Verify whether this represents a genuine spike or a data-entry error.`,
    });
  }
  if (profile.missing > 0) {
    const topMissing = [...profile.fields]
      .filter((f) => f.missing > 0)
      .sort((a, b) => b.missing - a.missing)
      .slice(0, 3);
    anomaliesAndRisks.push({
      observation: `${profile.missing.toLocaleString()} missing cells (${profile.missingPct}%)`,
      impact: `Concentrated in ${topMissing.map((f) => `${f.name} (${f.missingPct}%)`).join(", ")}. Aggregations exclude blank cells.`,
    });
  }
  if (profile.duplicates > 0) {
    anomaliesAndRisks.push({
      observation: `${profile.duplicates.toLocaleString()} duplicate row${profile.duplicates === 1 ? "" : "s"}`,
      impact: "Repeated identical records can inflate sums and counts until deduplicated.",
    });
  }

  const numericalEvidence: DataStoryStructure["numericalEvidence"] = [
    {
      metric: "Rows Analyzed",
      value: profile.rows.toLocaleString(),
      context: `Across ${profile.columns} columns`,
    },
    {
      metric: "Data Completeness",
      value: `${completeness}%`,
      context: `${profile.missing.toLocaleString()} missing · ${profile.duplicates.toLocaleString()} duplicates`,
    },
    ...numericFields.slice(0, 3).map((f) => ({
      metric: `${f.name} (Mean / Total)`,
      value: `${fmt(f.mean)}`,
      context: `Total ${fmt(f.sum)} · Range ${fmt(f.min)} to ${fmt(f.max)}`,
    })),
    ...(profile.correlations[0]
      ? [
          {
            metric: `Top Correlation`,
            value: `r = ${profile.correlations[0].r}`,
            context: `${profile.correlations[0].colA} vs ${profile.correlations[0].colB}`,
          },
        ]
      : []),
  ].slice(0, 6);

  const recommendations: DataStoryStructure["recommendations"] = [];
  if (profile.duplicates > 0 || profile.missing > 0) {
    recommendations.push({
      action: "Clean duplicate and blank records before executive reporting",
      rationale: `Removing ${profile.duplicates} duplicate rows and auditing ${profile.missing} missing cells will improve metric accuracy.`,
      priority: "high",
    });
  }
  if (profile.anomalies > 0) {
    recommendations.push({
      action: "Audit statistical outliers flagged in numeric columns",
      rationale: `${profile.anomalies} values deviated significantly from their column averages and can skew mean calculations.`,
      priority: "high",
    });
  }
  if (profile.groupBreakdowns[0]?.groups[0]) {
    const gb = profile.groupBreakdowns[0];
    const top = gb.groups[0]!;
    recommendations.push({
      action: `Deep-dive into top segment "${top.label}" in ${gb.groupColumn}`,
      rationale: `At ${top.sharePct}% of total ${gb.metricColumn}, understanding what drives "${top.label}" offers the highest leverage.`,
      priority: "medium",
    });
  }
  if (profile.correlations[0]) {
    const corr = profile.correlations[0];
    recommendations.push({
      action: `Monitor ${corr.colA} as a leading indicator for ${corr.colB}`,
      rationale: `Their ${corr.strength} ${corr.direction} correlation (r = ${corr.r}) suggests tracking both metrics together in the Data Visualizer.`,
      priority: "medium",
    });
  }
  if (recommendations.length === 0) {
    recommendations.push({
      action: "Explore custom slice-and-dice views in the Data Visualizer",
      rationale: "Your dataset is clean and complete; interactive charts and natural-language Q&A can surface granular insights.",
      priority: "low",
    });
  }

  const conclusions = [
    `Based on complete calculations across all ${profile.rows.toLocaleString()} records, ${title} is ${completeness}% complete`,
    primaryMetric
      ? ` with ${primaryMetric.name} averaging ${fmt(primaryMetric.mean)} (median ${fmt(primaryMetric.median)})`
      : "",
    profile.trends[0]
      ? ` and following a ${profile.trends[0].direction} trend over ${profile.trends[0].dateColumn}`
      : "",
    profile.anomalies > 0
      ? `. ${profile.anomalies} statistical anomalies warrant targeted review before acting on aggregate averages.`
      : ". No extreme numeric anomalies were detected.",
  ].join("");

  const storyBase: Omit<DataStoryStructure, "markdown"> = {
    title: storyTitle,
    subtitle,
    introduction,
    keyFindings,
    trendsAndPatterns,
    anomaliesAndRisks,
    numericalEvidence,
    conclusions,
    recommendations,
    recommendedCharts: profile.recommendedCharts,
  };

  return {
    ...storyBase,
    markdown: formatStoryMarkdown(storyBase),
  };
}

export function formatStoryMarkdown(story: Omit<DataStoryStructure, "markdown">): string {
  const lines: string[] = [
    `## ${story.title}`,
    story.subtitle ? `_${story.subtitle}_` : "",
    "",
    "### Introduction & Dataset Overview",
    story.introduction,
    "",
    "### Key Findings",
    ...story.keyFindings.map(
      (f, idx) => `${idx + 1}. **${f.headline}** — ${f.detail} _(Evidence: ${f.evidence})_`,
    ),
  ];

  if (story.trendsAndPatterns.length > 0) {
    lines.push(
      "",
      "### Important Trends & Patterns",
      ...story.trendsAndPatterns.map((t) => `- **${t.title}** (${t.metric}): ${t.description}`),
    );
  }

  if (story.numericalEvidence.length > 0) {
    lines.push(
      "",
      "### Supporting Numerical Evidence",
      "| Metric | Value | Context |",
      "| --- | --- | --- |",
      ...story.numericalEvidence.map((n) => `| ${n.metric} | ${n.value} | ${n.context} |`),
    );
  }

  if (story.anomaliesAndRisks.length > 0) {
    lines.push(
      "",
      "### Anomalies & Data Quality Caveats",
      ...story.anomaliesAndRisks.map((a) => `- **${a.observation}**: ${a.impact}`),
    );
  }

  lines.push(
    "",
    "### Conclusions & Recommendations",
    story.conclusions,
    "",
    ...story.recommendations.map(
      (r, idx) => `${idx + 1}. **[${r.priority.toUpperCase()}] ${r.action}** — ${r.rationale}`,
    ),
  );

  return lines.join("\n");
}

function answerTextDocumentQuestion(prompt: string, title: string, text: string): string {
  const tokens = normalizeToken(prompt)
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !["what", "show", "about", "this", "that", "from", "with", "does", "have", "find", "tell"].includes(t));

  const segments = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (tokens.length > 0) {
    const scored = segments
      .map((line) => {
        const lower = line.toLowerCase();
        const hits = tokens.filter((t) => lower.includes(t)).length;
        return { line, hits };
      })
      .filter((item) => item.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 6);

    if (scored.length > 0) {
      return [
        `## Matching Excerpts from ${title}`,
        `_Calculated keyword search across ${segments.length.toLocaleString()} lines._`,
        "",
        ...scored.map((s) => `- ${s.line.slice(0, 350)}`),
      ].join("\n");
    }
  }

  return buildTextDocumentAnalysis(title, text);
}

function answerTabularQuestion(
  prompt: string,
  title: string,
  dataset: Dataset,
  profile: DatasetProfile,
  mode: "chat" | "report" | "recommendation",
): { content: string; chart?: RecommendedChartSpec | undefined; evidenceUsed: string[] } {
  const q = prompt.toLowerCase();
  const numericFields = profile.fields.filter((f) => f.type === "number");
  const catFields = profile.fields.filter((f) => f.type === "text" || f.type === "boolean");
  const dateFields = profile.fields.filter((f) => f.type === "date");

  const mentionedCols = findMentionedColumns(prompt, dataset.columns);
  const mentionedNumeric = mentionedCols.filter((c) => numericFields.some((f) => f.name === c));
  const mentionedCat = mentionedCols.filter((c) => catFields.some((f) => f.name === c));
  const mentionedDate = mentionedCols.filter((c) => dateFields.some((f) => f.name === c));

  // Mode: chart recommendations
  if (
    mode === "recommendation" ||
    /\b(chart|plot|graph|visual|visualiz|recommend.*chart|which chart|best chart)\b/.test(q)
  ) {
    const recs = profile.recommendedCharts;
    if (recs.length === 0) {
      return {
        content: `## Chart Recommendations for ${title}\n\nNo numeric columns were detected for plotting quantitative charts. Add at least one numeric column to generate bar, line, area, pie, or scatter plots.`,
        evidenceUsed: ["column schema"],
      };
    }
    const content = [
      `## Recommended Visualizations for ${title}`,
      `_Generated directly from column types, cardinality, date spans, and Pearson correlations across all ${profile.rows.toLocaleString()} rows._`,
      "",
      "| Chart Title | Type | X Axis | Y Axis | Rationale |",
      "| --- | --- | --- | --- | --- |",
      ...recs.map((r) => `| ${r.title} | \`${r.type}\` | \`${r.x}\` | \`${r.y}\` | ${r.reason} |`),
    ].join("\n");
    return {
      content,
      chart: recs[0],
      evidenceUsed: ["column types", "cardinality", "correlations"],
    };
  }

  // Mode: full executive report
  if (mode === "report" && !/\b(anomal|outlier|correlat|trend|segment|category)\b/.test(q)) {
    return {
      content: buildCalculatedAnalysisMarkdown(title, dataset, profile),
      chart: profile.recommendedCharts[0],
      evidenceUsed: ["full statistical profile"],
    };
  }

  // Intent 1: Correlations / variable relationships
  if (/\b(correlat|relationship|relate|related|linked|driver|scatter|association|vs\.?|versus)\b/.test(q)) {
    if (mentionedNumeric.length >= 2) {
      const colA = mentionedNumeric[0]!;
      const colB = mentionedNumeric[1]!;
      const pair = computePairCorrelation(dataset, colA, colB);
      if (pair) {
        return {
          content: [
            `## Relationship Between ${colA} and ${colB}`,
            `- **Pearson Correlation (r):** **${pair.r}** (${pair.strength} ${pair.direction})`,
            `- **Valid Paired Records:** ${pair.sampleSize.toLocaleString()} of ${profile.rows.toLocaleString()} rows`,
            `- **Interpretation:** Higher values of **${colA}** are ${pair.direction === "positive" ? "positively" : "inversely"} associated with **${colB}** (${pair.strength} linear relationship).`,
          ].join("\n"),
          chart: {
            id: `qa-scatter-${colA}-${colB}`,
            title: `${colB} vs ${colA} (r = ${pair.r})`,
            type: "scatter",
            x: colA,
            y: colB,
            reason: `Scatter plot of paired numeric observations between ${colA} and ${colB}.`,
          },
          evidenceUsed: [`Pearson r(${colA}, ${colB})`],
        };
      }
    }

    if (profile.correlations.length > 0) {
      const top = profile.correlations[0]!;
      const content = [
        `## Calculated Variable Relationships in ${title}`,
        `_Pearson correlation coefficients computed across all ${profile.rows.toLocaleString()} rows._`,
        "",
        "| Variable A | Variable B | Pearson r | Strength & Direction | Sample Size |",
        "| --- | --- | --- | --- | --- |",
        ...profile.correlations.map(
          (c) =>
            `| ${c.colA} | ${c.colB} | ${c.r} | ${c.strength} ${c.direction} | ${c.sampleSize.toLocaleString()} |`,
        ),
      ].join("\n");
      return {
        content,
        chart: {
          id: `qa-scatter-${top.colA}-${top.colB}`,
          title: `${top.colB} vs ${top.colA} (r = ${top.r})`,
          type: "scatter",
          x: top.colA,
          y: top.colB,
          reason: `Visualizes the strongest detected correlation (r = ${top.r}).`,
        },
        evidenceUsed: ["Pearson correlation matrix"],
      };
    }

    return {
      content: `## Correlations in ${title}\n\nNo strong or moderate linear correlations (|r| ≥ 0.2) were found among the numeric columns in this dataset.`,
      evidenceUsed: ["Pearson correlation matrix"],
    };
  }

  // Intent 2: Anomalies, outliers, missing values, duplicates, data quality
  if (/\b(anomal|outlier|unusual|spike|missing|null|blank|empty|duplicate|quality|clean)\b/.test(q)) {
    const anomalyFields = profile.fields.filter((f) => f.anomalies.length > 0);
    const missingFields = profile.fields.filter((f) => f.missing > 0);
    const lines: string[] = [
      `## Data Quality & Anomaly Report for ${title}`,
      `- **Total Rows:** ${profile.rows.toLocaleString()}`,
      `- **Missing Cells:** ${profile.missing.toLocaleString()} (${profile.missingPct}% of all cells)`,
      `- **Duplicate Rows:** ${profile.duplicates.toLocaleString()}`,
      `- **Statistical Outliers Detected:** ${profile.anomalies.toLocaleString()}`,
    ];

    if (missingFields.length > 0) {
      lines.push(
        "",
        "### Columns With Missing Values",
        "| Column | Missing Count | Missing % |",
        "| --- | --- | --- |",
        ...missingFields.map((f) => `| ${f.name} | ${f.missing.toLocaleString()} | ${f.missingPct}% |`),
      );
    }

    if (anomalyFields.length > 0) {
      lines.push(
        "",
        "### Detected Numeric Outliers (Z-Score & IQR)",
        "| Column | Row # | Value | Column Mean | Z-Score | Method |",
        "| --- | --- | --- | --- | --- | --- |",
        ...anomalyFields.flatMap((f) =>
          f.anomalies
            .slice(0, 8)
            .map(
              (a) =>
                `| ${f.name} | ${a.row} | ${fmt(a.value)} | ${fmt(f.mean)} | ${a.zScore} | ${a.method} |`,
            ),
        ),
      );
    } else {
      lines.push("", "No extreme numeric outliers exceeded the Z-score (> 3σ) or IQR thresholds.");
    }

    return {
      content: lines.join("\n"),
      evidenceUsed: ["missing counts", "duplicate detection", "Z-score/IQR outlier scan"],
    };
  }

  // Intent 3: Time-series trends / growth / change over time
  if (/\b(trend|over time|growth|change|peak|trough|lowest|highest month|timeline|chronolog|season)\b/.test(q) && dateFields.length > 0) {
    const targetMetric = mentionedNumeric[0] ?? numericFields[0]?.name;
    const targetDate = mentionedDate[0] ?? dateFields[0]?.name;
    const matchedTrends =
      targetMetric
        ? profile.trends.filter((t) => t.metricColumn === targetMetric)
        : profile.trends;
    const trendsToShow = matchedTrends.length > 0 ? matchedTrends : profile.trends;

    if (trendsToShow.length > 0) {
      const primary = trendsToShow[0]!;
      const content = [
        `## Time-Series Trends in ${title}`,
        "| Metric | Date Column | Start → End | % Change | Direction | Peak Period | Trough Period |",
        "| --- | --- | --- | --- | --- | --- | --- |",
        ...trendsToShow.map(
          (t) =>
            `| ${t.metricColumn} | ${t.dateColumn} | ${fmt(t.startValue)} → ${fmt(t.endValue)} | ${t.changePct !== null ? `${t.changePct >= 0 ? "+" : ""}${t.changePct}%` : "—"} | ${t.direction} | ${t.peakPeriod} (${fmt(t.peakValue)}) | ${t.troughPeriod} (${fmt(t.troughValue)}) |`,
        ),
      ].join("\n");

      return {
        content,
        chart: {
          id: `qa-line-${targetDate ?? primary.dateColumn}-${primary.metricColumn}`,
          title: `${primary.metricColumn} over ${targetDate ?? primary.dateColumn}`,
          type: "line",
          x: targetDate ?? primary.dateColumn,
          y: primary.metricColumn,
          reason: `Shows chronological movement of ${primary.metricColumn} across ${targetDate ?? primary.dateColumn}.`,
        },
        evidenceUsed: ["chronological aggregation"],
      };
    }
  }

  // Intent 4: Specific value filter lookup (e.g., "what is the total revenue for North?")
  const filterMatch = findMatchingFilterValue(prompt, dataset, profile);
  if (filterMatch) {
    const subset = dataset.rows.filter(
      (r) => String(r[filterMatch.column] ?? "").trim().toLowerCase() === filterMatch.value.toLowerCase(),
    );
    const metricsToCompute = mentionedNumeric.length > 0 ? mentionedNumeric : numericFields.slice(0, 4).map((f) => f.name);
    const rowsTable = metricsToCompute.map((m) => {
      const vals = subset.map((r) => numberValue(r[m])).filter((v): v is number => v !== null);
      const sum = vals.reduce((a, b) => a + b, 0);
      const mean = vals.length > 0 ? sum / vals.length : null;
      const min = vals.length > 0 ? Math.min(...vals) : null;
      const max = vals.length > 0 ? Math.max(...vals) : null;
      return `| ${m} | ${vals.length.toLocaleString()} | ${fmt(sum)} | ${fmt(mean)} | ${fmt(min)} | ${fmt(max)} |`;
    });

    const shareOfRows = profile.rows > 0 ? Math.round((subset.length / profile.rows) * 1000) / 10 : 0;
    const content = [
      `## Filtered Results: ${filterMatch.column} = "${filterMatch.value}"`,
      `- **Matching Rows:** **${subset.length.toLocaleString()}** of ${profile.rows.toLocaleString()} rows (${shareOfRows}% of dataset)`,
      ...(rowsTable.length > 0
        ? [
            "",
            "| Numeric Column | Count | Total | Average | Min | Max |",
            "| --- | --- | --- | --- | --- | --- |",
            ...rowsTable,
          ]
        : []),
    ].join("\n");

    const chartMetric = metricsToCompute[0];
    return {
      content,
      chart: chartMetric
        ? {
            id: `qa-bar-${filterMatch.column}-${chartMetric}`,
            title: `${chartMetric} by ${filterMatch.column}`,
            type: "bar",
            x: filterMatch.column,
            y: chartMetric,
            reason: `Compares "${filterMatch.value}" against all other ${filterMatch.column} categories.`,
          }
        : undefined,
      evidenceUsed: [`row filter (${filterMatch.column} = ${filterMatch.value})`],
    };
  }

  // Intent 5: Group-by / breakdown / top / bottom / compare by category
  const wantsBreakdown =
    /\b(by |per |breakdown|group|segment|category|compare|comparison|top|highest|largest|most|bottom|lowest|smallest|best|worst|rank|share|distribution)\b/.test(
      q,
    ) || (mentionedCat.length > 0 && mentionedNumeric.length > 0);

  if (wantsBreakdown && numericFields.length > 0) {
    const groupCol =
      mentionedCat[0] ??
      catFields.find((f) => f.unique >= 2 && f.unique <= 30)?.name ??
      catFields[0]?.name;
    const metricCol = mentionedNumeric[0] ?? numericFields[0]!.name;

    if (groupCol) {
      const grouped = groupByMetric(dataset, groupCol, metricCol);
      const wantsBottom = /\b(bottom|lowest|smallest|least|worst|minimum)\b/.test(q);
      const ordered = wantsBottom ? [...grouped].reverse() : grouped;
      const topLimitMatch = q.match(/\b(?:top|bottom|first|last)\s+(\d{1,2})\b/);
      const limit = topLimitMatch ? Math.min(20, Math.max(1, Number(topLimitMatch[1]))) : 12;
      const slice = ordered.slice(0, limit);

      if (slice.length > 0) {
        const leader = slice[0]!;
        const content = [
          `## ${metricCol} by ${groupCol}${wantsBottom ? " (Lowest First)" : ""}`,
          `_Calculated across all ${profile.rows.toLocaleString()} rows in ${title}._`,
          "",
          `The ${wantsBottom ? "lowest" : "leading"} **${groupCol}** is **${leader.label}** with total **${metricCol}** of **${fmt(leader.sum)}** (${leader.sharePct}% share, average **${fmt(leader.mean)}** across ${leader.count} rows).`,
          "",
          `| ${groupCol} | Rows | Total ${metricCol} | Average | Min | Max | Share |`,
          `| --- | --- | --- | --- | --- | --- | --- |`,
          ...slice.map(
            (g) =>
              `| ${g.label} | ${g.count.toLocaleString()} | ${fmt(g.sum)} | ${fmt(g.mean)} | ${fmt(g.min)} | ${fmt(g.max)} | ${g.sharePct}% |`,
          ),
        ].join("\n");

        const usePie = /\b(share|pie|proportion|percent)\b/.test(q) && grouped.length <= 8 && grouped.every((g) => g.sum >= 0);
        return {
          content,
          chart: {
            id: `qa-${usePie ? "pie" : "bar"}-${groupCol}-${metricCol}`,
            title: `${metricCol} by ${groupCol}`,
            type: usePie ? "pie" : "bar",
            x: groupCol,
            y: metricCol,
            reason: `Aggregates ${metricCol} across ${groupCol} categories.`,
          },
          evidenceUsed: [`group-by aggregation (${groupCol} × ${metricCol})`],
        };
      }
    }
  }

  // Intent 6: Direct numeric column statistics (sum, average, median, min, max, count)
  if (
    mentionedNumeric.length > 0 ||
    /\b(sum|total|average|avg|mean|median|min|minimum|max|maximum|std|standard deviation|how many|count)\b/.test(q)
  ) {
    const targetFields: FieldProfile[] =
      mentionedNumeric.length > 0
        ? numericFields.filter((f) => mentionedNumeric.includes(f.name))
        : numericFields;

    if (targetFields.length > 0) {
      const content = [
        `## Computed Numeric Metrics for ${title}`,
        `_Exact statistics calculated across all **${profile.rows.toLocaleString()}** rows._`,
        "",
        "| Column | Count | Total (Sum) | Mean | Median | Min | Max | Std Dev |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        ...targetFields.map(
          (f) =>
            `| ${f.name} | ${f.count.toLocaleString()} | ${fmt(f.sum)} | ${fmt(f.mean)} | ${fmt(f.median)} | ${fmt(f.min)} | ${fmt(f.max)} | ${fmt(f.stdDev)} |`,
        ),
      ].join("\n");

      const chartSpec = profile.recommendedCharts.find((c) => targetFields.some((f) => f.name === c.y)) ?? profile.recommendedCharts[0];
      return {
        content,
        chart: chartSpec,
        evidenceUsed: targetFields.map((f) => `column stats(${f.name})`),
      };
    }
  }

  // Intent 7: Schema / columns / row count questions
  if (/\b(column|field|schema|structure|how many row|size|header)\b/.test(q)) {
    const content = [
      `## Schema & Structure of ${title}`,
      `- **Rows:** ${profile.rows.toLocaleString()}`,
      `- **Columns:** ${profile.columns}`,
      "",
      "| Column | Detected Type | Non-Empty | Missing | Unique Values |",
      "| --- | --- | --- | --- | --- |",
      ...profile.fields.map(
        (f) =>
          `| ${f.name} | ${f.type} | ${f.count.toLocaleString()} | ${f.missing} (${f.missingPct}%) | ${f.unique.toLocaleString()} |`,
      ),
    ].join("\n");
    return {
      content,
      evidenceUsed: ["dataset schema"],
    };
  }

  // Default: comprehensive calculated summary answering the prompt with real stats
  return {
    content: buildCalculatedAnalysisMarkdown(title, dataset, profile),
    chart: profile.recommendedCharts[0],
    evidenceUsed: ["complete statistical profile"],
  };
}

export class LocalCalculatedProvider implements InsightProvider {
  readonly id = "local-calculated";
  readonly name = "Built-in Statistical Engine";
  readonly mode = "calculated" as const;
  readonly description =
    "Deterministic server-side statistical analysis, storytelling, and natural-language Q&A computed directly from your uploaded dataset with zero external API keys required.";

  isConfigured(): boolean {
    return true;
  }

  async analyze(ctx: ProviderContext): Promise<AnalysisOutput> {
    if (!ctx.dataset) {
      return {
        content: buildTextDocumentAnalysis(ctx.title, ctx.text ?? ""),
        origin: this.mode,
        providerId: this.id,
        providerName: this.name,
      };
    }

    const profile = ctx.profile ?? computeProfile(ctx.dataset);
    return {
      content: buildCalculatedAnalysisMarkdown(ctx.title, ctx.dataset, profile),
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
    };
  }

  async generateStory(ctx: ProviderContext): Promise<StoryOutput> {
    const profile = ctx.dataset ? (ctx.profile ?? computeProfile(ctx.dataset)) : undefined;
    const story = buildCalculatedDataStory(ctx.title, ctx.dataset, profile, ctx.text);
    return {
      story,
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
    };
  }

  async answerQuestion(
    prompt: string,
    ctx: ProviderContext,
    mode: "chat" | "report" | "recommendation",
  ): Promise<QuestionAnswerOutput> {
    if (!ctx.dataset && !ctx.text) {
      return {
        content: [
          "## Upload a Dataset to Begin",
          "No dataset or document is attached to this chat yet. Upload a **CSV**, **Excel (.xlsx/.xls)**, **PDF**, **DOCX**, or **TXT** file and ask questions like:",
          '- _"What are the key trends and patterns in this data?"_',
          '- _"Show total sales by region and highlight the top segment."_',
          '- _"Are there any anomalies, outliers, or missing values?"_',
          '- _"What is the correlation between numeric columns?"_',
        ].join("\n"),
        origin: this.mode,
        providerId: this.id,
        providerName: this.name,
        evidenceUsed: [],
      };
    }

    if (!ctx.dataset) {
      return {
        content: answerTextDocumentQuestion(prompt, ctx.title, ctx.text ?? ""),
        origin: this.mode,
        providerId: this.id,
        providerName: this.name,
        evidenceUsed: ["document text search"],
      };
    }

    const profile = ctx.profile ?? computeProfile(ctx.dataset);
    const result = answerTabularQuestion(prompt, ctx.title, ctx.dataset, profile, mode);
    return {
      content: result.content,
      origin: this.mode,
      providerId: this.id,
      providerName: this.name,
      chart: result.chart,
      evidenceUsed: result.evidenceUsed,
    };
  }
}

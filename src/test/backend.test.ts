// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import * as XLSX from "xlsx";
import { computeProfile, compareDatasetsServer } from "../../server/lib/analytics.ts";
import { parseCsvBuffer, parseUploadedBuffer } from "../../server/lib/parser.ts";
import { registerProvider, resolveProvider } from "../../server/lib/providers/registry.ts";
import type { InsightProvider } from "../../server/lib/providers/types.ts";
import { createApiRouter } from "../../server/routes/api.ts";

describe("Backend CSV & Excel parsing and analytics engine", () => {
  const sampleCsv = [
    "Date,Region,Revenue,Units,Cost",
    "2026-01-01,North,1000,10,400",
    "2026-02-01,North,1200,12,480",
    "2026-03-01,South,1500,15,600",
    "2026-04-01,South,1800,18,720",
    "2026-05-01,West,2000,20,800",
    "2026-06-01,West,2200,22,880",
    "2026-07-01,East,2400,24,960",
    "2026-08-01,East,2600,26,1040",
    "2026-09-01,North,2800,28,1120",
    "2026-10-01,South,3000,30,1200",
    "2026-11-01,West,25000,250,10000",
  ].join("\n");

  it("parses CSV and computes accurate statistics, correlations, trends, anomalies, and charts", () => {
    const dataset = parseCsvBuffer(sampleCsv);
    expect(dataset.columns).toEqual(["Date", "Region", "Revenue", "Units", "Cost"]);
    expect(dataset.rows.length).toBe(11);

    const profile = computeProfile(dataset);
    expect(profile.rows).toBe(11);
    expect(profile.columns).toBe(5);
    expect(profile.missing).toBe(0);

    const revField = profile.fields.find((f) => f.name === "Revenue");
    expect(revField?.type).toBe("number");
    expect(revField?.min).toBe(1000);
    expect(revField?.max).toBe(25000);
    expect(revField?.anomalies.length).toBeGreaterThanOrEqual(1);
    expect(revField?.anomalies[0]?.value).toBe(25000);

    const revUnitsCorr = profile.correlations.find(
      (c) =>
        (c.colA === "Revenue" && c.colB === "Units") ||
        (c.colA === "Units" && c.colB === "Revenue"),
    );
    expect(revUnitsCorr?.r).toBe(1);
    expect(revUnitsCorr?.strength).toBe("strong");

    expect(profile.trends.length).toBeGreaterThan(0);
    expect(profile.trends[0]?.direction).toBe("upward");

    expect(profile.recommendedCharts.length).toBeGreaterThan(0);
    for (const chart of profile.recommendedCharts) {
      expect(dataset.columns).toContain(chart.x);
      expect(dataset.columns).toContain(chart.y);
    }
  });

  it("parses real Excel (.xlsx) workbooks cleanly", async () => {
    const ws = XLSX.utils.json_to_sheet([
      { Month: "2026-01-01", Category: "SaaS", Sales: 4500, Margin: 72 },
      { Month: "2026-02-01", Category: "Services", Sales: 3200, Margin: 55 },
      { Month: "2026-03-01", Category: "SaaS", Sales: 5900, Margin: 76 },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Q1Sales");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = await parseUploadedBuffer("q1-sales.xlsx", buffer);
    expect(parsed.type).toBe("xlsx");
    expect(parsed.activeSheet).toBe("Q1Sales");
    expect(parsed.dataset?.columns).toEqual(["Month", "Category", "Sales", "Margin"]);
    expect(parsed.dataset?.rows.length).toBe(3);
  });

  it("rejects empty or unsupported files", async () => {
    await expect(parseUploadedBuffer("empty.csv", Buffer.from(""))).rejects.toThrow(/empty/i);
    await expect(
      parseUploadedBuffer("malware.exe", Buffer.from("MZ")),
    ).rejects.toThrow(/unsupported/i);
  });

  it("compares two datasets accurately", () => {
    const dsA = parseCsvBuffer("Region,Revenue\nNorth,100\nSouth,200");
    const dsB = parseCsvBuffer("Region,Revenue\nNorth,150\nSouth,250\nWest,300");
    const diff = compareDatasetsServer(dsA, dsB);
    expect(diff.rowsA).toBe(2);
    expect(diff.rowsB).toBe(3);
    expect(diff.rowChange).toBe(1);
    expect(diff.commonColumns).toEqual(["Region", "Revenue"]);
    expect(diff.statistics[0]?.meanA).toBe(150);
    expect(diff.statistics[0]?.meanB).toBeCloseTo(233.33, 1);
  });

  it("supports registering a custom modular AI provider without rebuilding", () => {
    const mockPlugin: InsightProvider = {
      id: "custom-test-provider",
      name: "Custom Test Provider",
      mode: "ai-assisted",
      description: "Test plugin",
      isConfigured: () => true,
      analyze: async () => ({
        content: "custom",
        origin: "ai-assisted",
        providerId: "custom-test-provider",
        providerName: "Custom Test Provider",
      }),
      generateStory: async () => {
        throw new Error("not used");
      },
      answerQuestion: async () => ({
        content: "custom answer",
        origin: "ai-assisted",
        providerId: "custom-test-provider",
        providerName: "Custom Test Provider",
        evidenceUsed: [],
      }),
    };
    registerProvider(mockPlugin);
    const resolved = resolveProvider("custom-test-provider");
    expect(resolved.id).toBe("custom-test-provider");
    expect(resolved.mode).toBe("ai-assisted");

    // Default remains zero-key local calculated engine
    const defaultProvider = resolveProvider();
    expect(defaultProvider.id).toBe("local-calculated");
    expect(defaultProvider.mode).toBe("calculated");
  });
});

describe("Full-stack zero-key REST API workflow (upload → analyze → story → Q&A → charts → clean)", () => {
  let server: Server;
  let baseUrl: string;
  const createdRecords: { kind: string; id: string }[] = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: "10mb" }));
    app.use("/api", createApiRouter());
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const item of createdRecords) {
      await fetch(`${baseUrl}/api/workspace/records/${item.kind}/${item.id}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("reports local-calculated as default active provider without requiring an API key", async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      status: string;
      activeProvider: { id: string; mode: string };
      providers: { id: string; configured: boolean }[];
    };
    expect(health.status).toBe("ok");
    expect(health.activeProvider.id).toBe("local-calculated");
    expect(health.activeProvider.mode).toBe("calculated");
    expect(health.providers.some((p) => p.id === "local-calculated" && p.configured)).toBe(true);
  });

  it("uploads CSV, runs calculated analysis, generates structured data story, answers NL questions, and cleans dataset without any API key", async () => {
    const csv = [
      "Date,Region,Revenue,Units",
      "2026-01-01,North,1000,10",
      "2026-02-01,North,1500,15",
      "2026-03-01,South,2000,20",
      "2026-04-01,West,2500,25",
      "2026-05-01,East,3000,30",
      "2026-06-01,West,3500,35",
      "2026-07-01,North,4000,40",
      "2026-08-01,South,4500,45",
      "2026-09-01,East,5000,50",
      "2026-10-01,West,50000,500",
      "2026-10-01,West,50000,500",
    ].join("\n");

    const form = new FormData();
    form.append("file", new Blob([csv], { type: "text/csv" }), "sales-2026.csv");

    // 1. Upload
    const uploadRes = await fetch(`${baseUrl}/api/datasets/upload`, {
      method: "POST",
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as {
      record: { id: string; title: string };
      profile: { rows: number; duplicates: number; anomalies: number };
      recommendedCharts: { type: string; x: string; y: string }[];
    };
    const fileId = uploaded.record.id;
    createdRecords.push({ kind: "files", id: fileId });
    expect(uploaded.profile.rows).toBe(11);
    expect(uploaded.profile.duplicates).toBe(1);
    expect(uploaded.recommendedCharts.length).toBeGreaterThan(0);

    // 2. Calculated Analysis (no API key required)
    const analyzeRes = await fetch(`${baseUrl}/api/datasets/${fileId}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(analyzeRes.status).toBe(200);
    const analyzed = (await analyzeRes.json()) as {
      origin: string;
      providerId: string;
      content: string;
      analysisRecord: { id: string };
    };
    createdRecords.push({ kind: "analyses", id: analyzed.analysisRecord.id });
    expect(analyzed.origin).toBe("calculated");
    expect(analyzed.providerId).toBe("local-calculated");
    expect(analyzed.content).toContain("Revenue");
    expect(analyzed.content).toContain("Pearson");

    // 3. Structured Data Story (no API key required)
    const storyRes = await fetch(`${baseUrl}/api/datasets/${fileId}/story`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(storyRes.status).toBe(200);
    const storyData = (await storyRes.json()) as {
      origin: string;
      story: {
        title: string;
        introduction: string;
        keyFindings: { headline: string }[];
        numericalEvidence: { metric: string; value: string }[];
        recommendedCharts: { type: string; x: string; y: string }[];
      };
      reportRecord: { id: string };
    };
    createdRecords.push({ kind: "reports", id: storyData.reportRecord.id });
    expect(storyData.origin).toBe("calculated");
    expect(storyData.story.title.length).toBeGreaterThan(5);
    expect(storyData.story.keyFindings.length).toBeGreaterThan(0);
    expect(storyData.story.numericalEvidence.length).toBeGreaterThan(0);
    expect(storyData.story.recommendedCharts.length).toBeGreaterThan(0);

    // 4. Natural-Language Q&A: Group-by breakdown
    const groupRes = await fetch(`${baseUrl}/api/chat/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileId,
        prompt: "Show total Revenue by Region",
      }),
    });
    expect(groupRes.status).toBe(200);
    const groupAnswer = (await groupRes.json()) as {
      origin: string;
      content: string;
      chart?: { type: string; x: string; y: string };
    };
    expect(groupAnswer.origin).toBe("calculated");
    expect(groupAnswer.content).toContain("West");
    expect(groupAnswer.content).toContain("106,000"); // 2500 + 3500 + 50000 + 50000
    expect(groupAnswer.chart?.x).toBe("Region");
    expect(groupAnswer.chart?.y).toBe("Revenue");

    // 5. Natural-Language Q&A: Filtered subset
    const filterRes = await fetch(`${baseUrl}/api/chat/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileId,
        prompt: "What is the total Revenue for North?",
      }),
    });
    expect(filterRes.status).toBe(200);
    const filterAnswer = (await filterRes.json()) as { content: string };
    expect(filterAnswer.content).toContain("6,500"); // 1000 + 1500 + 4000

    // 6. Natural-Language Q&A: Correlation
    const corrRes = await fetch(`${baseUrl}/api/chat/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileId,
        prompt: "What is the correlation between Revenue and Units?",
      }),
    });
    expect(corrRes.status).toBe(200);
    const corrAnswer = (await corrRes.json()) as {
      content: string;
      chart?: { type: string };
    };
    expect(corrAnswer.content).toContain("1");
    expect(corrAnswer.chart?.type).toBe("scatter");

    // 7. Clean duplicate row on backend
    const cleanRes = await fetch(`${baseUrl}/api/datasets/${fileId}/clean`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duplicates: true, trim: true, emptyRows: true }),
    });
    expect(cleanRes.status).toBe(201);
    const cleaned = (await cleanRes.json()) as {
      record: { id: string };
      profile: { rows: number; duplicates: number };
    };
    createdRecords.push({ kind: "files", id: cleaned.record.id });
    expect(cleaned.profile.rows).toBe(10);
    expect(cleaned.profile.duplicates).toBe(0);
  });

  it("uploads an Excel (.xlsx) workbook and generates a calculated data story", async () => {
    const ws = XLSX.utils.json_to_sheet([
      { Month: "2026-01-01", Segment: "Enterprise", ARR: 120000, Churn: 2.1 },
      { Month: "2026-02-01", Segment: "SMB", ARR: 45000, Churn: 4.5 },
      { Month: "2026-03-01", Segment: "Enterprise", ARR: 138000, Churn: 1.9 },
      { Month: "2026-04-01", Segment: "SMB", ARR: 51000, Churn: 4.0 },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Metrics");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "saas-metrics.xlsx",
    );

    const uploadRes = await fetch(`${baseUrl}/api/datasets/upload`, {
      method: "POST",
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { record: { id: string } };
    createdRecords.push({ kind: "files", id: uploaded.record.id });

    const chartsRes = await fetch(`${baseUrl}/api/datasets/${uploaded.record.id}/charts`);
    expect(chartsRes.status).toBe(200);
    const charts = (await chartsRes.json()) as {
      origin: string;
      charts: { type: string; x: string; y: string }[];
    };
    expect(charts.origin).toBe("calculated");
    expect(charts.charts.length).toBeGreaterThan(0);

    const storyRes = await fetch(`${baseUrl}/api/datasets/${uploaded.record.id}/story`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(storyRes.status).toBe(200);
    const storyBody = (await storyRes.json()) as {
      origin: string;
      story: { title: string; keyFindings: unknown[] };
      reportRecord: { id: string };
    };
    createdRecords.push({ kind: "reports", id: storyBody.reportRecord.id });
    expect(storyBody.origin).toBe("calculated");
    expect(storyBody.story.keyFindings.length).toBeGreaterThan(0);
  });

  it("validates chat input cleanly", async () => {
    const badRes = await fetch(`${baseUrl}/api/chat/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "" }),
    });
    expect(badRes.status).toBe(400);
  });
});

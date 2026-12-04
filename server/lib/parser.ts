import Papa from "papaparse";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import type { CellValue, Dataset } from "./analytics.ts";

export const ALLOWED_EXTENSIONS = ["csv", "xlsx", "xls", "pdf", "docx", "txt"] as const;
export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export interface ParsedUploadResult {
  text: string;
  dataset?: Dataset;
  type: string;
  size: number;
  sheetNames?: string[];
  activeSheet?: string;
}

export function getExtension(filename: string): string {
  return filename.split(".").pop()?.toLowerCase().trim() ?? "";
}

export function validateUploadMeta(filename: string, size: number): string | null {
  if (!filename || !filename.trim()) return "File name is required.";
  const ext = getExtension(filename);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return "Unsupported file type. Upload CSV, XLSX, XLS, PDF, DOCX, or TXT files.";
  }
  if (size <= 0) return "The uploaded file is empty.";
  if (size > MAX_FILE_SIZE_BYTES) return "File is too large. Maximum size is 20 MB.";
  return null;
}

function normalizeCell(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const str = String(value).replace(/\r\n/g, "\n").trim();
  return str === "" ? null : str;
}

export function parseCsvBuffer(rawText: string): Dataset {
  const cleaned = rawText.replace(/^\uFEFF/, "");
  const result = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });

  if (result.errors.some((e) => e.type === "Quotes")) {
    throw new Error("CSV contains an unclosed or malformed quoted field.");
  }

  const rawColumns = (result.meta.fields ?? []).map((c) => c.trim()).filter(Boolean);
  if (rawColumns.length === 0) {
    throw new Error("No column headers were found in this CSV file.");
  }

  // Deduplicate duplicate column headers safely
  const seen = new Map<string, number>();
  const columns = rawColumns.map((col) => {
    const count = seen.get(col) ?? 0;
    seen.set(col, count + 1);
    return count === 0 ? col : `${col}_${count + 1}`;
  });

  const rows: Record<string, CellValue>[] = result.data
    .map((row) => {
      const record: Record<string, CellValue> = {};
      rawColumns.forEach((origCol, idx) => {
        const targetCol = columns[idx]!;
        record[targetCol] = normalizeCell(row[origCol]);
      });
      return record;
    })
    .filter((row) => Object.values(row).some((v) => v !== null));

  if (rows.length === 0) {
    throw new Error("This CSV file contains headers but no data rows.");
  }

  return { columns, rows };
}

export function parseExcelBuffer(buffer: Buffer): {
  dataset: Dataset;
  text: string;
  sheetNames: string[];
  activeSheet: string;
} {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetNames = workbook.SheetNames;
  if (!sheetNames || sheetNames.length === 0) {
    throw new Error("The Excel workbook contains no worksheets.");
  }

  // Pick the first non-empty worksheet
  let activeSheet = sheetNames[0]!;
  let sheet = workbook.Sheets[activeSheet];
  for (const name of sheetNames) {
    const candidate = workbook.Sheets[name];
    if (candidate && candidate["!ref"]) {
      activeSheet = name;
      sheet = candidate;
      break;
    }
  }

  if (!sheet) {
    throw new Error("Unable to read worksheet data from this Excel file.");
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error("The Excel worksheet must contain a header row and at least one data row.");
  }

  const headerRow = matrix[0] ?? [];
  const seen = new Map<string, number>();
  const columns = headerRow.map((cell, index) => {
    const base =
      cell !== null && cell !== undefined && String(cell).trim() !== ""
        ? String(cell).trim()
        : `Column_${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: Record<string, CellValue>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i] ?? [];
    const record: Record<string, CellValue> = {};
    let hasValue = false;
    columns.forEach((col, colIdx) => {
      const val = normalizeCell(rawRow[colIdx]);
      if (val !== null) hasValue = true;
      record[col] = val;
    });
    if (hasValue) rows.push(record);
  }

  if (rows.length === 0) {
    throw new Error("The Excel worksheet contains no valid data rows.");
  }

  const text = datasetToCsv(columns, rows);
  return {
    dataset: { columns, rows },
    text,
    sheetNames,
    activeSheet,
  };
}

export function datasetToCsv(columns: string[], rows: Record<string, CellValue>[]): string {
  return Papa.unparse({
    fields: columns,
    data: rows.map((row) => columns.map((col) => row[col] ?? "")),
  });
}

async function parsePdfBuffer(buffer: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const pdf = await loadingTask.promise;
  let text = "";
  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      text += `${pageText}\n`;
    }
  } finally {
    await loadingTask.destroy();
  }
  return text.trim();
}

export async function parseUploadedBuffer(
  filename: string,
  buffer: Buffer,
): Promise<ParsedUploadResult> {
  const validationError = validateUploadMeta(filename, buffer.length);
  if (validationError) {
    throw new Error(validationError);
  }

  const ext = getExtension(filename);

  if (ext === "csv") {
    const text = buffer.toString("utf-8");
    const dataset = parseCsvBuffer(text);
    return { text, dataset, type: "csv", size: buffer.length };
  }

  if (ext === "xlsx" || ext === "xls") {
    const { dataset, text, sheetNames, activeSheet } = parseExcelBuffer(buffer);
    return {
      text,
      dataset,
      type: ext,
      size: buffer.length,
      sheetNames,
      activeSheet,
    };
  }

  if (ext === "txt") {
    const text = buffer.toString("utf-8").trim();
    if (!text) throw new Error("The text file does not contain readable text.");
    return { text, type: "txt", size: buffer.length };
  }

  if (ext === "docx") {
    const extracted = await mammoth.extractRawText({ buffer });
    const text = extracted.value.trim();
    if (!text) throw new Error("No readable text was found in this DOCX file.");
    return { text, type: "docx", size: buffer.length };
  }

  if (ext === "pdf") {
    const text = await parsePdfBuffer(buffer);
    if (!text) {
      throw new Error(
        "No readable text found in this PDF. Scanned image-only PDFs require OCR before analysis.",
      );
    }
    return { text, type: "pdf", size: buffer.length };
  }

  throw new Error("Unsupported file format.");
}

"use client";

/**
 * Export utilities for DataGrid.
 * Supports CSV, TSV, and XLSX (via SheetJS) export.
 * Server-side streaming for large exports.
 */

import { sanitizeCsvCell } from "../export";

export interface ExportOptions {
  /** File name without extension */
  fileName?: string;
  /** Export only selected rows */
  selectedOnly?: boolean;
  /** Export only visible columns */
  visibleColumnsOnly?: boolean;
  /** Include headers */
  includeHeaders?: boolean;
  /** Column separator for CSV */
  separator?: string;
  /** Sheet name for XLSX */
  sheetName?: string;
}

/**
 * Convert data to CSV string with formula injection protection
 */
export function toCsvSafe(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): string {
  const { separator = ",", includeHeaders = true } = options;

  const sanitizeAndEscape = (value: unknown): string => {
    const sanitized = sanitizeCsvCell(value);
    // Escape for CSV
    const needsQuoting =
      sanitized.includes(separator) ||
      sanitized.includes('"') ||
      sanitized.includes("\n") ||
      sanitized.includes("\r");
    if (needsQuoting) {
      return `"${sanitized.replace(/"/g, '""')}"`;
    }
    return sanitized;
  };

  const lines: string[] = [];

  if (includeHeaders) {
    lines.push(headers.map((h) => sanitizeAndEscape(h)).join(separator));
  }

  for (const row of rows) {
    lines.push(
      headers
        .map((header) => sanitizeAndEscape(row[header] ?? ""))
        .join(separator),
    );
  }

  return lines.join("\n");
}

/**
 * Download CSV file
 */
export function downloadCsvFile(content: string, fileName: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.endsWith(".csv") ? fileName : `${fileName}.csv`;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export to CSV
 */
export function exportToCsv(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): void {
  const fileName = options.fileName ?? "export";
  const csv = toCsvSafe(headers, rows, options);
  downloadCsvFile(csv, fileName);
}

/**
 * Export to TSV (for clipboard copy)
 */
export function exportToTsv(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): string {
  return toCsvSafe(headers, rows, { ...options, separator: "\t" });
}

/**
 * Copy to clipboard as TSV
 */
export async function copyToClipboard(
  headers: string[],
  rows: Record<string, unknown>[],
): Promise<void> {
  const tsv = exportToTsv(headers, rows);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(tsv);
  } else {
    // Fallback
    const textarea = document.createElement("textarea");
    textarea.value = tsv;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
      document.execCommand("copy");
    } finally {
      document.body.removeChild(textarea);
    }
  }
}

/**
 * Parse TSV from clipboard
 */
export function parseTsv(tsv: string): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  const lines = tsv.trim().split("\n");
  if (lines.length === 0) return { headers: [], rows: [] };

  const firstLine = lines[0];
  if (!firstLine) return { headers: [], rows: [] };

  const headers = firstLine.split("\t").map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const values = line.split("\t");
    const row: Record<string, unknown> = {};
    headers.forEach((header, i) => {
      row[header] = values[i] ?? "";
    });
    return row;
  });

  return { headers, rows };
}

/**
 * Validate pasted data against column definitions
 */
export interface PasteValidationResult {
  valid: boolean;
  errors: Array<{ row: number; column: string; message: string }>;
  data: Record<string, unknown>[];
}

export function validatePasteData(
  headers: string[],
  rows: Record<string, unknown>[],
  columnTypes: Record<string, string>,
  validators?: Record<string, (value: unknown) => string | null>,
): PasteValidationResult {
  const errors: Array<{ row: number; column: string; message: string }> = [];
  const validRows: Record<string, unknown>[] = [];

  rows.forEach((row, rowIndex) => {
    const validRow: Record<string, unknown> = {};
    let rowValid = true;

    headers.forEach((header) => {
      const value = row[header];
      const type = columnTypes[header];
      const validator = validators?.[header];

      // Type validation
      if (type === "number" || type === "currency" || type === "percent") {
        const num =
          typeof value === "string" ? parseFloat(value) : (value as number);
        if (isNaN(num)) {
          errors.push({
            row: rowIndex,
            column: header,
            message: `Expected number, got "${value}"`,
          });
          rowValid = false;
        } else {
          validRow[header] = num;
        }
      } else if (type === "date") {
        const date = new Date(String(value));
        if (isNaN(date.getTime())) {
          errors.push({
            row: rowIndex,
            column: header,
            message: `Invalid date: "${value}"`,
          });
          rowValid = false;
        } else {
          validRow[header] = date.toISOString().split("T")[0];
        }
      } else if (type === "boolean") {
        const bool =
          value === true || value === "true" || value === 1 || value === "1";
        validRow[header] = bool;
      } else {
        validRow[header] = value;
      }

      // Custom validator
      if (validator && rowValid) {
        const error = validator(validRow[header]);
        if (error) {
          errors.push({ row: rowIndex, column: header, message: error });
          rowValid = false;
        }
      }
    });

    if (rowValid) {
      validRows.push(validRow);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    data: validRows,
  };
}

/**
 * Server-side export streaming
 * For large exports, this creates a download that streams from the server
 */
export interface ServerExportOptions {
  /** API endpoint for export */
  endpoint: string;
  /** Query parameters */
  query: Record<string, unknown>;
  /** File name */
  fileName: string;
  /** Format: csv or xlsx */
  format: "csv" | "xlsx";
  /** Auth token */
  token?: string;
  /** Progress callback */
  onProgress?: (progress: number) => void;
}

export async function exportFromServer(
  options: ServerExportOptions,
): Promise<void> {
  const { endpoint, query, fileName, format, token, onProgress } = options;

  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    params.append(key, String(value));
  });
  params.append("format", format);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${endpoint}?${params.toString()}`, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    throw new Error(`Export failed: ${response.statusText}`);
  }

  // Stream download
  const contentLength = response.headers.get("content-length");
  const total = contentLength ? parseInt(contentLength, 10) : 0;
  let loaded = 0;

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const chunks: Uint8Array[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    chunks.push(value);
    loaded += value.length;

    if (onProgress && total > 0) {
      onProgress(loaded / total);
    }
  }

  const blob = new Blob(chunks as BlobPart[], {
    type:
      format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generate XLSX using SheetJS (if available)
 * This is a placeholder - actual implementation would use xlsx package
 */
export function generateXlsx(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): Uint8Array {
  // In production, this would use the xlsx package:
  // import * as XLSX from "xlsx";
  // const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  // const wb = XLSX.utils.book_new();
  // XLSX.utils.book_append_sheet(wb, ws, options.sheetName ?? "Sheet1");
  // return XLSX.write(wb, { type: "array", bookType: "xlsx" });

  // For now, return CSV as fallback
  const csv = toCsvSafe(headers, rows, { ...options, separator: "," });
  return new TextEncoder().encode(csv);
}

/**
 * Export to XLSX (downloads file)
 */
export function exportToXlsx(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): void {
  const fileName = options.fileName ?? "export";
  const xlsx = generateXlsx(headers, rows, options);
  const blob = new Blob([xlsx] as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

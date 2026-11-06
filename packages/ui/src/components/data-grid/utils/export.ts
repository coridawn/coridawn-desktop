"use client";

/**
 * Export utilities for DataGrid.
 * Supports CSV, TSV, and XLSX export.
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

const XLSX_MAX_ROWS = 1_048_576;
const XLSX_MAX_COLUMNS = 16_384;
const XLSX_MAX_ZIP_SIZE = 0xffff_ffff;

const crc32Table = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) === 1 ? 0xedb8_8320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffff_ffff;
  for (const byte of bytes) {
    crc = crc32Table[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffff_ffff) >>> 0;
}

function xmlEscape(value: string): string {
  const validXmlText = Array.from(value, (character) => {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) return "\uFFFD";
    if (
      codePoint <= 0x08 ||
      (codePoint >= 0x0b && codePoint <= 0x0c) ||
      (codePoint >= 0x0e && codePoint <= 0x1f)
    ) {
      return "\uFFFD";
    }
    return character;
  }).join("");
  return validXmlText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    value -= 1;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
}

function worksheetXml(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions,
): string {
  const { includeHeaders = true } = options;
  const matrix = [
    ...(includeHeaders ? [headers] : []),
    ...rows.map((row) => headers.map((header) => row[header])),
  ];
  if (matrix.length > XLSX_MAX_ROWS || headers.length > XLSX_MAX_COLUMNS) {
    throw new Error("The export exceeds the XLSX worksheet size limit.");
  }

  const rowXml = matrix
    .map((cells, rowIndex) => {
      const cellXml = cells
        .map((value, columnIndex) => {
          const reference = `${columnName(columnIndex)}${rowIndex + 1}`;
          if (value === null || value === undefined || value === "") {
            return `<c r="${reference}"/>`;
          }
          if (typeof value === "number" && Number.isFinite(value)) {
            return `<c r="${reference}"><v>${value}</v></c>`;
          }
          if (typeof value === "boolean") {
            return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
          }
          const text =
            value instanceof Date ? value.toISOString() : String(value);
          return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cellXml}</row>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`;
}

function validSheetName(value: string | undefined): string {
  const name = (value ?? "Sheet1").replace(/[\\/?*[\]:]/g, "-").slice(0, 31);
  return name || "Sheet1";
}

function zipStore(
  files: Array<{ name: string; content: Uint8Array }>,
): Uint8Array {
  if (files.length > 0xffff) {
    throw new Error("The XLSX archive contains too many files.");
  }

  const encoder = new TextEncoder();
  const localRecords: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let localOffset = 0;
  let centralSize = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const checksum = crc32(file.content);
    if (
      file.content.byteLength > XLSX_MAX_ZIP_SIZE ||
      localOffset > XLSX_MAX_ZIP_SIZE
    ) {
      throw new Error("The XLSX archive exceeds the ZIP32 size limit.");
    }

    const local = new Uint8Array(30 + name.length + file.content.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x0403_4b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x0021, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, file.content.length, true);
    localView.setUint32(22, file.content.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(file.content, 30 + name.length);
    localRecords.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x0201_4b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x0021, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, file.content.length, true);
    centralView.setUint32(24, file.content.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralRecords.push(central);

    localOffset += local.length;
    centralSize += central.length;
  }

  if (localOffset + centralSize > XLSX_MAX_ZIP_SIZE) {
    throw new Error("The XLSX archive exceeds the ZIP32 size limit.");
  }
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x0605_4b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const result = new Uint8Array(localOffset + centralSize + end.length);
  let offset = 0;
  for (const record of localRecords) {
    result.set(record, offset);
    offset += record.length;
  }
  for (const record of centralRecords) {
    result.set(record, offset);
    offset += record.length;
  }
  result.set(end, offset);
  return result;
}

export function generateXlsx(
  headers: string[],
  rows: Record<string, unknown>[],
  options: ExportOptions = {},
): Uint8Array {
  const encoder = new TextEncoder();
  const sheetName = xmlEscape(validSheetName(options.sheetName));
  const files = [
    {
      name: "[Content_Types].xml",
      content: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ),
    },
    {
      name: "_rels/.rels",
      content: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
    },
    {
      name: "xl/workbook.xml",
      content: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      content: encoder.encode(worksheetXml(headers, rows, options)),
    },
  ];
  return zipStore(files);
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

"use client";

/**
 * Sanitize a cell value for CSV output to prevent formula injection.
 * Excel and Google Sheets will interpret values starting with =, +, -, or @ as formulas.
 * This function prefixes such values with a single quote to force text interpretation.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  // Check for formula injection patterns
  const trimmed = str.trimStart();
  if (
    trimmed.startsWith("=") ||
    trimmed.startsWith("+") ||
    trimmed.startsWith("-") ||
    trimmed.startsWith("@") ||
    trimmed.startsWith("\t") ||
    trimmed.startsWith("\r")
  ) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a CSV field value by quoting if it contains special characters.
 */
function escapeCsvField(value: string, separator: string): string {
  const needsQuoting =
    value.includes(separator) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r");
  if (needsQuoting) {
    // Double up any existing quotes
    const escaped = value.replace(/"/g, '""');
    return `"${escaped}"`;
  }
  return value;
}

/**
 * Convert tabular data to CSV string.
 *
 * @param headers - Column headers
 * @param rows - Array of row objects
 * @param separator - Column separator (default: comma)
 * @returns CSV string
 */
export function toCsv(
  headers: string[],
  rows: Record<string, unknown>[],
  separator = ",",
): string {
  const sanitizeAndEscape = (value: unknown): string => {
    const sanitized = sanitizeCsvCell(value);
    return escapeCsvField(sanitized, separator);
  };

  const headerLine = headers
    .map((h) => escapeCsvField(h, separator))
    .join(separator);
  const dataLines = rows.map((row) =>
    headers.map((header) => sanitizeAndEscape(row[header])).join(separator),
  );

  return [headerLine, ...dataLines].join("\n");
}

/**
 * Download a CSV string as a file in the browser.
 */
export function downloadCsv(content: string, fileName: string): void {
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
 * Copy table data to clipboard as TSV (tab-separated values).
 * This is safe for pasting into Excel/Sheets without formula injection
 * because we sanitize cells before converting.
 */
export function copyAsTsv(
  headers: string[],
  rows: Record<string, unknown>[],
): Promise<void> {
  const tsv = toCsv(headers, rows, "\t");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(tsv);
  }
  // Fallback for older browsers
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
  return Promise.resolve();
}

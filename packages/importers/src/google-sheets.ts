const MAX_GOOGLE_SHEET_BYTES = 10 * 1024 * 1024; // 10 MB cap
const GOOGLE_SHEET_TIMEOUT_MS = 10_000;

export interface ParsedGoogleSheetUrl {
  spreadsheetId: string;
  gid: string;
  exportCsvUrl: string;
}

/**
 * Validates a public/shared Google Sheets link and constructs the official CSV export URL.
 * Strictly enforces `https:` and `docs.google.com` to prevent SSRF against internal hosts or metadata IPs.
 */
export function parseGoogleSheetsUrl(rawUrl: string): ParsedGoogleSheetUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Google Sheets URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      "Invalid URL format. Paste a full https://docs.google.com/spreadsheets/d/... link.",
    );
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Only https:// Google Sheets URLs are permitted.");
  }

  if (parsed.hostname.toLowerCase() !== "docs.google.com") {
    throw new Error(
      `Disallowed host "${parsed.hostname}". Only docs.google.com is allowed.`,
    );
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new Error(
      "Google Sheets URL must not contain credentials or custom ports.",
    );
  }

  const match = /^\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})(?:\/|$)/.exec(
    parsed.pathname,
  );
  if (!match || !match[1]) {
    throw new Error(
      "Could not extract Spreadsheet ID from URL. Expected https://docs.google.com/spreadsheets/d/<ID>/edit",
    );
  }

  const spreadsheetId = match[1];
  let gid = parsed.searchParams.get("gid") ?? "0";
  if (gid === "0" && parsed.hash) {
    const hashGid = /gid=(\d+)/.exec(parsed.hash);
    if (hashGid?.[1]) {
      gid = hashGid[1];
    }
  }
  if (!/^\d+$/.test(gid)) {
    throw new Error("Invalid sheet tab gid parameter.");
  }

  const exportCsvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;

  return {
    spreadsheetId,
    gid,
    exportCsvUrl,
  };
}

/**
 * Fetches a shared Google Sheet as CSV with strict SSRF host validation,
 * redirect host verification, 10s timeout, and 10 MB stream cap.
 */
export async function fetchGoogleSheetCsv(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ csvText: string; spreadsheetId: string; gid: string }> {
  const { spreadsheetId, gid, exportCsvUrl } = parseGoogleSheetsUrl(rawUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GOOGLE_SHEET_TIMEOUT_MS);

  try {
    const response = await fetchImpl(exportCsvUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/csv,text/plain;q=0.9,*/*;q=0.1",
      },
    });

    if (response.url) {
      const finalUrl = new URL(response.url);
      if (
        finalUrl.protocol !== "https:" ||
        (!finalUrl.hostname.endsWith(".google.com") &&
          !finalUrl.hostname.endsWith(".googleusercontent.com") &&
          finalUrl.hostname !== "docs.google.com")
      ) {
        throw new Error(
          `Blocked redirect to untrusted host "${finalUrl.hostname}".`,
        );
      }
    }

    if (!response.ok) {
      throw new Error(
        `Google Sheets returned HTTP ${response.status}. Ensure the sheet is shared as "Anyone with the link can view".`,
      );
    }

    const contentType = (
      response.headers.get("content-type") ?? ""
    ).toLowerCase();
    if (contentType.includes("text/html")) {
      throw new Error(
        'Google Sheets returned a sign-in page instead of CSV. Share the sheet with "Anyone with the link → Viewer" and retry.',
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > MAX_GOOGLE_SHEET_BYTES) {
        throw new Error("Google Sheet CSV exceeds 10 MB limit.");
      }
      return { csvText: text, spreadsheetId, gid };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_GOOGLE_SHEET_BYTES) {
          await reader.cancel();
          throw new Error("Google Sheet CSV exceeds 10 MB limit.");
        }
        chunks.push(value);
      }
    }

    const csvText = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString(
      "utf8",
    );
    return { csvText, spreadsheetId, gid };
  } finally {
    clearTimeout(timer);
  }
}

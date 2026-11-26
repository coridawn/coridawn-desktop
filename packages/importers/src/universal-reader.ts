import { inflateRawSync } from "node:zlib";
import {
  decodeErpBuffer,
  parseXml,
  findNodes,
  tagText,
  type XmlNode,
} from "@indisoftpro/kernel";
import { parseDelimitedText } from "@indisoftpro/services";

export type UniversalFileFormat =
  | "xlsx"
  | "xls"
  | "csv"
  | "tsv"
  | "xml"
  | "txt";

export interface UniversalReadOptions {
  filename?: string;
  selectedSheet?: string;
  sampleLimit?: number;
}

export interface UniversalReadResult {
  format: UniversalFileFormat;
  sheets: string[];
  selectedSheet: string;
  headers: string[];
  rows: string[][];
  sampleRows: string[][];
  totalRows: number;
}

const BLOCKED_BINARY_EXTENSIONS = [
  ".900",
  ".tsf",
  ".sav",
  ".bds",
  ".bak",
] as const;

function assertAllowedExtension(filename?: string): void {
  const lower = (filename ?? "").trim().toLowerCase();
  for (const ext of BLOCKED_BINARY_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      throw new Error(
        `Binary backups (${ext}) cannot be imported directly. Please export XML, Excel (.xlsx/.xls), or CSV first.`,
      );
    }
  }
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedData: Buffer;
}

function stripTemplateBannerAndHintRows(matrix: string[][]): {
  headers: string[];
  rows: string[][];
} {
  if (matrix.length === 0) return { headers: [], rows: [] };
  let headerIdx = 0;
  const firstNonEmptyCount = matrix[0]!.filter((c) => c !== "").length;
  const secondNonEmptyCount =
    matrix.length >= 2 ? matrix[1]!.filter((c) => c !== "").length : 0;
  if (
    matrix.length >= 2 &&
    firstNonEmptyCount === 1 &&
    secondNonEmptyCount >= 2 &&
    /indisoftpro|import/i.test(matrix[0]![0] ?? "")
  ) {
    headerIdx = 1;
  }
  const headers = matrix[headerIdx] ?? [];
  let dataStartIdx = headerIdx + 1;
  const candidateHint = matrix[dataStartIdx] ?? [];
  if (
    candidateHint.length > 0 &&
    candidateHint.some((cell) => cell.startsWith("↳ "))
  ) {
    dataStartIdx += 1;
  }
  const rowsAfterHint = matrix.slice(dataStartIdx);
  const filteredRows =
    rowsAfterHint.length > 0 &&
    /^example:/i.test(rowsAfterHint[0]?.[0]?.trim() ?? "")
      ? rowsAfterHint.slice(1)
      : rowsAfterHint;
  return {
    headers,
    rows: filteredRows,
  };
}

/**
 * Minimal pure-Node ZIP central-directory / local-file reader for OpenXML `.xlsx` workbooks.
 */
function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minEocdSearch = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minEocdSearch; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  const parsedEntries: ZipEntry[] = [];

  if (eocdOffset !== -1) {
    const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    let ptr = cdOffset;
    for (let i = 0; i < totalEntries && ptr + 46 <= buffer.length; i += 1) {
      if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;
      const compressionMethod = buffer.readUInt16LE(ptr + 10);
      const compressedSize = buffer.readUInt32LE(ptr + 20);
      const fileNameLength = buffer.readUInt16LE(ptr + 28);
      const extraLength = buffer.readUInt16LE(ptr + 30);
      const commentLength = buffer.readUInt16LE(ptr + 32);
      const localHeaderOffset = buffer.readUInt32LE(ptr + 42);
      const name = buffer
        .subarray(ptr + 46, ptr + 46 + fileNameLength)
        .toString("utf8");
      ptr += 46 + fileNameLength + extraLength + commentLength;

      if (localHeaderOffset + 30 <= buffer.length) {
        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        if (dataStart + compressedSize <= buffer.length) {
          parsedEntries.push({
            name,
            compressionMethod,
            compressedData: buffer.subarray(
              dataStart,
              dataStart + compressedSize,
            ),
          });
        }
      }
    }
  } else {
    // Fallback sequential scan of local file headers (0x04034b50)
    let ptr = 0;
    while (ptr + 30 <= buffer.length) {
      if (buffer.readUInt32LE(ptr) !== 0x04034b50) break;
      const compressionMethod = buffer.readUInt16LE(ptr + 8);
      const compressedSize = buffer.readUInt32LE(ptr + 18);
      const fileNameLength = buffer.readUInt16LE(ptr + 26);
      const extraLength = buffer.readUInt16LE(ptr + 28);
      const name = buffer
        .subarray(ptr + 30, ptr + 30 + fileNameLength)
        .toString("utf8");
      const dataStart = ptr + 30 + fileNameLength + extraLength;
      if (dataStart + compressedSize > buffer.length) break;
      parsedEntries.push({
        name,
        compressionMethod,
        compressedData: buffer.subarray(dataStart, dataStart + compressedSize),
      });
      ptr = dataStart + compressedSize;
    }
  }

  for (const entry of parsedEntries) {
    if (entry.compressionMethod === 0) {
      entries.set(entry.name, entry.compressedData);
    } else if (entry.compressionMethod === 8) {
      entries.set(entry.name, inflateRawSync(entry.compressedData));
    }
  }

  return entries;
}

function columnLettersToIndex(colRef: string): number {
  const letters = colRef.replace(/[0-9]/g, "").toUpperCase();
  if (!letters) return -1;
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function extractNodePlainText(node: XmlNode): string {
  const tNodes = findNodes(node, "T");
  if (tNodes.length > 0) {
    return tNodes.map((t) => t.text).join("");
  }
  return node.text ?? "";
}

function parseXlsxBuffer(
  buffer: Buffer,
  options: UniversalReadOptions,
): UniversalReadResult {
  const zip = readZipEntries(buffer);
  const workbookXml = zip.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const relsXml =
    zip.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";
  const sharedStringsXml =
    zip.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";

  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const sstRoot = parseXml(sharedStringsXml);
    const siNodes = findNodes(sstRoot, "SI");
    for (const si of siNodes) {
      sharedStrings.push(extractNodePlainText(si));
    }
  }

  const relTargetById = new Map<string, string>();
  if (relsXml) {
    const relRoot = parseXml(relsXml);
    for (const rel of findNodes(relRoot, "RELATIONSHIP")) {
      const id = rel.attrs["id"] ?? "";
      const target = rel.attrs["target"] ?? "";
      if (id && target) {
        const normalizedTarget = target.startsWith("/")
          ? target.slice(1)
          : target.startsWith("xl/")
            ? target
            : `xl/${target}`;
        relTargetById.set(id, normalizedTarget);
      }
    }
  }

  const sheetDefs: Array<{ name: string; path: string; state?: string }> = [];
  if (workbookXml) {
    const wbRoot = parseXml(workbookXml);
    const sheetNodes = findNodes(wbRoot, "SHEET");
    sheetNodes.forEach((node, idx) => {
      const name = node.attrs["name"] || `Sheet${idx + 1}`;
      const rId = node.attrs["r:id"] ?? node.attrs["id"] ?? "";
      const state = node.attrs["state"] ?? "visible";
      const target =
        relTargetById.get(rId) ?? `xl/worksheets/sheet${idx + 1}.xml`;
      sheetDefs.push({ name, path: target, state });
    });
  }

  if (sheetDefs.length === 0) {
    const worksheetPaths = [...zip.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    worksheetPaths.forEach((p, idx) => {
      sheetDefs.push({ name: `Sheet${idx + 1}`, path: p, state: "visible" });
    });
  }

  if (sheetDefs.length === 0) {
    throw new Error("No worksheets found inside .xlsx workbook.");
  }

  const visibleDefs = sheetDefs.filter(
    (s) => s.state !== "hidden" && s.state !== "veryHidden",
  );
  const selectableDefs = visibleDefs.length > 0 ? visibleDefs : sheetDefs;
  const sheets = selectableDefs.map((s) => s.name);
  const preferredDefault =
    selectableDefs.find((s) => s.name.toLowerCase() === "data entry") ??
    selectableDefs.find((s) => s.name.toLowerCase() === "items") ??
    selectableDefs.find(
      (s) =>
        s.name.toLowerCase() !== "readme" &&
        s.name.toLowerCase() !== "start here" &&
        s.name.toLowerCase() !== "field guide & rules" &&
        s.name.toLowerCase() !== "reference lists" &&
        !s.name.startsWith("_"),
    ) ??
    selectableDefs[0]!;
  const activeDef =
    (options.selectedSheet
      ? sheetDefs.find((s) => s.name === options.selectedSheet)
      : undefined) ?? preferredDefault;

  const sheetXml = zip.get(activeDef.path)?.toString("utf8") ?? "";
  if (!sheetXml) {
    throw new Error(`Worksheet "${activeDef.name}" could not be read.`);
  }

  const sheetRoot = parseXml(sheetXml);
  const rowNodes = findNodes(sheetRoot, "ROW");
  const rawMatrix: string[][] = [];
  let maxCols = 0;

  for (const rowNode of rowNodes) {
    const cellNodes = rowNode.children.filter(
      (c) => c.name.toUpperCase() === "C",
    );
    const rowValues: string[] = [];
    let nextColIdx = 0;

    for (const cNode of cellNodes) {
      const ref = cNode.attrs["r"] ?? "";
      const explicitIdx = ref ? columnLettersToIndex(ref) : -1;
      const colIdx = explicitIdx >= 0 ? explicitIdx : nextColIdx;
      nextColIdx = colIdx + 1;

      const type = cNode.attrs["t"] ?? "";
      let value: string;
      if (type === "s") {
        const vText = tagText(cNode, "V") ?? "";
        const sstIndex = Number.parseInt(vText, 10);
        value =
          Number.isFinite(sstIndex) && sstIndex >= 0
            ? (sharedStrings[sstIndex] ?? "")
            : "";
      } else if (type === "inlineStr") {
        const isNode = cNode.children.find(
          (ch) => ch.name.toUpperCase() === "IS",
        );
        value = isNode ? extractNodePlainText(isNode) : "";
      } else if (type === "b") {
        const vText = tagText(cNode, "V") ?? "";
        value = vText === "1" ? "TRUE" : "FALSE";
      } else if (type === "str") {
        value = tagText(cNode, "V") ?? "";
      } else {
        value = tagText(cNode, "V") ?? "";
      }

      while (rowValues.length <= colIdx) {
        rowValues.push("");
      }
      rowValues[colIdx] = value.trim();
    }

    if (rowValues.some((cell) => cell !== "")) {
      if (rowValues.length > maxCols) maxCols = rowValues.length;
      rawMatrix.push(rowValues);
    }
  }

  for (const r of rawMatrix) {
    while (r.length < maxCols) r.push("");
  }

  const normalized = stripTemplateBannerAndHintRows(rawMatrix);
  const headers = normalized.headers;
  const rows = normalized.rows;
  const sampleLimit = options.sampleLimit ?? 20;

  return {
    format: "xlsx",
    sheets,
    selectedSheet: activeDef.name,
    headers,
    rows,
    sampleRows: rows.slice(0, sampleLimit),
    totalRows: rows.length,
  };
}

/**
 * Parses SpreadsheetML 2003 XML or HTML-table `.xls` exports (used by BUSY, Vyapar, Tally HTML-XLS exports),
 * or falls back to delimited text extraction.
 */
function parseLegacyXlsText(
  text: string,
  options: UniversalReadOptions,
): UniversalReadResult {
  const trimmed = text.trim();
  const sampleLimit = options.sampleLimit ?? 20;

  // Case 1: XML Spreadsheet 2003 (<Workbook><Worksheet ss:Name="..."><Table><Row><Cell><Data>)
  if (trimmed.includes("<Worksheet") || trimmed.includes("<Row")) {
    const root = parseXml(trimmed);
    const wsNodes = findNodes(root, "WORKSHEET");
    const sheets =
      wsNodes.length > 0
        ? wsNodes.map(
            (w, idx) =>
              w.attrs["ss:name"] ?? w.attrs["name"] ?? `Sheet${idx + 1}`,
          )
        : ["Sheet1"];
    const selectedSheet =
      options.selectedSheet && sheets.includes(options.selectedSheet)
        ? options.selectedSheet
        : sheets[0]!;
    const activeWsIndex = Math.max(0, sheets.indexOf(selectedSheet));
    const targetNode = wsNodes[activeWsIndex] ?? root;
    const rowNodes = findNodes(targetNode, "ROW");
    const matrix: string[][] = [];
    for (const rNode of rowNodes) {
      const cells = rNode.children
        .filter((c) => {
          const upper = c.name.toUpperCase();
          return upper === "CELL" || upper === "TD" || upper === "TH";
        })
        .map((c) => (tagText(c, "DATA") ?? c.text ?? "").trim());
      if (cells.some((v) => v !== "")) {
        matrix.push(cells);
      }
    }
    const headers = matrix[0] ?? [];
    const rows = matrix.slice(1);
    return {
      format: "xls",
      sheets,
      selectedSheet,
      headers,
      rows,
      sampleRows: rows.slice(0, sampleLimit),
      totalRows: rows.length,
    };
  }

  // Case 2: HTML table saved with .xls extension
  if (/<table[\s>]/i.test(trimmed) && /<tr[\s>]/i.test(trimmed)) {
    const trMatches = [...trimmed.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const matrix: string[][] = [];
    for (const tr of trMatches) {
      const rowHtml = tr[1] ?? "";
      const cellMatches = [
        ...rowHtml.matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi),
      ];
      const row = cellMatches.map((m) =>
        (m[1] ?? "")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&nbsp;/g, " ")
          .trim(),
      );
      if (row.some((v) => v !== "")) {
        matrix.push(row);
      }
    }
    const headers = matrix[0] ?? [];
    const rows = matrix.slice(1);
    return {
      format: "xls",
      sheets: ["Sheet1"],
      selectedSheet: "Sheet1",
      headers,
      rows,
      sampleRows: rows.slice(0, sampleLimit),
      totalRows: rows.length,
    };
  }

  // Case 3: Tab/comma-delimited text saved as .xls
  const table = parseDelimitedText(trimmed);
  return {
    format: "xls",
    sheets: ["Sheet1"],
    selectedSheet: "Sheet1",
    headers: table.headers,
    rows: table.rows,
    sampleRows: table.rows.slice(0, sampleLimit),
    totalRows: table.rows.length,
  };
}

/**
 * Extracts tabular rows from an XML file (e.g. generic XML record lists or Tally XML preview).
 */
function parseTabularXml(
  text: string,
  options: UniversalReadOptions,
): UniversalReadResult {
  const root = parseXml(text);
  const sampleLimit = options.sampleLimit ?? 20;

  // Look for common repeating record tags
  const candidateTags = [
    "LEDGER",
    "STOCKITEM",
    "VOUCHER",
    "PARTY",
    "ITEM",
    "ROW",
    "RECORD",
  ];
  let records: XmlNode[] = [];
  let sheetName = "XML Records";

  for (const tag of candidateTags) {
    const found = findNodes(root, tag);
    if (found.length > 0) {
      records = found;
      sheetName = tag;
      break;
    }
  }

  if (records.length === 0) {
    return {
      format: "xml",
      sheets: [sheetName],
      selectedSheet: sheetName,
      headers: [],
      rows: [],
      sampleRows: [],
      totalRows: 0,
    };
  }

  const headerSet = new Set<string>();
  const rowMaps: Array<Record<string, string>> = [];

  for (const rec of records) {
    const map: Record<string, string> = {};
    for (const [attrKey, attrVal] of Object.entries(rec.attrs)) {
      if (attrVal) {
        const key = attrKey.toUpperCase();
        headerSet.add(key);
        map[key] = attrVal.trim();
      }
    }
    for (const child of rec.children) {
      if (child.text) {
        const childKey = child.name.toUpperCase();
        headerSet.add(childKey);
        map[childKey] = child.text.trim();
      }
    }
    if (Object.keys(map).length > 0) {
      rowMaps.push(map);
    }
  }

  const headers = [...headerSet];
  const rows = rowMaps.map((m) => headers.map((h) => m[h] ?? ""));

  return {
    format: "xml",
    sheets: [sheetName],
    selectedSheet: sheetName,
    headers,
    rows,
    sampleRows: rows.slice(0, sampleLimit),
    totalRows: rows.length,
  };
}

export class UniversalFileReader {
  static read(
    input: Buffer | Uint8Array | string,
    options: UniversalReadOptions = {},
  ): UniversalReadResult {
    assertAllowedExtension(options.filename);

    const buffer =
      typeof input === "string"
        ? Buffer.from(input, "utf8")
        : Buffer.isBuffer(input)
          ? input
          : Buffer.from(input);

    const lowerName = (options.filename ?? "").trim().toLowerCase();

    // Check ZIP magic bytes (PK\x03\x04) -> OpenXML .xlsx
    const isZipMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;

    if (isZipMagic || lowerName.endsWith(".xlsx")) {
      return parseXlsxBuffer(buffer, options);
    }

    const decodedText =
      typeof input === "string" ? input : decodeErpBuffer(buffer);
    const trimmed = decodedText.trim();
    const sampleLimit = options.sampleLimit ?? 20;

    if (lowerName.endsWith(".xls")) {
      return parseLegacyXlsText(decodedText, options);
    }

    if (
      lowerName.endsWith(".xml") ||
      (trimmed.startsWith("<") &&
        !/<table[\s>]/i.test(trimmed) &&
        !trimmed.includes("<Worksheet"))
    ) {
      return parseTabularXml(decodedText, options);
    }

    if (/<table[\s>]/i.test(trimmed) || trimmed.includes("<Worksheet")) {
      return parseLegacyXlsText(decodedText, options);
    }

    const format: UniversalFileFormat = lowerName.endsWith(".tsv")
      ? "tsv"
      : lowerName.endsWith(".txt")
        ? "txt"
        : "csv";

    const table = parseDelimitedText(decodedText);
    const stripped = stripTemplateBannerAndHintRows([
      table.headers,
      ...table.rows,
    ]);
    return {
      format,
      sheets: ["Sheet1"],
      selectedSheet: "Sheet1",
      headers: stripped.headers,
      rows: stripped.rows,
      sampleRows: stripped.rows.slice(0, sampleLimit),
      totalRows: stripped.rows.length,
    };
  }
}

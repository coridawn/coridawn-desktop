/**
 * Canonical physical paper & layout specification registry for Coridawn Print Engine.
 * All dimensions are exact physical units (`mm`, `pt` = mm * 72 / 25.4, `microns` = mm * 1000).
 */

export type PrintPaperId =
  | "a4-portrait"
  | "a4-landscape"
  | "a5-portrait"
  | "a5-landscape"
  | "letter-portrait"
  | "thermal-80"
  | "thermal-58";

export interface PrintPaperSpec {
  id: PrintPaperId;
  label: string;
  shortLabel: string;
  widthMm: number;
  /** `null` denotes continuous roll paper (thermal receipts). */
  heightMm: number | null;
  widthPt: number;
  heightPt: number | null;
  widthMicrons: number;
  heightMicrons: number | null;
  paddingMm: { top: number; right: number; bottom: number; left: number };
  printableWidthMm: number;
  cssPageSize: string;
  landscape: boolean;
  isThermal: boolean;
  thermalColumns?: 32 | 48;
}

const MM_TO_PT = 72 / 25.4;

function mmToPt(mm: number): number {
  return Math.round(mm * MM_TO_PT * 100) / 100;
}

export const PRINT_PAPER_SPECS: Record<PrintPaperId, PrintPaperSpec> = {
  "a4-portrait": {
    id: "a4-portrait",
    label: "A4 Portrait (210 × 297 mm)",
    shortLabel: "A4",
    widthMm: 210,
    heightMm: 297,
    widthPt: mmToPt(210),
    heightPt: mmToPt(297),
    widthMicrons: 210_000,
    heightMicrons: 297_000,
    paddingMm: { top: 10, right: 10, bottom: 12, left: 10 },
    printableWidthMm: 190,
    cssPageSize: "210mm 297mm",
    landscape: false,
    isThermal: false,
  },
  "a4-landscape": {
    id: "a4-landscape",
    label: "A4 Landscape (297 × 210 mm)",
    shortLabel: "A4 Land.",
    widthMm: 297,
    heightMm: 210,
    widthPt: mmToPt(297),
    heightPt: mmToPt(210),
    widthMicrons: 297_000,
    heightMicrons: 210_000,
    paddingMm: { top: 9, right: 9, bottom: 11, left: 9 },
    printableWidthMm: 279,
    cssPageSize: "297mm 210mm",
    landscape: true,
    isThermal: false,
  },
  "a5-portrait": {
    id: "a5-portrait",
    label: "A5 Portrait (148 × 210 mm)",
    shortLabel: "A5",
    widthMm: 148,
    heightMm: 210,
    widthPt: mmToPt(148),
    heightPt: mmToPt(210),
    widthMicrons: 148_000,
    heightMicrons: 210_000,
    paddingMm: { top: 8, right: 8, bottom: 9, left: 8 },
    printableWidthMm: 132,
    cssPageSize: "148mm 210mm",
    landscape: false,
    isThermal: false,
  },
  "a5-landscape": {
    id: "a5-landscape",
    label: "A5 Landscape (210 × 148 mm)",
    shortLabel: "A5 Land.",
    widthMm: 210,
    heightMm: 148,
    widthPt: mmToPt(210),
    heightPt: mmToPt(148),
    widthMicrons: 210_000,
    heightMicrons: 148_000,
    paddingMm: { top: 8, right: 8, bottom: 9, left: 8 },
    printableWidthMm: 194,
    cssPageSize: "210mm 148mm",
    landscape: true,
    isThermal: false,
  },
  "letter-portrait": {
    id: "letter-portrait",
    label: "US Letter (215.9 × 279.4 mm)",
    shortLabel: "Letter",
    widthMm: 215.9,
    heightMm: 279.4,
    widthPt: 612,
    heightPt: 792,
    widthMicrons: 215_900,
    heightMicrons: 279_400,
    paddingMm: { top: 10, right: 10, bottom: 12, left: 10 },
    printableWidthMm: 195.9,
    cssPageSize: "215.9mm 279.4mm",
    landscape: false,
    isThermal: false,
  },
  "thermal-80": {
    id: "thermal-80",
    label: "Thermal 80mm Roll (72mm printable)",
    shortLabel: "80mm",
    widthMm: 80,
    heightMm: null,
    widthPt: mmToPt(80),
    heightPt: null,
    widthMicrons: 80_000,
    heightMicrons: null,
    paddingMm: { top: 3, right: 4, bottom: 6, left: 4 },
    printableWidthMm: 72,
    cssPageSize: "80mm auto",
    landscape: false,
    isThermal: true,
    thermalColumns: 48,
  },
  "thermal-58": {
    id: "thermal-58",
    label: "Thermal 58mm Roll (48mm printable)",
    shortLabel: "58mm",
    widthMm: 58,
    heightMm: null,
    widthPt: mmToPt(58),
    heightPt: null,
    widthMicrons: 58_000,
    heightMicrons: null,
    paddingMm: { top: 2, right: 5, bottom: 5, left: 5 },
    printableWidthMm: 48,
    cssPageSize: "58mm auto",
    landscape: false,
    isThermal: true,
    thermalColumns: 32,
  },
};

export const PRINT_PAPER_LIST: readonly PrintPaperSpec[] = [
  PRINT_PAPER_SPECS["a4-portrait"],
  PRINT_PAPER_SPECS["a4-landscape"],
  PRINT_PAPER_SPECS["a5-portrait"],
  PRINT_PAPER_SPECS["a5-landscape"],
  PRINT_PAPER_SPECS["letter-portrait"],
  PRINT_PAPER_SPECS["thermal-80"],
  PRINT_PAPER_SPECS["thermal-58"],
];

export function getPrintPaperSpec(
  id: string | null | undefined,
): PrintPaperSpec {
  if (id && id in PRINT_PAPER_SPECS) {
    return PRINT_PAPER_SPECS[id as PrintPaperId];
  }
  if (id === "a4") return PRINT_PAPER_SPECS["a4-portrait"];
  if (id === "a5") return PRINT_PAPER_SPECS["a5-portrait"];
  if (id === "letter") return PRINT_PAPER_SPECS["letter-portrait"];
  return PRINT_PAPER_SPECS["a4-portrait"];
}

/**
 * Generates exact CSS Paged Media stylesheet for isolated hidden-iframe printing
 * and Playwright PDF rendering. Sets `@page { margin: 0 }` so browsers automatically
 * suppress URL/date/page-title headers & footers, applying physical padding inside
 * the document container instead.
 *
 * For continuous thermal rolls, Chromium ignores `size: 80mm auto` and falls back to A4!
 * Passing `explicitHeightMm` (measured from the rendered receipt + small buffer) emits a
 * concrete length like `size: 80mm 168mm`, locking the exact physical MediaBox in Chromium.
 */
export function buildDynamicPageCss(
  spec: PrintPaperSpec,
  explicitHeightMm?: number | null,
): string {
  const { top, right, bottom, left } = spec.paddingMm;
  const pageSize =
    spec.isThermal && explicitHeightMm && explicitHeightMm > 0
      ? `${spec.widthMm}mm ${Math.ceil(explicitHeightMm)}mm`
      : spec.cssPageSize;
  return [
    `@page { size: ${pageSize}; margin: 0; }`,
    `html, body {`,
    `  margin: 0 !important;`,
    `  padding: 0 !important;`,
    `  width: ${spec.widthMm}mm !important;`,
    `  max-width: ${spec.widthMm}mm !important;`,
    `  background: white !important;`,
    `  color: black !important;`,
    `  print-color-adjust: exact !important;`,
    `  -webkit-print-color-adjust: exact !important;`,
    `  overflow: visible !important;`,
    `}`,
    `* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }`,
    `.cd-print-sheet {`,
    `  width: ${spec.widthMm}mm !important;`,
    `  max-width: ${spec.widthMm}mm !important;`,
    spec.heightMm ? `  min-height: ${spec.heightMm}mm;` : `  min-height: auto;`,
    `  padding: ${top}mm ${right}mm ${bottom}mm ${left}mm;`,
    `  background: white !important;`,
    `  color: black !important;`,
    `  margin: 0 auto;`,
    `}`,
    `thead { display: table-header-group; }`,
    `tfoot { display: table-footer-group; }`,
    `tr, .print-keep-together, [data-print-keep] { break-inside: avoid; page-break-inside: avoid; }`,
    `table { width: 100%; border-collapse: collapse; table-layout: fixed; }`,
    `th, td { word-wrap: break-word; overflow-wrap: anywhere; }`,
    `.voucher-no-print, [data-print-hide], [data-print-empty="true"] { display: none !important; }`,
    `@media print {`,
    `  input::placeholder, textarea::placeholder { color: transparent !important; }`,
    `}`,
  ].join("\n");
}

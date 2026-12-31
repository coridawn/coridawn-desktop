import type { ColumnDataType } from "../types";

export interface SemanticWidthSpec {
  category:
    | "primary"
    | "long_text"
    | "relation"
    | "numeric"
    | "status"
    | "tax_date"
    | "default";
  min: number;
  max: number;
  weight: number;
  badgePadding: number;
}

export interface AutoFitColumnInput {
  id: string;
  label: string;
  dataType?: ColumnDataType;
  isPrimary?: boolean;
  hasHelperText?: boolean;
  hasHeaderLink?: boolean;
  hasSortable?: boolean;
  measuredHeaderTextPx?: number;
  /** Up to 50 sampled data cell content widths in px */
  measuredCellWidthsPx?: number[];
  measuredFooterTextPx?: number;
  explicitMinSize?: number;
  explicitMaxSize?: number;
}

export interface ComputeSmartColumnWidthsOptions {
  columns: AutoFitColumnInput[];
  /** Available viewport width inside the grid scroll container minus fixed utility columns */
  availableWidth: number;
}

export interface SmartColumnWidthResult {
  widths: Record<string, number>;
  totalWidth: number;
  mode: "expanded" | "compressed" | "ideal";
}

const DEFAULT_HEADER_TEXT_PX_PER_CHAR = 7.4;
const DEFAULT_CELL_TEXT_PX_PER_CHAR = 7.6;

export function estimateTextWidthPx(
  text: string,
  perChar = DEFAULT_CELL_TEXT_PX_PER_CHAR,
): number {
  if (!text) return 0;
  return Math.ceil(text.length * perChar);
}

export function getSemanticWidthSpec(
  dataType?: ColumnDataType,
  isPrimary?: boolean,
): SemanticWidthSpec {
  if (isPrimary) {
    return {
      category: "primary",
      min: 170,
      max: 320,
      weight: 2.0,
      badgePadding: 28,
    };
  }

  switch (dataType) {
    case "text":
    case "title":
    case "party":
    case "person":
      return {
        category: "primary",
        min: 170,
        max: 320,
        weight: 2.0,
        badgePadding: 20,
      };
    case "longText":
    case "note":
      return {
        category: "long_text",
        min: 160,
        max: 280,
        weight: 1.4,
        badgePadding: 16,
      };
    case "reference":
    case "relation":
    case "enum":
    case "select":
    case "stock":
    case "inventory":
    case "stockLevel":
      return {
        category: "relation",
        min: 130,
        max: 220,
        weight: 1.2,
        badgePadding: 28,
      };
    case "currency":
    case "money":
    case "number":
    case "qty":
    case "quantity":
    case "percent":
    case "drCrBalance":
    case "formula":
    case "computed":
      return {
        category: "numeric",
        min: 120,
        max: 190,
        weight: 0.8,
        badgePadding: 14,
      };
    case "status":
    case "boolean":
    case "ageingBucket":
      return {
        category: "status",
        min: 96,
        max: 150,
        weight: 0.5,
        badgePadding: 24,
      };
    case "tax":
    case "gstRate":
    case "date":
    case "dateTime":
    case "datetime":
      return {
        category: "tax_date",
        min: 108,
        max: 165,
        weight: 0.6,
        badgePadding: 14,
      };
    default:
      return {
        category: "default",
        min: 120,
        max: 220,
        weight: 1.0,
        badgePadding: 20,
      };
  }
}

/**
 * Three-pass Content + Viewport-Aware Auto-Fit All Columns engine.
 * Pass 1: Measures header, sampled data rows (up to 50, 95th percentile), and footer summaries.
 * Pass 2: Clamps within semantic bounds (never crushing below unbroken header width).
 * Pass 3: Balances remaining viewport width cleanly across flexible weights (or trims slack if near-fit <= 1.18x).
 */
export function computeSmartColumnWidths({
  columns,
  availableWidth,
}: ComputeSmartColumnWidthsOptions): SmartColumnWidthResult {
  if (columns.length === 0) {
    return { widths: {}, totalWidth: 0, mode: "ideal" };
  }

  interface ColumnCalc {
    id: string;
    headerMinWidth: number;
    effectiveMin: number;
    effectiveMax: number;
    ideal: number;
    weight: number;
    isPrimary: boolean;
  }

  const calcs: ColumnCalc[] = columns.map((col, index) => {
    const spec = getSemanticWidthSpec(
      col.dataType,
      col.isPrimary ?? index === 0,
    );

    // Pass 1: header minimum + sampled content + footer
    const headerOverhead =
      18 + // typed icon (14px + gap)
      28 + // 14px horizontal padding x 2
      (col.hasHelperText ? 20 : 0) +
      (col.hasHeaderLink ? 20 : 0) +
      (col.hasSortable ? 16 : 0);

    const headerTextPx =
      col.measuredHeaderTextPx ??
      estimateTextWidthPx(col.label, DEFAULT_HEADER_TEXT_PX_PER_CHAR);
    const headerMinWidth = Math.ceil(headerTextPx + headerOverhead);

    const sampled = (col.measuredCellWidthsPx ?? []).slice(0, 50);
    let contentTextPx = 0;
    if (sampled.length > 0) {
      const sorted = [...sampled].sort((a, b) => a - b);
      const p95Idx =
        sorted.length <= 10
          ? sorted.length - 1
          : Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95));
      contentTextPx = sorted[p95Idx] ?? 0;
    }

    const contentTarget = contentTextPx + 28 + spec.badgePadding;
    const footerTarget =
      col.measuredFooterTextPx && col.measuredFooterTextPx > 0
        ? col.measuredFooterTextPx + 28
        : 0;

    const rawIdeal = Math.max(headerMinWidth, contentTarget, footerTarget) + 4;

    // Pass 2: Semantic bounds (never narrower than unbroken header width)
    const effectiveMin = Math.max(
      spec.min,
      col.explicitMinSize ?? 0,
      headerMinWidth,
    );
    const baseMax = col.explicitMaxSize
      ? Math.max(col.explicitMaxSize, spec.max)
      : spec.max;
    const effectiveMax = Math.max(effectiveMin, baseMax);
    const ideal = Math.max(
      effectiveMin,
      Math.min(effectiveMax, Math.ceil(rawIdeal)),
    );

    return {
      id: col.id,
      headerMinWidth,
      effectiveMin,
      effectiveMax,
      ideal,
      weight: spec.weight,
      isPrimary: Boolean(col.isPrimary ?? index === 0),
    };
  });

  const sumIdeal = calcs.reduce((acc, c) => acc + c.ideal, 0);
  const safeAvailable = Math.max(0, Math.floor(availableWidth));
  const widths: Record<string, number> = {};

  // Pass 3 — Case A: Fits cleanly inside viewport -> distribute remaining space by flexibility weight
  if (safeAvailable > 0 && sumIdeal <= safeAvailable) {
    const extraSpace = safeAvailable - sumIdeal;
    const totalWeight = calcs.reduce((acc, c) => acc + c.weight, 0);
    let distributed = 0;

    for (const c of calcs) {
      const share =
        totalWeight > 0 ? Math.floor((extraSpace * c.weight) / totalWeight) : 0;
      widths[c.id] = c.ideal + share;
      distributed += share;
    }

    const remainder = extraSpace - distributed;
    if (remainder > 0) {
      const primary = calcs.find((c) => c.isPrimary) ?? calcs[0]!;
      widths[primary.id] = (widths[primary.id] ?? primary.ideal) + remainder;
    }

    const totalWidth = calcs.reduce(
      (acc, c) => acc + (widths[c.id] ?? c.ideal),
      0,
    );
    return { widths, totalWidth, mode: "expanded" };
  }

  // Pass 3 — Case B: Near-fit (<= 1.18x viewport) -> gently trim proportional slack above effectiveMin
  if (safeAvailable > 0 && sumIdeal <= Math.floor(safeAvailable * 1.18)) {
    const excess = sumIdeal - safeAvailable;
    const slacks = calcs.map((c) => Math.max(0, c.ideal - c.effectiveMin));
    const totalSlack = slacks.reduce((acc, s) => acc + s, 0);

    if (totalSlack > 0) {
      const targetTrim = Math.min(excess, totalSlack);
      let trimmedTotal = 0;
      for (let i = 0; i < calcs.length; i += 1) {
        const c = calcs[i]!;
        const slack = slacks[i]!;
        const trim = Math.min(
          slack,
          Math.floor((targetTrim * slack) / totalSlack),
        );
        widths[c.id] = c.ideal - trim;
        trimmedTotal += trim;
      }
      // Distribute any integer truncation remainder from remaining slack (non-primary first)
      let rem = targetTrim - trimmedTotal;
      if (rem > 0) {
        for (let i = calcs.length - 1; i >= 0 && rem > 0; i -= 1) {
          const c = calcs[i]!;
          const cur = widths[c.id] ?? c.ideal;
          if (cur > c.effectiveMin) {
            widths[c.id] = cur - 1;
            rem -= 1;
          }
        }
      }

      const totalWidth = calcs.reduce(
        (acc, c) => acc + (widths[c.id] ?? c.ideal),
        0,
      );
      return { widths, totalWidth, mode: "compressed" };
    }
  }

  // Pass 3 — Case C: Wide table (> 1.18x viewport) -> crisp readable ideal widths
  for (const c of calcs) {
    widths[c.id] = c.ideal;
  }
  return { widths, totalWidth: sumIdeal, mode: "ideal" };
}

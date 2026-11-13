/**
 * Design tokens and spacing constants for Voucher Entry Form v2
 * Based on FreshBooks clarity + Shopify Polaris fluidity.
 * Adheres strictly to the 4px base grid.
 */

export const STUDIO_SPACING = {
  /** Page horizontal gutter: 24px */
  pageGutter: "px-6",
  /** Action bar height: 56px */
  actionBarHeight: "h-14",
  /** Gap between centered A4 paper and right settings rail: 24px */
  paperRailGap: "gap-6",
  /** Polaris-grade card padding: 20px */
  cardPadding: "p-5",
  /** Right rail setting row height: 56px */
  settingRowHeight: "min-h-[56px]",
  /** Spreadsheet table row height: 44-48px */
  tableRowHeight: "h-11",
  /** Input height: 36px (touch >= 44px on coarse pointers) */
  inputHeight: "h-9",
  /** Section gaps inside the A4 paper: 24-32px */
  sectionGap: "space-y-6",
  /** Rail width: 320px */
  railWidth: "w-[320px]",
} as const;

export const STUDIO_RADIUS = {
  /** Polaris card border radius: ~12px */
  card: "rounded-xl",
  /** Pill controls & tags */
  pill: "rounded-full",
  /** Form inputs & buttons: 8px */
  control: "rounded-lg",
} as const;

export const A4_DIMENSIONS = {
  /** Standard A4 proportions: 210mm x 297mm (1 : 1.414) */
  widthMm: 210,
  minHeightMm: 297,
  aspectRatio: "210 / 297",
  /** Paper print margins: ~15mm */
  paddingMm: "15mm",
} as const;

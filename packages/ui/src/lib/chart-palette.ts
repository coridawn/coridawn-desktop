/**
 * Canonical Chart Palette Tokens — Shopify Polaris Viz v2 light-theme series palette.
 * Source CSS values live in `packages/ui/src/styles/globals.css` (`:root`).
 * Series 1–8 are primary; series 9–12 are extended series before grouping into "Other" (`chart-neutral`).
 */

export type ChartTokenName =
  | "chart-neutral"
  | "chart-neutral-strong"
  | "chart-empty"
  | "chart-missing"
  | "chart-axis"
  | "chart-compare"
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6"
  | "chart-7"
  | "chart-8"
  | "chart-9"
  | "chart-10"
  | "chart-11"
  | "chart-12";

export interface ChartPaletteEntry {
  token: ChartTokenName;
  cssVar: `var(--${ChartTokenName})`;
  label: string;
  role: "neutral" | "series";
}

export const CHART_PALETTE_TOKENS: readonly ChartPaletteEntry[] = [
  {
    token: "chart-neutral",
    cssVar: "var(--chart-neutral)",
    label: "Neutral / Other",
    role: "neutral",
  },
  {
    token: "chart-neutral-strong",
    cssVar: "var(--chart-neutral-strong)",
    label: "Emphasis Neutral / Target",
    role: "neutral",
  },
  {
    token: "chart-empty",
    cssVar: "var(--chart-empty)",
    label: "Empty / Placeholder",
    role: "neutral",
  },
  {
    token: "chart-missing",
    cssVar: "var(--chart-missing)",
    label: "Missing Data",
    role: "neutral",
  },
  {
    token: "chart-axis",
    cssVar: "var(--chart-axis)",
    label: "Axis Labels & Gridlines",
    role: "neutral",
  },
  {
    token: "chart-compare",
    cssVar: "var(--chart-compare)",
    label: "Comparison / Prior Period",
    role: "neutral",
  },
  {
    token: "chart-1",
    cssVar: "var(--chart-1)",
    label: "Series 1 — Light Blue (Primary / Single)",
    role: "series",
  },
  {
    token: "chart-2",
    cssVar: "var(--chart-2)",
    label: "Series 2 — Indigo",
    role: "series",
  },
  {
    token: "chart-3",
    cssVar: "var(--chart-3)",
    label: "Series 3 — Blue",
    role: "series",
  },
  {
    token: "chart-4",
    cssVar: "var(--chart-4)",
    label: "Series 4 — Magenta",
    role: "series",
  },
  {
    token: "chart-5",
    cssVar: "var(--chart-5)",
    label: "Series 5 — Teal",
    role: "series",
  },
  {
    token: "chart-6",
    cssVar: "var(--chart-6)",
    label: "Series 6 — Purple",
    role: "series",
  },
  {
    token: "chart-7",
    cssVar: "var(--chart-7)",
    label: "Series 7 — Soft Indigo",
    role: "series",
  },
  {
    token: "chart-8",
    cssVar: "var(--chart-8)",
    label: "Series 8 — Deep Sky",
    role: "series",
  },
  {
    token: "chart-9",
    cssVar: "var(--chart-9)",
    label: "Series 9 — Soft Magenta (Extended)",
    role: "series",
  },
  {
    token: "chart-10",
    cssVar: "var(--chart-10)",
    label: "Series 10 — Royal Blue (Extended)",
    role: "series",
  },
  {
    token: "chart-11",
    cssVar: "var(--chart-11)",
    label: "Series 11 — Soft Purple (Extended)",
    role: "series",
  },
  {
    token: "chart-12",
    cssVar: "var(--chart-12)",
    label: "Series 12 — Aqua (Extended)",
    role: "series",
  },
] as const;

export const CHART_SERIES_VARS = CHART_PALETTE_TOKENS.filter(
  (entry) => entry.role === "series",
).map((entry) => entry.cssVar);

export const CHART_NEUTRAL_VAR = "var(--chart-neutral)" as const;
export const CHART_NEUTRAL_STRONG_VAR = "var(--chart-neutral-strong)" as const;
export const CHART_EMPTY_VAR = "var(--chart-empty)" as const;
export const CHART_MISSING_VAR = "var(--chart-missing)" as const;
export const CHART_AXIS_VAR = "var(--chart-axis)" as const;
export const CHART_COMPARE_VAR = "var(--chart-compare)" as const;
export const CHART_PRIMARY_VAR = "var(--chart-1)" as const;

export function getChartSeriesColor(index: number): string {
  const safeIdx = Math.abs(index) % CHART_SERIES_VARS.length;
  return CHART_SERIES_VARS[safeIdx] ?? "var(--chart-1)";
}

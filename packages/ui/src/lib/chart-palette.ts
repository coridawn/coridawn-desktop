/**
 * Canonical Chart Palette Tokens (Okabe-Ito-inspired, WCAG >= 3:1 non-text contrast).
 * Source CSS values live in `packages/ui/src/styles/globals.css` (`:root` and `.dark`).
 */

export type ChartTokenName =
  | "chart-neutral"
  | "chart-neutral-strong"
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6"
  | "chart-7"
  | "chart-8";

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
    label: "Baseline / Axis Neutral",
    role: "neutral",
  },
  {
    token: "chart-neutral-strong",
    cssVar: "var(--chart-neutral-strong)",
    label: "Emphasis Neutral / Target",
    role: "neutral",
  },
  {
    token: "chart-1",
    cssVar: "var(--chart-1)",
    label: "Emerald Green (Inflow / Primary)",
    role: "series",
  },
  {
    token: "chart-2",
    cssVar: "var(--chart-2)",
    label: "Okabe Blue (Balance / Secondary)",
    role: "series",
  },
  {
    token: "chart-3",
    cssVar: "var(--chart-3)",
    label: "Warm Ochre (Receivable / Budget)",
    role: "series",
  },
  {
    token: "chart-4",
    cssVar: "var(--chart-4)",
    label: "Iris Violet (Payable / Allocation)",
    role: "series",
  },
  {
    token: "chart-5",
    cssVar: "var(--chart-5)",
    label: "Vermillion Orange (Outflow / Variance)",
    role: "series",
  },
  {
    token: "chart-6",
    cssVar: "var(--chart-6)",
    label: "Magenta Rose (Tax / Compliance)",
    role: "series",
  },
  {
    token: "chart-7",
    cssVar: "var(--chart-7)",
    label: "Deep Teal (Operating Cash)",
    role: "series",
  },
  {
    token: "chart-8",
    cssVar: "var(--chart-8)",
    label: "Indigo Slate (Reserve / Capital)",
    role: "series",
  },
] as const;

export const CHART_SERIES_VARS = CHART_PALETTE_TOKENS.filter(
  (entry) => entry.role === "series",
).map((entry) => entry.cssVar);

export const CHART_NEUTRAL_VAR = "var(--chart-neutral)" as const;
export const CHART_NEUTRAL_STRONG_VAR = "var(--chart-neutral-strong)" as const;

export function getChartSeriesColor(index: number): string {
  const safeIdx = Math.abs(index) % CHART_SERIES_VARS.length;
  return CHART_SERIES_VARS[safeIdx] ?? "var(--chart-1)";
}

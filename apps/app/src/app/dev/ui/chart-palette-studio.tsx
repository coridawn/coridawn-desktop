"use client";

import * as React from "react";
import { CHART_PALETTE_TOKENS } from "@indisoftpro/ui/lib/chart-palette";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";

function parseCssRgb(colorStr: string): [number, number, number] | null {
  const m = /^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(colorStr.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const linear = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number],
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function ChartPaletteStudio() {
  const [ratios, setRatios] = React.useState<{
    light: Record<string, string>;
    dark: Record<string, string>;
  }>({ light: {}, dark: {} });

  const lightRootRef = React.useRef<HTMLDivElement | null>(null);
  const darkRootRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const measureScope = (root: HTMLElement | null) => {
      if (!root) return {};
      const cardRgb =
        parseCssRgb(window.getComputedStyle(root).backgroundColor) ??
        ([255, 255, 255] as [number, number, number]);
      const out: Record<string, string> = {};
      root
        .querySelectorAll<HTMLElement>("[data-chart-swatch]")
        .forEach((swatch) => {
          const token = swatch.dataset.chartSwatch;
          if (!token) return;
          const fg = parseCssRgb(
            window.getComputedStyle(swatch).backgroundColor,
          );
          if (fg) {
            out[token] = `${contrastRatio(fg, cardRgb).toFixed(2)}:1`;
          }
        });
      return out;
    };

    setRatios({
      light: measureScope(lightRootRef.current),
      dark: measureScope(darkRootRef.current),
    });
  }, []);

  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Chart Palette &amp; WCAG 3:1 Swatches</FrameTitle>
        <FrameDescription>
          Color-blind-safe Okabe-Ito-inspired series and neutral tokens across
          Light Card and Dark Card surfaces.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="grid gap-6 lg:grid-cols-2">
        {/* Light Card Preview */}
        <div
          ref={lightRootRef}
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Light Card Surface</span>
            <Badge variant="success-light">WCAG &ge; 3:1</Badge>
          </div>
          <div className="flex flex-col gap-2">
            {CHART_PALETTE_TOKENS.map((entry) => (
              <div
                key={`light-${entry.token}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    data-chart-swatch={entry.token}
                    className="size-5 shrink-0 rounded-md border border-border/40"
                    style={{ backgroundColor: entry.cssVar }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">
                      --{entry.token}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {entry.label}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                  {ratios.light[entry.token] ?? "—"}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Dark Card Preview */}
        <div
          ref={darkRootRef}
          className="dark flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-foreground"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Dark Card Surface</span>
            <Badge variant="success-light">WCAG &ge; 3:1</Badge>
          </div>
          <div className="flex flex-col gap-2">
            {CHART_PALETTE_TOKENS.map((entry) => (
              <div
                key={`dark-${entry.token}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    data-chart-swatch={entry.token}
                    className="size-5 shrink-0 rounded-md border border-border/40"
                    style={{ backgroundColor: entry.cssVar }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">
                      --{entry.token}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {entry.label}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                  {ratios.dark[entry.token] ?? "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </FramePanel>
    </Frame>
  );
}

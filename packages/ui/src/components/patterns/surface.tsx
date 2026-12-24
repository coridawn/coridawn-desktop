"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

const SurfaceContext = React.createContext(false);

export function useInsideSurface(): boolean {
  return React.useContext(SurfaceContext);
}

export type SurfacePadding = "none" | "sm" | "md";

const SURFACE_PADDING: Record<SurfacePadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
};

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Padding inside the Surface (use `"none"` for edge-to-edge tables or hairline rows) */
  padding?: SurfacePadding;
  children: React.ReactNode;
}

/**
 * Polaris 2.0 single bordered container for a section on the page canvas.
 * Never nest another bordered, rounded, or shadowed container inside a Surface;
 * throws in non-production environments if mounted inside an ancestor Surface.
 */
export function Surface({
  padding = "md",
  className,
  children,
  ...props
}: SurfaceProps): React.ReactElement {
  const alreadyInside = useInsideSurface();
  if (alreadyInside && process.env.NODE_ENV !== "production") {
    throw new Error(
      "Nested <Surface> detected: a <Surface> must never be mounted inside another <Surface>. Use hairline dividers (divide-y) or whitespace instead.",
    );
  }

  return (
    <SurfaceContext.Provider value={true}>
      <div
        data-surface="true"
        data-slot="surface"
        className={cn(
          "overflow-hidden rounded-2xl border-0 bg-card shadow-container",
          SURFACE_PADDING[padding],
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </SurfaceContext.Provider>
  );
}

export interface DetailPageProps {
  /** PageHeader or SceneHeader rendered at the top of the detail workspace */
  header: React.ReactNode;
  /** Optional inline banner (e.g. error/alert) shown below header */
  banner?: React.ReactNode;
  /** Primary column (2/3 width above 960px container width) */
  main: React.ReactNode;
  /** Flat right rail (1/3 width above 960px container width, drops below main below 960px) */
  rail: React.ReactNode;
  className?: string;
}

/**
 * Container-query-driven 2-column detail layout.
 * Uses `@container/detail` (`--container-detail-split: 60rem` / 960px) so opening
 * the Copilot side-panel cleanly drops the rail below main instead of clipping columns.
 */
export function DetailPage({
  header,
  banner,
  main,
  rail,
  className,
}: DetailPageProps): React.ReactElement {
  return (
    <div
      data-slot="detail-page"
      className={cn(
        "@container/detail mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-5 lg:px-8 cd-scroll-pb print:max-w-none print:p-0",
        className,
      )}
    >
      {header}
      {banner}
      <div className="grid grid-cols-1 items-start gap-8 @detail-split/detail:grid-cols-3">
        <div
          data-slot="detail-main"
          className="flex min-w-0 flex-col gap-6 @detail-split/detail:col-span-2"
        >
          {main}
        </div>
        <aside
          data-slot="detail-rail"
          className="flex min-w-0 flex-col divide-y divide-border-subdued @detail-split/detail:border-l @detail-split/detail:border-border-subdued @detail-split/detail:pl-6 print:hidden"
        >
          {rail}
        </aside>
      </div>
    </div>
  );
}

export interface RailSectionProps {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Flat right-rail metadata block separated by hairline dividers and generous spacing.
 * Never carries an outer card border.
 */
export function RailSection({
  title,
  action,
  children,
  className,
}: RailSectionProps): React.ReactElement {
  return (
    <section
      data-slot="rail-section"
      className={cn(
        "flex flex-col gap-2.5 py-5 first:pt-0 last:pb-0",
        className,
      )}
    >
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          {title ? (
            <h2 className="text-label font-medium text-muted-foreground">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export interface KeyValueRow {
  key?: string;
  label: React.ReactNode;
  meta?: React.ReactNode;
  value: React.ReactNode;
}

export interface KeyValueListProps {
  rows: KeyValueRow[];
  total?: {
    label: React.ReactNode;
    value: React.ReactNode;
  };
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Borderless key-value breakdown with hairline dividers and a bold summary total row.
 * Designed to live inside a single `<Surface>`.
 */
export function KeyValueList({
  rows,
  total,
  footer,
  className,
}: KeyValueListProps): React.ReactElement {
  return (
    <div data-slot="key-value-list" className={cn("flex flex-col", className)}>
      <dl className="divide-y divide-border/70 text-xs">
        {rows.map((row, idx) => (
          <div
            key={row.key ?? `kv-${idx}`}
            className="grid grid-cols-3 items-center gap-2 py-2.5 first:pt-0"
          >
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="text-center text-muted-foreground">
              {row.meta ?? null}
            </dd>
            <dd className="text-right font-medium tabular-nums text-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {total && (
        <div className="mt-1 flex items-center justify-between border-t border-border pt-3 text-sm">
          <span className="font-semibold text-foreground">{total.label}</span>
          <span className="font-semibold tabular-nums text-foreground">
            {total.value}
          </span>
        </div>
      )}
      {footer && (
        <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs">
          {footer}
        </div>
      )}
    </div>
  );
}

export type ColumnPriority = "high" | "medium" | "low";

/**
 * Tracks container width of a table wrapper and hides lower-priority columns
 * before horizontal clipping or inner scrollbars occur.
 */
export function useResponsiveColumnVisibility(
  containerRef: React.RefObject<HTMLElement | null>,
  priorities: Record<string, ColumnPriority>,
  thresholds: { hideLowBelowPx?: number; hideMediumBelowPx?: number } = {},
): Record<string, boolean> {
  const hideLowBelow = thresholds.hideLowBelowPx ?? 640;
  const hideMediumBelow = thresholds.hideMediumBelowPx ?? 480;
  const [width, setWidth] = React.useState<number>(800);

  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = (nextWidth: number) => {
      if (nextWidth > 0) setWidth(nextWidth);
    };
    update(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        update(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef]);

  return React.useMemo(() => {
    const visibility: Record<string, boolean> = {};
    for (const [colId, priority] of Object.entries(priorities)) {
      if (priority === "low" && width < hideLowBelow) {
        visibility[colId] = false;
      } else if (priority === "medium" && width < hideMediumBelow) {
        visibility[colId] = false;
      } else {
        visibility[colId] = true;
      }
    }
    return visibility;
  }, [priorities, width, hideLowBelow, hideMediumBelow]);
}

export interface SurfaceTableProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Edge-to-edge table host inside `<Surface padding="none">`.
 * Strips inner grid container borders, radii, and elevation shadows so tables
 * sit seamlessly inside a single parent Surface.
 */
export const SurfaceTable = React.forwardRef<HTMLDivElement, SurfaceTableProps>(
  function SurfaceTable({ className, children, ...props }, ref) {
    return (
      <div
        ref={ref}
        data-surface-table="true"
        data-slot="surface-table"
        className={cn("w-full min-w-0", className)}
        {...props}
      >
        {children}
      </div>
    );
  },
);

export interface MiddleTruncateProps {
  text: string;
  maxChars?: number;
  className?: string;
}

/**
 * Collapses the middle of long names while keeping both start and distinguishing tail
 * visible, exposing the full text on hover (`title`) and keyboard focus (`tabIndex={0}`).
 */
export function MiddleTruncate({
  text,
  maxChars = 28,
  className,
}: MiddleTruncateProps): React.ReactElement {
  const needsCollapse = text.length > maxChars && maxChars >= 10;
  const collapsed = React.useMemo(() => {
    if (!needsCollapse) return text;
    const half = Math.floor((maxChars - 1) / 2);
    return `${text.slice(0, half)}…${text.slice(text.length - half)}`;
  }, [maxChars, needsCollapse, text]);

  return (
    <span
      title={text}
      aria-label={text}
      tabIndex={needsCollapse ? 0 : undefined}
      className={cn(
        "inline-block max-w-full whitespace-nowrap focus-visible:outline-none focus-visible:underline",
        className,
      )}
    >
      {collapsed}
    </span>
  );
}

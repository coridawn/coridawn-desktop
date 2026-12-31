"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

/**
 * Borderless Right Inspector Rail (Polaris v2 34% split column).
 * Hairline-separated sections without stacked card boxes.
 */
export function InspectorRail({
  children,
  cornerVisual,
  className,
}: {
  children: React.ReactNode;
  cornerVisual?: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <aside
      data-slot="inspector-rail"
      className={cn(
        "relative flex flex-col gap-4 @[60rem]:sticky @[60rem]:top-18 @[60rem]:self-start @[60rem]:border-l @[60rem]:border-border-subdued @[60rem]:py-4 @[60rem]:px-6 cd-inspector-rail-sticky",
        className,
      )}
    >
      {cornerVisual ? (
        <div className="map-corner-layer" aria-hidden="true">
          {cornerVisual}
        </div>
      ) : null}
      <div className="relative z-10 flex flex-col divide-y divide-border-subdued">
        {children}
      </div>
    </aside>
  );
}

export function InspectorSection({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <section
      data-slot="inspector-section"
      className={cn(
        "flex flex-col gap-2.5 py-4 first:pt-0 last:pb-0",
        className,
      )}
    >
      {title || action ? (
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
      ) : null}
      {children}
    </section>
  );
}

export function InspectorKeyValueRow({
  label,
  control,
  className,
}: {
  label: React.ReactNode;
  control: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <div
      data-slot="inspector-kv-row"
      className={cn(
        "flex min-h-control-sm items-center justify-between gap-3",
        className,
      )}
    >
      <span className="shrink-0 text-body text-foreground">{label}</span>
      <div className="flex min-w-0 items-center justify-end">{control}</div>
    </div>
  );
}

/**
 * 3-segment visual risk / credit health bar matching Polaris v2 order risk anatomy.
 */
export function SegmentHealthBar({
  level,
  labels = ["Low", "Medium", "High"],
  className,
}: {
  level: 0 | 1 | 2;
  labels?: [string, string, string];
  className?: string;
}): React.ReactElement {
  const activeTone =
    level === 0 ? "bg-success" : level === 1 ? "bg-warning" : "bg-destructive";

  return (
    <div
      data-slot="segment-health-bar"
      data-level={level}
      className={cn("grid grid-cols-3 gap-1.5 pt-1", className)}
    >
      {labels.map((text, idx) => (
        <div key={text} className="flex flex-col gap-1.5">
          <div
            className={cn(
              "h-1.5 rounded-full transition-colors duration-fast",
              idx === level ? activeTone : "bg-surface-secondary",
            )}
          />
          <p
            className={cn(
              "text-center text-caption",
              idx === level
                ? "font-medium text-foreground"
                : "text-muted-foreground",
            )}
          >
            {text}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * Warm butter-yellow inline note callout matching Polaris v2 customer/record remarks.
 */
export function InlineNoteCallout({
  label,
  children,
  className,
}: {
  label?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <div
      data-surface="true"
      data-slot="inline-note-callout"
      className={cn(
        "flex flex-col gap-1 rounded-xl bg-warning-tint px-4 py-3 text-body text-warning-tint-foreground",
        className,
      )}
    >
      {label ? (
        <span className="text-caption font-semibold opacity-80">{label}</span>
      ) : null}
      <div className="min-w-0 leading-relaxed">{children}</div>
    </div>
  );
}

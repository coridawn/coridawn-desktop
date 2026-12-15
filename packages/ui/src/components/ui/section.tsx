"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import {
  resolveSpaceToken,
  type AccessibilityVisibility,
  type PaddingKeyword,
} from "@coridawn/ui/lib/coridawn-layout";

export const SectionDepthContext = React.createContext<number>(1);
export const PageAsideContext = React.createContext<boolean>(false);

export interface SectionProps extends React.HTMLAttributes<HTMLElement> {
  accessibilityLabel?: string;
  heading?: React.ReactNode;
  headingVisibility?: AccessibilityVisibility;
  info?: React.ReactNode;
  infoTitle?: string;
  padding?: PaddingKeyword;
  /** Optional right-aligned header actions inside the section header */
  action?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Coridawn UI Section primitive with automatic heading hierarchy nesting,
 * uncarded aside presentation, and calm container elevation on primary sections.
 */
export function Section({
  accessibilityLabel,
  heading,
  headingVisibility = "visible",
  info,
  infoTitle,
  padding = "auto",
  action,
  className,
  style,
  children,
  ...rest
}: SectionProps): React.ReactElement {
  const depth = React.useContext(SectionDepthContext);
  const inAside = React.useContext(PageAsideContext);
  const headingId = React.useId();

  const headingLevel = Math.min(Math.max(depth, 1), 6) as 1 | 2 | 3 | 4 | 5 | 6;
  const HeadingTag = `h${headingLevel}` as const;

  const isTopLevel = depth <= 2;
  const surfacePadding =
    padding === "auto"
      ? inAside
        ? "var(--p-space-none)"
        : "var(--p-space-large)"
      : resolveSpaceToken(padding);

  const showHeader = Boolean(heading || action);

  return (
    <SectionDepthContext.Provider value={depth + 1}>
      <section
        data-slot="section"
        data-section-depth={depth}
        aria-label={!heading ? accessibilityLabel : undefined}
        aria-labelledby={heading ? headingId : undefined}
        className={cn(
          "flex min-w-0 flex-col",
          !inAside && isTopLevel && "rounded-frame bg-card shadow-container",
          !inAside && !isTopLevel && "rounded-card bg-surface-secondary",
          className,
        )}
        style={{
          containerType: "inline-size",
          padding: surfacePadding,
          gap: "var(--p-space-base)",
          ...style,
        }}
        {...rest}
      >
        {showHeader ? (
          <div
            className={cn(
              "flex min-w-0 items-center justify-between gap-3",
              headingVisibility === "hidden" && "hidden",
              headingVisibility === "exclusive" && "sr-only",
            )}
          >
            {heading ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <HeadingTag
                  id={headingId}
                  className={cn(
                    "min-w-0 font-heading tracking-tight text-foreground",
                    depth === 1 && "text-heading font-semibold",
                    depth === 2 && "text-heading-sm font-semibold",
                    depth >= 3 && "text-sm font-semibold",
                  )}
                >
                  {heading}
                </HeadingTag>
                {info ? (
                  <InfoTooltip
                    content={info}
                    title={infoTitle}
                    label={
                      typeof heading === "string"
                        ? `About ${heading}`
                        : "Section information"
                    }
                  />
                ) : null}
              </div>
            ) : (
              <span />
            )}
            {action ? (
              <div className="flex shrink-0 items-center gap-2">{action}</div>
            ) : null}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      </section>
    </SectionDepthContext.Provider>
  );
}

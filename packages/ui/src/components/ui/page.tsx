"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  PageAsideContext,
  SectionDepthContext,
} from "@coridawn/ui/components/ui/section";

export interface PageProps extends React.HTMLAttributes<HTMLElement> {
  heading: string;
  inlineSize?: "small" | "base" | "large";
  aside?: React.ReactNode;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  children?: React.ReactNode;
}

const INLINE_SIZE_TOKENS: Record<
  NonNullable<PageProps["inlineSize"]>,
  string
> = {
  small: "var(--cd-page-inline-small)",
  base: "var(--cd-page-inline-base)",
  large: "var(--cd-page-inline-large)",
};

/**
 * Coridawn UI Page outer container with responsive inline max-width,
 * optional aside rail, and SectionDepthContext initialized at depth 2.
 */
export function Page({
  heading,
  inlineSize = "base",
  aside,
  primaryAction,
  secondaryActions,
  className,
  style,
  children,
  ...rest
}: PageProps): React.ReactElement {
  return (
    <main
      data-slot="page"
      aria-label={heading}
      className={cn(
        "mx-auto flex w-full flex-col gap-5 cd-scroll-pb",
        className,
      )}
      style={{
        maxWidth: INLINE_SIZE_TOKENS[inlineSize],
        ...style,
      }}
      {...rest}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-title font-bold tracking-tight text-foreground">
          {heading}
        </h1>
        {primaryAction || secondaryActions ? (
          <div className="flex flex-wrap items-center gap-2">
            {secondaryActions}
            {primaryAction}
          </div>
        ) : null}
      </div>

      <SectionDepthContext.Provider value={2}>
        {aside ? (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
              {children}
            </div>
            <PageAsideContext.Provider value={true}>
              <aside className="flex min-w-0 flex-col gap-4 lg:col-span-1">
                {aside}
              </aside>
            </PageAsideContext.Provider>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-5">{children}</div>
        )}
      </SectionDepthContext.Provider>
    </main>
  );
}

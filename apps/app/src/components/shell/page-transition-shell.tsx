"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

const ReactAny = React as unknown as {
  ViewTransition?: React.ComponentType<{
    name?: string;
    children: React.ReactNode;
  }>;
};

/**
 * Fluid inner page-content transition wrapper (Wave 1 / wh-u1).
 *
 * Scoped strictly inside `AppFrameMainContainer` so PrimarySidebar, SectionSidebar,
 * unified 52px Top Bar (`FrameHeader`), and AI Copilot panel never flicker or remount.
 * Respects `prefers-reduced-motion: reduce` via CSS in globals.css.
 */
export function PageTransitionShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const MaybeViewTransition = ReactAny.ViewTransition;

  const content = (
    <div
      key={pathname}
      data-slot="page-transition-content"
      className="page-content-enter min-h-full"
    >
      {children}
    </div>
  );

  if (MaybeViewTransition) {
    return (
      <MaybeViewTransition name="page-content">
        {content}
      </MaybeViewTransition>
    );
  }

  return content;
}

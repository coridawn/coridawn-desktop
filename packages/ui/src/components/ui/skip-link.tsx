import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface SkipLinkProps
  extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  label?: string;
}

/**
 * Keyboard-accessible skip navigation link (WCAG 2.4.1 Bypass Blocks).
 * Visually hidden until focused via Tab, then appears as a high-contrast pill.
 */
export function SkipLink({
  href = "#main-content",
  label = "Skip to main content",
  className,
  children,
  ...props
}: SkipLinkProps): React.ReactElement {
  return (
    <a
      data-slot="skip-link"
      href={href}
      className={cn(
        "sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[100] focus:inline-flex focus:min-h-9 focus:items-center focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-popover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      {...props}
    >
      {children ?? label}
    </a>
  );
}

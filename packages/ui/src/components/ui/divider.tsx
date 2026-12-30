"use client";

import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  BORDER_COLOR_MAP,
  type ColorKeyword,
} from "@coridawn/ui/lib/coridawn-layout";

export interface DividerProps extends React.HTMLAttributes<HTMLDivElement> {
  color?: ColorKeyword;
  direction?: "inline" | "block";
}

/**
 * Coridawn UI flow-relative Divider (supports inline horizontal or block vertical rules).
 */
export function Divider({
  color = "subdued",
  direction = "inline",
  className,
  style,
  ...rest
}: DividerProps): React.ReactElement {
  return (
    <div
      role="separator"
      aria-orientation={direction === "inline" ? "horizontal" : "vertical"}
      data-slot="divider"
      className={cn(
        "shrink-0",
        direction === "inline" ? "h-px w-full" : "h-full min-h-4 w-px",
        className,
      )}
      style={{
        backgroundColor: BORDER_COLOR_MAP[color],
        ...style,
      }}
      {...rest}
    />
  );
}

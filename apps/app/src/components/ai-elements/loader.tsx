"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface LoaderProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "default" | "lg";
  label?: string;
}

export function Loader({
  size = "default",
  label,
  className,
  ...props
}: LoaderProps) {
  const dotSize =
    size === "sm" ? "size-1" : size === "lg" ? "size-2" : "size-1.5";

  return (
    <div
      className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}
      role="status"
      aria-label={label || "Loading…"}
      {...props}
    >
      <div className="flex items-center gap-1">
        <span
          className={cn(
            "rounded-full bg-current animate-bounce [animation-delay:-0.3s]",
            dotSize,
          )}
        />
        <span
          className={cn(
            "rounded-full bg-current animate-bounce [animation-delay:-0.15s]",
            dotSize,
          )}
        />
        <span
          className={cn(
            "rounded-full bg-current animate-bounce",
            dotSize,
          )}
        />
      </div>
      {label && <span>{label}</span>}
      <span className="sr-only">{label || "Loading"}</span>
    </div>
  );
}

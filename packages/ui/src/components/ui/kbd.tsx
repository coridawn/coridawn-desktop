import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export function Kbd({
  className,
  variant = "surface",
  ...props
}: React.ComponentProps<"kbd"> & {
  variant?: "surface" | "shell";
}): React.ReactElement {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-md px-1.5 font-medium uppercase font-sans text-xs [&_svg:not([class*='size-'])]:size-3",
        variant === "shell"
          ? "bg-shell-active-bg text-shell-text-muted"
          : "border border-border bg-muted text-muted-foreground",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

export function KbdGroup({
  className,
  ...props
}: React.ComponentProps<"kbd">): React.ReactElement {
  return (
    <kbd
      className={cn("inline-flex items-center gap-1", className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}

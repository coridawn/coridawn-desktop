import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

interface TextShimmerProps extends React.ComponentProps<"span"> {
  duration?: number;
}

export function TextShimmer({
  children,
  className,
  duration = 2,
  style,
  ...props
}: TextShimmerProps): React.ReactElement {
  return (
    <span
      data-slot="text-shimmer"
      className={cn("relative inline-block", className)}
      style={style}
      {...props}
    >
      {/* Always-visible base text */}
      <span>{children}</span>

      {/* Animated overlay-blended shimmer */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0",
          "animate-text-shimmer",
          "bg-[linear-gradient(110deg,transparent_38%,var(--color-white-alpha-900)_50%,transparent_62%)]",
          "bg-[length:250%_100%] bg-clip-text text-transparent",
          "bg-blend-overlay bg-opacity-50",
          "motion-reduce:hidden",
        )}
        style={{
          animationDuration: `${duration}s`,
        }}
      >
        {children}
      </span>
    </span>
  );
}

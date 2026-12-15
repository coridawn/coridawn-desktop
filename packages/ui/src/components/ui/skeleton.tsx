import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export type SkeletonVariant =
  | "default"
  | "text"
  | "heading"
  | "card"
  | "circle"
  | "pill";

const SKELETON_VARIANT_CLASSES: Record<SkeletonVariant, string> = {
  default: "rounded-control",
  text: "h-3.5 w-full rounded-sm",
  heading: "h-5 w-48 rounded-control",
  card: "h-28 w-full rounded-frame",
  circle: "size-9 rounded-full",
  pill: "h-7 w-24 rounded-full",
};

export interface SkeletonProps extends React.ComponentProps<"div"> {
  variant?: SkeletonVariant;
  lines?: number;
}

/**
 * Coridawn UI loading skeleton with single or multi-line presets and GPU-mode awareness.
 */
export function Skeleton({
  className,
  variant = "default",
  lines = 1,
  ...props
}: SkeletonProps): React.ReactElement {
  if (variant === "text" && lines > 1) {
    return (
      <div className={cn("flex flex-col gap-2", className)} {...props}>
        {Array.from({ length: lines }).map((_, index) => (
          <div
            key={index}
            data-slot="skeleton"
            className={cn(
              "cd-skeleton animate-skeleton",
              SKELETON_VARIANT_CLASSES.text,
              index === lines - 1 && "w-3/4",
            )}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "cd-skeleton animate-skeleton",
        SKELETON_VARIANT_CLASSES[variant],
        className,
      )}
      data-slot="skeleton"
      {...props}
    />
  );
}

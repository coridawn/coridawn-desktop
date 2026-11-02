"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [button&,a&]:cursor-pointer",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-6 px-2.5 text-xs sm:h-5 sm:px-2",
        lg: "h-7 px-3 text-sm sm:h-6 sm:px-2.5",
        sm: "h-5 px-2 text-[11px] leading-tight sm:h-4.5 sm:px-1.5",
      },
      variant: {
        default:
          "border-border bg-surface-secondary text-foreground [button&,a&]:hover:bg-muted",
        success:
          "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-300",
        warning:
          "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/40 dark:bg-amber-950/40 dark:text-amber-300",
        critical:
          "border-red-200 bg-red-50 text-red-900 dark:border-red-800/40 dark:bg-red-950/40 dark:text-red-300",
        destructive:
          "border-red-200 bg-red-50 text-red-900 dark:border-red-800/40 dark:bg-red-950/40 dark:text-red-300",
        error:
          "border-red-200 bg-red-50 text-red-900 dark:border-red-800/40 dark:bg-red-950/40 dark:text-red-300",
        info:
          "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800/40 dark:bg-blue-950/40 dark:text-blue-300",
        neutral:
          "border-border bg-muted text-foreground [button&,a&]:hover:bg-accent",
        secondary:
          "border-border bg-muted text-foreground [button&,a&]:hover:bg-accent",
        ai:
          "border-purple-200 bg-purple-50 text-purple-900 dark:border-purple-800/40 dark:bg-purple-950/40 dark:text-purple-300",
        outline:
          "border-border bg-transparent text-foreground [button&,a&]:hover:bg-surface-secondary",
      },
    },
  },
);

const STATUS_DOT_COLOR: Partial<
  Record<NonNullable<VariantProps<typeof badgeVariants>["variant"]>, string>
> = {
  success: "bg-emerald-600 dark:bg-emerald-400",
  warning: "bg-amber-600 dark:bg-amber-400",
  critical: "bg-red-600 dark:bg-red-400",
  destructive: "bg-red-600 dark:bg-red-400",
  error: "bg-red-600 dark:bg-red-400",
  info: "bg-blue-600 dark:bg-blue-400",
  ai: "bg-purple-600 dark:bg-purple-400",
};

export interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
  showDot?: boolean;
}

export function Badge({
  className,
  variant = "default",
  size,
  render,
  showDot,
  children,
  ...props
}: BadgeProps): React.ReactElement {
  const dotColor = variant ? STATUS_DOT_COLOR[variant] : undefined;
  const shouldShowDot = showDot ?? Boolean(dotColor);

  const defaultProps = {
    children: (
      <>
        {shouldShowDot && dotColor && (
          <span
            aria-hidden="true"
            data-status-icon=""
            className={cn("size-1.5 shrink-0 rounded-full", dotColor)}
          />
        )}
        {children}
      </>
    ),
    className: cn(badgeVariants({ className, size, variant })),
    "data-slot": "badge",
    "data-status": dotColor ? variant : undefined,
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

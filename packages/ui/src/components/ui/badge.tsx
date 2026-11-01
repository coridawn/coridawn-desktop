"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-transparent font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [button&,a&]:cursor-pointer [button&,a&]:pointer-coarse:after:absolute [button&,a&]:pointer-coarse:after:size-full [button&,a&]:pointer-coarse:after:min-h-10 [button&,a&]:pointer-coarse:after:min-w-10",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default:
          "h-6 min-w-5.5 px-2 text-xs sm:h-5 sm:min-w-5",
        lg: "h-6.5 min-w-6.5 px-2.5 text-sm sm:h-6 sm:min-w-6",
        sm: "h-5 min-w-5 rounded-xs px-1.5 text-xs sm:h-4.5 sm:min-w-4.5",
      },
      variant: {
        default:
          "bg-primary text-primary-foreground [button&,a&]:hover:bg-primary/90",
        destructive:
          "bg-destructive/12 text-destructive-foreground border-destructive/20 [button&,a&]:hover:bg-destructive/18",
        error:
          "bg-destructive/12 text-destructive-foreground border-destructive/20",
        info: "bg-info/12 text-info-foreground border-info/20",
        outline:
          "border-border bg-card text-foreground [button&,a&]:hover:bg-tint",
        secondary:
          "bg-tint text-secondary-foreground border-border [button&,a&]:hover:bg-muted",
        success:
          "bg-success/12 text-success-foreground border-success/20",
        warning:
          "bg-warning/15 text-warning-foreground border-warning/25",
      },
    },
  },
);

const STATUS_DOT_COLOR: Partial<
  Record<NonNullable<VariantProps<typeof badgeVariants>["variant"]>, string>
> = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
  destructive: "bg-destructive",
  info: "bg-info",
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

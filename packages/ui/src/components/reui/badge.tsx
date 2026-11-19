import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@indisoftpro/ui/lib/utils";

const badgeVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center w-fit rounded-full border-0 h-5 px-2 text-xs font-medium tabular-nums whitespace-nowrap outline-none transition-shadow",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3",
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        neutral: "bg-[var(--fill-secondary)] text-foreground",
        outline: "border border-border bg-surface text-foreground",
        secondary: "bg-[var(--fill-secondary)] text-foreground",
        info: "bg-badge-info text-badge-info-foreground",
        success: "bg-badge-success text-badge-success-foreground",
        warning: "bg-badge-warning text-badge-warning-foreground",
        caution: "bg-badge-caution text-badge-caution-foreground",
        critical: "bg-badge-critical text-badge-critical-foreground",
        destructive: "bg-badge-critical text-badge-critical-foreground",
        ai: "bg-badge-ai text-badge-ai-foreground",
        focus: "bg-focus text-focus-foreground",
        invert: "bg-invert text-invert-foreground",
        "primary-light": "bg-primary/20 text-primary",
        "warning-light": "bg-badge-warning text-badge-warning-foreground",
        "success-light": "bg-badge-success text-badge-success-foreground",
        "info-light": "bg-badge-info text-badge-info-foreground",
        "caution-light": "bg-badge-caution text-badge-caution-foreground",
        "destructive-light": "bg-badge-critical text-badge-critical-foreground",
        "ai-light": "bg-badge-ai text-badge-ai-foreground",
        "invert-light": "bg-invert/20 text-foreground",
        "focus-light": "bg-focus/20 text-focus-foreground",
        "primary-outline": "border bg-surface border-border text-primary",
        "warning-outline":
          "border bg-surface border-badge-warning-border text-badge-warning-foreground",
        "success-outline":
          "border bg-surface border-badge-success-border text-badge-success-foreground",
        "info-outline":
          "border bg-surface border-badge-info-border text-badge-info-foreground",
        "caution-outline":
          "border bg-surface border-badge-caution-border text-badge-caution-foreground",
        "destructive-outline":
          "border bg-surface border-badge-critical-border text-badge-critical-foreground",
        "ai-outline":
          "border bg-surface border-badge-ai-border text-badge-ai-foreground",
        "invert-outline": "border bg-surface border-border text-foreground",
        "focus-outline":
          "border bg-surface border-border text-focus-foreground",
      },
      size: {
        xs: "h-5 min-w-5 px-1.5 text-xs gap-1",
        sm: "h-5 min-w-5 px-2 text-xs gap-1",
        default: "h-5 min-w-5 px-2 text-xs gap-1",
        lg: "h-5.5 min-w-5.5 px-2.5 text-label gap-1",
        xl: "h-6 min-w-6 px-2.5 text-label gap-1.5",
      },
      /** `default`: pill radius. `full`: pill radius. `control`: control radius. */
      radius: {
        default: "rounded-full",
        full: "rounded-full",
        control: "rounded-control",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      radius: "full",
    },
  },
);

interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
  radius?: VariantProps<typeof badgeVariants>["radius"];
}

function Badge({
  className,
  variant,
  size,
  radius,
  render,
  ...props
}: BadgeProps) {
  const defaultProps = {
    "data-slot": "badge",
    className: cn(badgeVariants({ variant, size, radius, className })),
  };

  return useRender({
    defaultTagName: "span",
    render,
    props: mergeProps<"span">(defaultProps, props),
  });
}

export { Badge, badgeVariants, type BadgeProps };

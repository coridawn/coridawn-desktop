import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@indisoftpro/ui/lib/utils";

const badgeVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center w-fit border border-transparent font-medium whitespace-nowrap outline-none transition-shadow",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3",
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border-border bg-card text-foreground",
        secondary: "bg-surface-selected text-foreground",
        info: "bg-badge-info-solid text-badge-info-solid-foreground",
        success: "bg-badge-success-solid text-badge-success-solid-foreground",
        warning: "bg-badge-warning-solid text-badge-warning-solid-foreground",
        caution: "bg-badge-caution-solid text-badge-caution-solid-foreground",
        destructive:
          "bg-badge-critical-solid text-badge-critical-solid-foreground",
        ai: "bg-badge-ai-solid text-badge-ai-solid-foreground",
        focus: "bg-focus text-focus-foreground",
        invert: "bg-invert text-invert-foreground",
        "primary-light": "bg-primary/20 text-primary",
        "warning-light":
          "bg-badge-warning text-badge-warning-foreground border-badge-warning-border",
        "success-light":
          "bg-badge-success text-badge-success-foreground border-badge-success-border",
        "info-light":
          "bg-badge-info text-badge-info-foreground border-badge-info-border",
        "caution-light":
          "bg-badge-caution text-badge-caution-foreground border-badge-caution-border",
        "destructive-light": "bg-badge-critical text-badge-critical-foreground",
        "ai-light":
          "bg-badge-ai text-badge-ai-foreground border-badge-ai-border",
        "invert-light": "bg-invert/20 text-foreground",
        "focus-light": "bg-focus/20 text-focus-foreground",
        "primary-outline": "bg-background border-border text-primary",
        "warning-outline":
          "bg-background border-badge-warning-border text-badge-warning-foreground",
        "success-outline":
          "bg-background border-badge-success-border text-badge-success-foreground",
        "info-outline":
          "bg-background border-badge-info-border text-badge-info-foreground",
        "caution-outline":
          "bg-background border-badge-caution-border text-badge-caution-foreground",
        "destructive-outline":
          "bg-background border-badge-critical-border text-badge-critical-foreground",
        "ai-outline":
          "bg-background border-badge-ai-border text-badge-ai-foreground",
        "invert-outline": "bg-background border-border text-invert-foreground",
        "focus-outline": "bg-background border-border text-focus-foreground",
      },
      size: {
        xs: "px-1 py-0.25 text-3xs leading-none h-4 min-w-4 gap-1",
        sm: "px-1 py-0.25 text-2xs leading-none h-4.5 min-w-4.5 gap-1",
        default: "px-1.25 py-0.5 text-xs h-5 min-w-5 gap-1",
        lg: "px-1.5 py-0.5 text-label h-5.5 min-w-5.5 gap-1",
        xl: "px-2 py-0.75 text-sm h-6 min-w-6 gap-1.5",
      },
      /** `default`: active style radius. `full`: pill radius. */
      radius: {
        default: "rounded-sm",
        full: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      radius: "default",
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

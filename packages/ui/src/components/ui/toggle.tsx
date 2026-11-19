"use client";

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export const toggleVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control border-0 font-medium text-label text-foreground outline-none transition-[background-color,box-shadow,color] duration-[var(--duration-fast)] hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50 data-pressed:bg-surface-selected data-pressed:text-foreground [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default:
          "h-[var(--control-h-default)] min-w-[var(--control-h-default)] px-3 text-label",
        lg: "h-[var(--control-h-lg)] min-w-[var(--control-h-lg)] px-3.5 text-body",
        sm: "h-[var(--control-h-compact)] min-w-[var(--control-h-compact)] px-2.5 text-label",
      },
      variant: {
        default: "",
        outline:
          "bg-secondary text-secondary-foreground shadow-button hover:bg-surface-hover hover:shadow-button-hover data-pressed:bg-surface-selected data-pressed:shadow-button-inset",
      },
    },
  },
);

export function Toggle({
  className,
  variant,
  size,
  ...props
}: TogglePrimitive.Props &
  VariantProps<typeof toggleVariants>): React.ReactElement {
  return (
    <TogglePrimitive
      className={cn(toggleVariants({ className, size, variant }))}
      data-slot="toggle"
      {...props}
    />
  );
}

export { TogglePrimitive };

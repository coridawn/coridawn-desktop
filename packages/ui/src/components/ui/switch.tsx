"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export function Switch({
  className,
  ...props
}: SwitchPrimitive.Root.Props): React.ReactElement {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // Layout
        "inline-flex shrink-0 items-center",

        // Dimensions
        "h-4 w-8.5 p-0.5",

        // Appearance
        "rounded-full border-0 outline-none shadow-control-inset",
        "transition-colors duration-[var(--duration-normal)]",

        // States
        "data-checked:bg-primary data-[checked]:bg-primary",
        "data-unchecked:bg-surface-selected",

        // Focus
        "focus-visible:outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring",
        "focus-visible:ring-offset-1",

        // Disabled
        "data-disabled:cursor-not-allowed",
        "data-disabled:opacity-50",

        // Custom styles
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          // Dimensions
          "block h-3 w-4 shrink-0",

          // Appearance
          "rounded-full bg-surface shadow-control-knob",

          // Position
          "translate-x-0",

          // Animation
          "transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]",

          // Checked state
          "data-checked:translate-x-[14px]",

          // RTL support
          "rtl:data-checked:-translate-x-[14px]",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { SwitchPrimitive };

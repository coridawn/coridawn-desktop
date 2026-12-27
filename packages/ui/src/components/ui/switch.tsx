"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import type React from "react";
import { cn } from "@coridawn/ui/lib/utils";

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

        // Dimensions (`before:-inset-y-1` expands hit target height to 24px for WCAG 2.2 AA)
        "relative h-4 w-8.5 p-0.5 before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",

        // Appearance
        "rounded-full border-0 outline-none shadow-control-inset",
        "transition-colors duration-normal",

        // States
        "data-checked:bg-primary data-[checked]:bg-primary",
        "data-unchecked:bg-surface-selected",

        // Focus
        "focus-visible:outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring",
        "focus-visible:ring-offset-1",

        // Disabled & Invalid
        "data-disabled:cursor-not-allowed",
        "data-disabled:opacity-50",
        "aria-invalid:shadow-input-critical",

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
          "transition-transform duration-fast ease-standard",

          // Checked state
          "data-checked:translate-x-3.5",

          // RTL support
          "rtl:data-checked:-translate-x-3.5",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { SwitchPrimitive };

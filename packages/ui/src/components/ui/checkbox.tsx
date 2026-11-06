"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { CheckIcon } from "./icons";
import { Checkbox as CheckboxPrimitive } from "radix-ui";

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // Base & Layout
        "peer size-4 shrink-0 rounded",

        // Shadows & Transitions
        "shadow-(--p-shadow-input)",

        // Outline & Focus
        "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",

        // Disabled & Invalid States
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20",

        // Checked State
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:shadow-primary",

        // Dark Mode
        "dark:bg-input/30 dark:aria-invalid:ring-destructive/40 dark:data-[state=checked]:bg-primary",

        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none"
      >
        <CheckIcon className="size-3.5" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };

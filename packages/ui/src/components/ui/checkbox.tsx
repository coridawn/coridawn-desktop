"use client";

import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "@indisoftpro/ui/lib/utils";
import { CheckIcon, MinusIcon } from "./icons";

export type CheckboxProps = Omit<CheckboxPrimitive.Root.Props, "checked"> & {
  checked?: boolean | "indeterminate";
};

function Checkbox({
  className,
  checked,
  indeterminate,
  ...props
}: CheckboxProps): React.ReactElement {
  const isIndeterminate = checked === "indeterminate" || Boolean(indeterminate);
  const resolvedChecked = checked === "indeterminate" ? false : checked;

  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      checked={resolvedChecked}
      indeterminate={isIndeterminate}
      className={cn(
        // Base & Layout (`inline-flex` required because BaseUI Checkbox renders a <span>)
        "peer inline-flex items-center justify-center align-middle size-4 min-w-4 min-h-4 shrink-0 rounded-[4px] border-0 bg-surface cursor-pointer",

        // Unchecked Hairline Ring & Transitions
        "shadow-checkbox-unchecked transition-shadow duration-[var(--duration-fast)] hover:bg-surface-hover hover:shadow-checkbox-hover",

        // Outline & Focus
        "outline-none focus-visible:outline-2 focus-visible:outline-[var(--focus)] focus-visible:outline-offset-1",

        // Disabled & Invalid States
        "disabled:cursor-not-allowed disabled:bg-[var(--color-fill-disabled)] disabled:shadow-checkbox-disabled disabled:opacity-100",
        "aria-invalid:shadow-input-critical aria-invalid:focus-visible:shadow-input-critical-focus",

        // Checked & Indeterminate States
        "data-checked:bg-primary data-checked:text-primary-foreground data-checked:shadow-[var(--p-shadow-choice-checked)]",
        "data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:shadow-[var(--p-shadow-choice-checked)]",
        "data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:shadow-[var(--p-shadow-choice-checked)]",
        "data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground data-[state=indeterminate]:shadow-[var(--p-shadow-choice-checked)]",

        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current transition-none"
      >
        {isIndeterminate ? (
          <MinusIcon className="size-3 stroke-[2.5]" />
        ) : (
          <CheckIcon className="size-3 stroke-[2.5]" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };

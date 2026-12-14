"use client";

import * as React from "react";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cn } from "@coridawn/ui/lib/utils";

export function RadioGroup({
  className,
  ...props
}: RadioGroupPrimitive.Props): React.ReactElement {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

export function RadioGroupItem({
  className,
  ...props
}: RadioPrimitive.Root.Props): React.ReactElement {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      className={cn(
        "inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-surface shadow-checkbox-unchecked transition-colors",
        "outline-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-1",
        "disabled:cursor-not-allowed disabled:bg-fill-disabled disabled:shadow-checkbox-disabled disabled:opacity-100",
        "data-checked:bg-primary data-checked:text-primary-foreground data-checked:shadow-choice-checked",
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="size-1.5 rounded-full bg-current"
      />
    </RadioPrimitive.Root>
  );
}

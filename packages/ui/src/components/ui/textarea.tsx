"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps } from "@base-ui/react/merge-props";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export type TextareaProps = React.ComponentPropsWithoutRef<"textarea"> &
  React.RefAttributes<HTMLTextAreaElement> & {
    size?: "sm" | "default" | "lg" | number;
    unstyled?: boolean;
  };

export function Textarea({
  className,
  size = "default",
  unstyled = false,
  ref,
  ...props
}: TextareaProps): React.ReactElement {
  return (
    <span
      className={
        cn(
          !unstyled && [
            "relative inline-flex w-full items-center rounded-control border-0 bg-surface text-body text-foreground shadow-input transition-shadow duration-[var(--duration-fast)]",
            "hover:shadow-input-strong",
            "has-focus-visible:shadow-input-focus focus-within:shadow-input-focus",
            "has-aria-invalid:shadow-input-critical has-focus-visible:has-aria-invalid:shadow-input-critical-focus",
            "data-[ai=true]:shadow-input-ai has-[[data-ai=true]]:shadow-input-ai data-[ai=true]:has-focus-visible:shadow-input-ai-focus has-[[data-ai=true]]:has-focus-visible:shadow-input-ai-focus",
            "has-disabled:bg-surface-subdued has-disabled:text-text-disabled has-disabled:shadow-input-disabled has-disabled:cursor-not-allowed",
          ],
          className,
        ) || undefined
      }
      data-size={size}
      data-slot="textarea-control"
    >
      <FieldPrimitive.Control
        ref={ref}
        value={props.value}
        defaultValue={props.defaultValue}
        disabled={props.disabled}
        id={props.id}
        name={props.name}
        render={(defaultProps: React.ComponentProps<"textarea">) => (
          <textarea
            className={cn(
              "field-sizing-content min-h-18 w-full rounded-[inherit] bg-transparent px-3 py-2 text-body text-foreground outline-none focus-visible:outline-none placeholder:text-text-disabled max-sm:min-h-20",
              size === "sm" &&
                "min-h-16 px-2.5 py-1.5 text-label max-sm:min-h-20",
              size === "lg" &&
                "min-h-20 px-3.5 py-2 text-body max-sm:min-h-22",
            )}
            data-slot="textarea"
            {...mergeProps(defaultProps, props)}
          />
        )}
      />
    </span>
  );
}

export { FieldPrimitive };

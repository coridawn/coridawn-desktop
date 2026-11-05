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
            // layout + surface
            "relative inline-flex w-full items-center rounded-lg border border-input bg-card overflow-hidden text-sm",

            "hover:bg-neutral-50/75",

            // resting depth
            "transition-[box-shadow,border-color,background-color]",
            "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)]",
            "not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
            // focus (Shopify): 2px blue border (1px border + 1px inset ring) + flat 3px light-blue ring
            "has-focus-visible:border-blue-600 has-focus-visible:inset-ring-[0.25px] has-focus-visible:inset-ring-blue-600",
            "has-focus-visible:ring-2 has-focus-visible:ring-blue-500/20",
            // invalid
            "has-aria-invalid:border-destructive/36",
            "has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:inset-ring-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16",
            // misc states
            "has-autofill:bg-foreground/4 has-disabled:opacity-64",
            "has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none",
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
              "field-sizing-content min-h-17.5 w-full rounded-[inherit] px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] text-foreground outline-none placeholder:text-muted-foreground/72 max-sm:min-h-20.5",
              size === "sm" &&
                "min-h-16.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] max-sm:min-h-19.5",
              size === "lg" &&
                "min-h-18.5 py-[calc(--spacing(2)-1px)] max-sm:min-h-21.5",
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

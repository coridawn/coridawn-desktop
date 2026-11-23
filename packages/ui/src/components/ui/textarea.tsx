"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps } from "@base-ui/react/merge-props";
import type * as React from "react";
import {
  controlAriaDataProps,
  controlSurfaceVariants,
  normalizeControlSize,
  normalizeControlVariant,
  type ControlSize,
  type ControlVariant,
} from "@indisoftpro/ui/lib/control-styles";
import { cn } from "@indisoftpro/ui/lib/utils";

export type TextareaProps = React.ComponentPropsWithoutRef<"textarea"> &
  React.RefAttributes<HTMLTextAreaElement> & {
    size?: ControlSize | number;
    variant?: ControlVariant;
    invalid?: boolean;
    ai?: boolean;
    unstyled?: boolean;
  };

export function Textarea({
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  unstyled = false,
  ref,
  "aria-invalid": ariaInvalidProp,
  ...props
}: TextareaProps): React.ReactElement {
  const sizeKey = normalizeControlSize(size);
  const variantKey = normalizeControlVariant(variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: ariaInvalidProp,
    dataAi: (props as { "data-ai"?: boolean | "true" | "false" })["data-ai"],
  });

  return (
    <span
      className={
        cn(
          !unstyled && [
            controlSurfaceVariants({ variant: variantKey }),
            "text-body",
          ],
          className,
        ) || undefined
      }
      data-ai={ariaData["data-ai"]}
      data-size={sizeKey}
      data-slot="textarea-control"
      data-variant={unstyled ? undefined : variantKey}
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
            aria-invalid={ariaData["aria-invalid"]}
            className={cn(
              "field-sizing-content min-h-18 w-full rounded-[inherit] bg-transparent px-3 py-2 text-body text-foreground outline-none focus-visible:outline-none placeholder:text-text-disabled max-sm:min-h-20",
              (sizeKey === "xs" || sizeKey === "sm") &&
                "min-h-16 px-2.5 py-1.5 text-label max-sm:min-h-20",
              (sizeKey === "lg" || sizeKey === "xl") &&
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

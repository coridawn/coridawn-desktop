"use client";

import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import {
  MinusIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import * as React from "react";
import {
  controlAriaDataProps,
  controlInputWrapperSizeVariants,
  controlSurfaceVariants,
  normalizeControlSize,
  normalizeControlVariant,
  type CanonicalControlSize,
  type ControlSize,
  type ControlVariant,
} from "@indisoftpro/ui/lib/control-styles";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Label } from "@indisoftpro/ui/components/ui/label";

export const NumberFieldContext: React.Context<{
  fieldId: string;
  size: CanonicalControlSize;
  variant: ReturnType<typeof normalizeControlVariant>;
  invalid?: boolean;
  ai?: boolean;
} | null> = React.createContext<{
  fieldId: string;
  size: CanonicalControlSize;
  variant: ReturnType<typeof normalizeControlVariant>;
  invalid?: boolean;
  ai?: boolean;
} | null>(null);

export function NumberField({
  id,
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  ...props
}: NumberFieldPrimitive.Root.Props & {
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
}): React.ReactElement {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const sizeKey = normalizeControlSize(size);
  const variantKey = normalizeControlVariant(variant);

  return (
    <NumberFieldContext.Provider
      value={{ fieldId, size: sizeKey, variant: variantKey, invalid, ai }}
    >
      <NumberFieldPrimitive.Root
        className={cn(
          "flex w-full flex-col items-start gap-label-gap",
          className,
        )}
        data-ai={ai ? "true" : undefined}
        data-size={sizeKey}
        data-slot="number-field"
        id={fieldId}
        {...props}
      />
    </NumberFieldContext.Provider>
  );
}

export function NumberFieldGroup({
  className,
  ...props
}: NumberFieldPrimitive.Group.Props): React.ReactElement {
  const ctx = React.useContext(NumberFieldContext);
  const ariaData = controlAriaDataProps({
    invalid: ctx?.invalid,
    ai: ctx?.ai,
    ariaInvalid: (props as { "aria-invalid"?: boolean | "true" | "false" })[
      "aria-invalid"
    ],
  });

  return (
    <NumberFieldPrimitive.Group
      aria-invalid={ariaData["aria-invalid"]}
      className={cn(
        controlSurfaceVariants({ variant: ctx?.variant ?? "default" }),
        controlInputWrapperSizeVariants({ size: ctx?.size ?? "md" }),
        "justify-between",
        className,
      )}
      data-ai={ariaData["data-ai"]}
      data-slot="input-control"
      {...props}
    />
  );
}

export function NumberFieldDecrement({
  className,
  ...props
}: NumberFieldPrimitive.Decrement.Props): React.ReactElement {
  return (
    <NumberFieldPrimitive.Decrement
      className={cn(
        "relative flex h-full shrink-0 cursor-pointer items-center justify-center rounded-s-control in-data-[size=sm]:px-2.5 px-3 transition-colors hover:bg-surface-hover",
        className,
      )}
      data-slot="number-field-decrement"
      {...props}
    >
      <MinusIcon />
    </NumberFieldPrimitive.Decrement>
  );
}

export function NumberFieldIncrement({
  className,
  ...props
}: NumberFieldPrimitive.Increment.Props): React.ReactElement {
  return (
    <NumberFieldPrimitive.Increment
      className={cn(
        "relative flex h-full shrink-0 cursor-pointer items-center justify-center rounded-e-control in-data-[size=sm]:px-2.5 px-3 transition-colors hover:bg-surface-hover",
        className,
      )}
      data-slot="number-field-increment"
      {...props}
    >
      <PlusIcon />
    </NumberFieldPrimitive.Increment>
  );
}

export function NumberFieldInput({
  className,
  align = "left",
  ...props
}: NumberFieldPrimitive.Input.Props & {
  align?: "left" | "center" | "right";
}): React.ReactElement {
  return (
    <NumberFieldPrimitive.Input
      className={cn(
        "h-full w-full min-w-0 grow bg-transparent in-data-[size=sm]:px-2.5 px-3 text-foreground tabular-nums outline-none focus-visible:outline-none",
        align === "right"
          ? "text-right"
          : align === "center"
            ? "text-center"
            : "text-left",
        className,
      )}
      data-slot="number-field-input"
      {...props}
    />
  );
}

export function NumberFieldScrubArea({
  className,
  label,
  ...props
}: NumberFieldPrimitive.ScrubArea.Props & {
  label: string;
}): React.ReactElement {
  const context = React.useContext(NumberFieldContext);

  if (!context) {
    throw new Error(
      "NumberFieldScrubArea must be used within a NumberField component for accessibility.",
    );
  }

  return (
    <NumberFieldPrimitive.ScrubArea
      className={cn("flex cursor-ew-resize", className)}
      data-slot="number-field-scrub-area"
      {...props}
    >
      <Label className="cursor-ew-resize" htmlFor={context.fieldId}>
        {label}
      </Label>
      <NumberFieldPrimitive.ScrubAreaCursor className="drop-shadow-xs filter">
        <CursorGrowIcon />
      </NumberFieldPrimitive.ScrubAreaCursor>
    </NumberFieldPrimitive.ScrubArea>
  );
}

export function CursorGrowIcon(
  props: React.ComponentProps<"svg">,
): React.ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="currentColor"
      height="14"
      stroke="var(--surface)"
      viewBox="0 0 24 14"
      width="26"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M19.5 5.5L6.49737 5.51844V2L1 6.9999L6.5 12L6.49737 8.5L19.5 8.5V12L25 6.9999L19.5 2V5.5Z" />
    </svg>
  );
}

export { NumberFieldPrimitive };

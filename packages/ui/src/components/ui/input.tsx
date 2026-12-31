"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import { XIcon } from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import type * as React from "react";
import {
  controlAriaDataProps,
  controlInputWrapperSizeVariants,
  controlSurfaceVariants,
  controlTextSize,
  normalizeControlSize,
  normalizeControlVariant,
  type ControlSize,
  type ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import { cn } from "@coridawn/ui/lib/utils";

/**
 * Surface + size for anything that should look like a text field.
 * Composed from shared `controlSurfaceVariants` + `controlInputWrapperSizeVariants`.
 */
export function inputControlVariants(options?: {
  size?: ControlSize | number;
  variant?: ControlVariant;
  className?: string;
}): string {
  return cn(
    controlSurfaceVariants({
      variant: normalizeControlVariant(options?.variant),
    }),
    controlInputWrapperSizeVariants({
      size: normalizeControlSize(options?.size),
    }),
    options?.className,
  );
}

export type InputSize = ControlSize;
export type InputVariant = ControlVariant;

export type InputProps = Omit<
  InputPrimitive.Props & React.RefAttributes<HTMLInputElement>,
  "size"
> & {
  /** Visual size (`xs` | `sm` | `md` | `lg` | `xl`), or a number for the native `size` attribute. */
  size?: InputSize | number;
  variant?: InputVariant;
  invalid?: boolean;
  ai?: boolean;
  clearable?: boolean;
  onClear?: () => void;
  loading?: boolean;
  unstyled?: boolean;
  nativeInput?: boolean;
};

export function Input({
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  clearable = false,
  onClear,
  loading = false,
  unstyled = false,
  nativeInput = false,
  style,
  "aria-invalid": ariaInvalidProp,
  ...props
}: InputProps): React.ReactElement {
  const sizeKey = normalizeControlSize(size);
  const variantKey = normalizeControlVariant(variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: ariaInvalidProp,
    dataAi: (props as { "data-ai"?: boolean | "true" | "false" })["data-ai"],
  });
  const hasTrailingAdornment =
    loading ||
    (clearable && Boolean(props.value) && !props.disabled && !props.readOnly);

  const inputClassName = cn(
    // base
    "h-full w-full min-w-0 rounded-[inherit] bg-transparent text-foreground outline-none focus-visible:outline-none",
    controlTextSize[sizeKey],
    hasTrailingAdornment && "pe-8",
    "placeholder:text-text-disabled",
    "autofill:[-webkit-text-fill-color:var(--foreground)]",
    // native types
    props.type === "search" && [
      "[&::-webkit-search-cancel-button]:appearance-none",
      "[&::-webkit-search-decoration]:appearance-none",
      "[&::-webkit-search-results-button]:appearance-none",
      "[&::-webkit-search-results-decoration]:appearance-none",
    ],
    props.type === "file" &&
      "text-muted-foreground file:me-3 file:bg-transparent file:text-label file:font-medium file:text-foreground",
  );

  const controlClassName = cn(
    !unstyled && inputControlVariants({ size: sizeKey, variant: variantKey }),
    className,
  );

  return (
    <span
      className={controlClassName || undefined}
      data-ai={ariaData["data-ai"]}
      data-size={typeof size === "number" ? size : sizeKey}
      data-slot={unstyled ? undefined : "input-control"}
      data-variant={unstyled ? undefined : variantKey}
    >
      {nativeInput || props.type === "file" ? (
        <input
          aria-invalid={ariaData["aria-invalid"]}
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={typeof style === "function" ? undefined : style}
          {...props}
        />
      ) : (
        <InputPrimitive
          aria-invalid={ariaData["aria-invalid"]}
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={style}
          {...props}
        />
      )}
      {loading && (
        <Spinner
          aria-hidden="true"
          className="pointer-events-none absolute end-2.5 size-3.5 text-muted-foreground"
        />
      )}
      {!loading &&
        clearable &&
        Boolean(props.value) &&
        !props.disabled &&
        !props.readOnly && (
          <button
            aria-label="Clear input"
            className="absolute end-1.5 inline-flex size-5 items-center justify-center rounded-option text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            onClick={onClear}
            type="button"
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </button>
        )}
    </span>
  );
}

export { InputPrimitive };

"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

/**
 * Surface + size for anything that should look like a text field.
 * Exported so composite controls (dimension input, search rows, …) can wear
 * exactly the same skin and focus treatment as <Input>.
 *
 * size    → height / radius (the inner text size is handled in <Input>)
 * variant → outline (default) · soft (filled, borderless) · ghost (invisible until hover/focus)
 */
export const inputControlVariants = cva(
  [
    "relative inline-flex w-full items-center border-0 rounded-control transition-shadow duration-[var(--duration-fast)]",
    "hover:shadow-input-strong",
    "has-focus:shadow-input-focus focus-within:shadow-input-focus focus-visible:outline-none",
    "has-aria-invalid:shadow-input-critical has-focus:has-aria-invalid:shadow-input-critical-focus",
    "data-[ai=true]:shadow-input-ai has-[[data-ai=true]]:shadow-input-ai data-[ai=true]:has-focus:shadow-input-ai-focus has-[[data-ai=true]]:has-focus:shadow-input-ai-focus",
    "has-disabled:bg-surface-subdued has-disabled:text-text-disabled has-disabled:shadow-input-disabled has-disabled:cursor-not-allowed",
  ],
  {
    defaultVariants: {
      size: "default",
      variant: "outline",
    },
    variants: {
      size: {
        xs: "h-[var(--control-h-compact)] rounded-control text-label",
        sm: "h-[var(--control-h-compact)] rounded-control text-label",
        default: "h-[var(--control-h-default)] rounded-control text-label",
        lg: "h-[var(--control-h-lg)] rounded-control text-body",
        xl: "h-[var(--control-h-lg)] rounded-control text-body",
      },
      variant: {
        outline: "bg-surface text-foreground shadow-input",
        soft: "bg-surface-secondary text-foreground shadow-none hover:shadow-none hover:bg-surface-hover has-focus:bg-surface has-focus:shadow-input-focus",
        ghost:
          "bg-transparent text-foreground shadow-none hover:shadow-none hover:bg-surface-hover has-focus:bg-surface has-focus:shadow-input-focus",
      },
    },
  },
);

/** Horizontal padding + type size for the inner <input>, per size. */
const inputTextSize = {
  xs: "px-2.5 text-label",
  sm: "px-2.5 text-label",
  default: "px-3 text-label",
  lg: "px-3.5 text-body",
  xl: "px-3.5 text-body",
} as const;

export type InputSize = NonNullable<
  VariantProps<typeof inputControlVariants>["size"]
>;
export type InputVariant = NonNullable<
  VariantProps<typeof inputControlVariants>["variant"]
>;

export type InputProps = Omit<
  InputPrimitive.Props & React.RefAttributes<HTMLInputElement>,
  "size"
> & {
  /** Visual size, or a number for the native `size` attribute (character width). */
  size?: InputSize | number;
  variant?: InputVariant;
  unstyled?: boolean;
  nativeInput?: boolean;
};

export function Input({
  className,
  size = "default",
  variant = "outline",
  unstyled = false,
  nativeInput = false,
  style,
  ...props
}: InputProps): React.ReactElement {
  const sizeKey: InputSize = typeof size === "number" ? "default" : size;

  const inputClassName = cn(
    // base
    "h-full w-full min-w-0 rounded-[inherit] bg-transparent text-foreground outline-none focus-visible:outline-none",
    inputTextSize[sizeKey],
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
      "text-muted-foreground file:me-3 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
  );

  const controlClassName = cn(
    !unstyled && inputControlVariants({ size: sizeKey, variant }),
    className,
  );

  return (
    <span
      className={controlClassName || undefined}
      data-size={size}
      data-slot={unstyled ? undefined : "input-control"}
      data-variant={unstyled ? undefined : variant}
    >
      {nativeInput || props.type === "file" ? (
        <input
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={typeof style === "function" ? undefined : style}
          {...props}
        />
      ) : (
        <InputPrimitive
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={style}
          {...props}
        />
      )}
    </span>
  );
}

export { InputPrimitive };

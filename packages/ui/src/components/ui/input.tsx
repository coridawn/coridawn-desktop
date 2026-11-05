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
    // layout
    "relative inline-flex w-full items-center border text-sm not-dark:bg-clip-padding",
    // resting depth
    "transition-[box-shadow,border-color,background-color]",
    "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)]",
    "not-has-disabled:not-has-focus:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
    // focus (Shopify): 2px blue border (1px border + 1px inset ring) + flat 3px light-blue ring
    "has-focus:border-blue-600 has-focus:inset-ring-[0.25px] has-focus:inset-ring-blue-600",
    "has-focus:ring-2 has-focus:ring-blue-500/20",
    // invalid
    "has-aria-invalid:border-destructive/36",
    "has-focus:has-aria-invalid:border-destructive/64 has-focus:has-aria-invalid:inset-ring-destructive/64 has-focus:has-aria-invalid:ring-destructive/16",
    // misc states
    "has-autofill:bg-foreground/4 has-disabled:opacity-64",
    "has-[:disabled,:focus,[aria-invalid]]:shadow-none",
  ],
  {
    defaultVariants: {
      size: "default",
      variant: "outline",
    },
    variants: {
      size: {
        xs: "h-7 rounded-md text-xs",
        sm: "h-8 rounded-lg",
        default: "h-9 rounded-lg",
        lg: "h-10 rounded-lg",
        // Only ever used with a className height override in the app today (title input).
        xl: "h-11 rounded-lg",
      },
      variant: {
        outline: "border-input bg-card hover:bg-neutral-50/75",
        soft: "border-transparent bg-muted before:shadow-none! hover:bg-muted/70 has-focus:bg-card",
        ghost:
          "border-transparent bg-transparent before:shadow-none! hover:bg-muted/60 has-focus:bg-card",
      },
    },
  },
);

/** Horizontal padding + type size for the inner <input>, per size. */
const inputTextSize = {
  xs: "px-2 text-xs",
  sm: "px-2.5 text-sm",
  default: "px-3 text-sm",
  lg: "px-3.5 text-sm",
  xl: "px-3 text-sm",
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
    "h-full w-full min-w-0 rounded-inherit text-foreground outline-none",
    inputTextSize[sizeKey],
    "placeholder:text-muted-foreground/72",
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
      {nativeInput ? (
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

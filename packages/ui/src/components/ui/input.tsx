"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export type InputProps = Omit<
  InputPrimitive.Props & React.RefAttributes<HTMLInputElement>,
  "size"
> & {
  size?: "sm" | "default" | "lg" | "xl" | number;
  unstyled?: boolean;
  nativeInput?: boolean;
};

export function Input({
  className,
  size = "default",
  unstyled = false,
  nativeInput = false,
  style,
  ...props
}: InputProps): React.ReactElement {
  const inputClassName = cn(
    // base
    "h-full w-full min-w-0 rounded-inherit px-3 text-sm text-foreground outline-none",
    "placeholder:text-muted-foreground/72",
    "autofill:[-webkit-text-fill-color:var(--foreground)]",
    // sizes
    size === "sm" && "px-2.5 text-xs",
    size === "xl" && "px-2.5 text-2xl placeholder:text-muted-foreground",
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
    !unstyled && [
      // layout + surface
      "relative inline-flex w-full items-center rounded-md border border-input bg-card text-sm not-dark:bg-clip-padding",
      size === "sm" ? "h-7" : "h-9",
      // resting depth
      "transition-[box-shadow,border-color,background-color]",
      "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)]",
      "not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
      // focus (Shopify): 2px blue border (1px border + 1px inset ring) + flat 3px light-blue ring
      "has-focus-visible:border-blue-600 has-focus-visible:inset-ring-[0.25px] has-focus-visible:inset-ring-blue-600",
      "has-focus-visible:ring-[2px] has-focus-visible:ring-blue-500/20",
      // invalid
      "has-aria-invalid:border-destructive/36",
      "has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:inset-ring-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16",
      // misc states
      "has-autofill:bg-foreground/4 has-disabled:opacity-64",
      "has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none",
    ],
    className,
  );

  return (
    // AND THIS COMPONENT

    <span
      className={controlClassName || undefined}
      data-size={size}
      data-slot={unstyled ? undefined : "input-control"}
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

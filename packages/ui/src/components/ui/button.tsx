"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium text-xs outline-none transition-[background-color,border-color,color,box-shadow] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-55 data-loading:select-none data-loading:text-transparent [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-8 px-3 text-xs font-medium",
        cta: "h-8 px-3.5 text-xs font-semibold",
        icon: "size-8 rounded-md p-0",
        "icon-lg": "size-9 rounded-md p-0",
        "icon-sm": "size-7 rounded-md p-0",
        "icon-xl": "size-9 rounded-md p-0 [&_svg:not([class*='size-'])]:size-5",
        "icon-xs":
          "size-7 rounded-md p-0 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 px-3.5 text-xs font-semibold",
        sm: "h-7 gap-1.5 rounded-md px-2.5 text-xs",
        xl: "h-9 px-4 text-sm font-semibold [&_svg:not([class*='size-'])]:size-5",
        xs: "h-7 gap-1 rounded-md px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        selector: "px-2 py-0.5 rounded-lg",
      },
      variant: {
        default:
          "bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-hover hover:shadow-(--p-shadow-button-hover) data-pressed:bg-surface-selected data-pressed:shadow-(--p-shadow-button-inset) *:data-[slot=button-loading-indicator]:text-foreground",
        primary:
          "rounded-md bg-primary text-primary-foreground shadow-(--p-shadow-button-primary) hover:bg-primary-hover hover:shadow-(--p-shadow-button-primary-hover) data-pressed:shadow-(--p-shadow-button-primary-inset) *:data-[slot=button-loading-indicator]:text-primary-foreground",
        "ai-solid":
          "rounded-md bg-ai text-ai-surface shadow-(--p-shadow-button-primary) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-ai-foreground",
        solid:
          "rounded-md bg-primary text-primary-foreground shadow-(--p-shadow-button-primary) hover:bg-primary-hover hover:shadow-(--p-shadow-button-primary-hover) data-pressed:shadow-(--p-shadow-button-primary-inset) *:data-[slot=button-loading-indicator]:text-primary-foreground",
        chunky:
          "bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-hover hover:shadow-(--p-shadow-button-hover) data-pressed:bg-surface-selected data-pressed:shadow-(--p-shadow-button-inset) *:data-[slot=button-loading-indicator]:text-foreground",
        secondary:
          "bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-hover hover:shadow-(--p-shadow-button-hover) data-pressed:bg-surface-selected data-pressed:shadow-(--p-shadow-button-inset) *:data-[slot=button-loading-indicator]:text-foreground",
        pill: "rounded-md bg-card text-foreground shadow-2xs hover:bg-surface-hover aria-pressed:bg-surface-selected aria-pressed:text-foreground data-pressed:bg-surface-selected *:data-[slot=button-loading-indicator]:text-foreground",
        destructive:
          "bg-destructive text-destructive-foreground shadow-(--p-shadow-button-primary-critical) hover:shadow-(--p-shadow-button-primary-critical-hover) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-destructive-foreground",
        "destructive-outline":
          "bg-card text-destructive shadow-(--p-shadow-button) hover:bg-destructive/8 data-pressed:bg-destructive/12 *:data-[slot=button-loading-indicator]:text-destructive",
        ghost:
          "border-transparent bg-transparent text-foreground shadow-none hover:bg-surface-selected/70 data-pressed:bg-surface-selected *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-2":
          "border-transparent bg-transparent text-foreground hover:bg-muted *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-destructive":
          "border-transparent bg-transparent text-foreground hover:text-destructive shadow-none hover:bg-destructive/10 data-pressed:bg-surface-selected *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-outline":
          "border-dashed border-2 border-paper-border bg-transparent text-foreground hover:bg-muted *:data-[slot=button-loading-indicator]:text-foreground data-pressed:border-none",
        link: "border-transparent bg-transparent text-interactive shadow-none underline-offset-4 hover:underline *:data-[slot=button-loading-indicator]:text-interactive",
        outline:
          "bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-hover hover:shadow-(--p-shadow-button-hover) data-pressed:bg-surface-selected data-pressed:border-none data-pressed:shadow-(--p-shadow-button-inset) *:data-[slot=button-loading-indicator]:text-foreground",
      },
    },
  },
);

export interface ButtonProps extends useRender.ComponentProps<"button"> {
  variant?: VariantProps<typeof buttonVariants>["variant"];
  size?: VariantProps<typeof buttonVariants>["size"];
  loading?: boolean;
  /** Marks this button as the single primary CTA in the view (`data-primary-cta`). */
  primaryCta?: boolean;
  /** Tooltip / title explanation shown when the button is disabled (`U5`). */
  disabledReason?: string;
}

export function Button({
  className,
  variant,
  size,
  render,
  children,
  loading = false,
  primaryCta = false,
  disabledReason,
  disabled: disabledProp,
  ...props
}: ButtonProps): React.ReactElement {
  const isDisabled: boolean = Boolean(loading || disabledProp);
  const typeValue: React.ButtonHTMLAttributes<HTMLButtonElement>["type"] =
    render ? undefined : props.type || "button";
  const hasDataPrimary =
    "data-primary-cta" in props &&
    props["data-primary-cta" as keyof typeof props] !== undefined &&
    props["data-primary-cta" as keyof typeof props] !== false;
  const isPrimaryCta = Boolean(primaryCta || hasDataPrimary);
  const effectiveVariant = isPrimaryCta ? "primary" : variant;
  const effectiveSize = isPrimaryCta ? "cta" : size;

  const defaultProps = {
    children: (
      <>
        {children}
        {loading && (
          <Spinner
            className="pointer-events-none absolute"
            data-slot="button-loading-indicator"
          />
        )}
      </>
    ),
    className: cn(
      buttonVariants({ size: effectiveSize, variant: effectiveVariant }),
      className,
      isPrimaryCta &&
        "h-8! min-h-8! max-h-9! rounded-md! px-3.5 font-semibold text-xs bg-primary! text-primary-foreground! shadow-(--p-shadow-button-primary)!",
    ),
    "aria-disabled": loading || undefined,
    "data-loading": loading ? "" : undefined,
    "data-primary-cta": isPrimaryCta ? "" : undefined,
    "data-slot": "button",
    disabled: isDisabled,
    title: isDisabled && disabledReason ? disabledReason : props.title,
    type: typeValue,
  };

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

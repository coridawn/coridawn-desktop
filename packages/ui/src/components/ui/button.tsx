"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border font-medium text-sm outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-10 pointer-coarse:after:min-w-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-loading:select-none data-loading:text-transparent [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-10 px-[calc(--spacing(3)-1px)] sm:h-8",
        icon: "size-10 sm:size-8",
        "icon-lg": "size-10 sm:size-9",
        "icon-sm": "size-8 sm:size-7 rounded-md",
        "icon-xl":
          "size-11 sm:size-10 [&_svg:not([class*='size-'])]:size-5 sm:[&_svg:not([class*='size-'])]:size-4.5",
        "icon-xs":
          "size-7 rounded-md before:rounded-[calc(var(--radius-md)-1px)] sm:size-6 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-4 sm:not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 px-[calc(--spacing(3.5)-1px)] sm:h-9",
        sm: "h-8 gap-1.5 px-[calc(--spacing(2.5)-1px)] sm:h-7",
        xl: "h-11 px-[calc(--spacing(4)-1px)] text-base sm:h-10 [&_svg:not([class*='size-'])]:size-5 sm:[&_svg:not([class*='size-'])]:size-4.5",
        xs: "h-7 gap-1 rounded-md px-[calc(--spacing(2)-1px)] text-xs before:rounded-[calc(var(--radius-md)-1px)] sm:h-6 [&_svg:not([class*='size-'])]:size-3.5",
      },
      variant: {
        default:
          "border-border bg-card text-foreground shadow-xs hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        primary:
          "rounded-full border-transparent bg-primary text-primary-foreground shadow-xs hover:bg-neutral-800 data-pressed:bg-black *:data-[slot=button-loading-indicator]:text-primary-foreground",
        solid:
          "rounded-full border-transparent bg-primary text-primary-foreground shadow-xs hover:bg-neutral-800 data-pressed:bg-black *:data-[slot=button-loading-indicator]:text-primary-foreground",
        chunky:
          "border-border bg-card text-foreground hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        secondary:
          "border-border bg-card text-foreground hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        pill: "rounded-full border-border bg-card text-foreground before:rounded-full hover:bg-surface-secondary aria-pressed:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        destructive:
          "border-transparent bg-destructive text-white shadow-xs hover:bg-destructive/90 data-pressed:bg-destructive/90 *:data-[slot=button-loading-indicator]:text-white",
        "destructive-outline":
          "border-border bg-card text-destructive hover:border-destructive/32 hover:bg-destructive/4 data-pressed:border-destructive/32 data-pressed:bg-destructive/4 *:data-[slot=button-loading-indicator]:text-foreground",
        ghost:
          "border-transparent text-foreground hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        link: "border-transparent text-foreground underline-offset-4 hover:underline data-pressed:underline *:data-[slot=button-loading-indicator]:text-foreground",
        outline:
          "border-border bg-card text-foreground shadow-xs hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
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
  const effectiveVariant =
    primaryCta && (!variant || variant === "default") ? "primary" : variant;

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
      buttonVariants({ className, size, variant: effectiveVariant }),
    ),
    "aria-disabled": loading || undefined,
    "data-loading": loading ? "" : undefined,
    "data-primary-cta": primaryCta ? "" : undefined,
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

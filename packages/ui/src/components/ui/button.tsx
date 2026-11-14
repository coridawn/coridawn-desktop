"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border font-medium text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-55 data-loading:select-none data-loading:text-transparent [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-9 px-4 text-sm",
        cta: "h-11 px-5 text-sm font-semibold",
        icon: "size-9 rounded-full",
        "icon-lg": "size-11 rounded-full",
        "icon-sm": "size-7 rounded-full",
        "icon-xl": "size-11 rounded-full [&_svg:not([class*='size-'])]:size-5",
        "icon-xs":
          "size-7 rounded-full not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 px-5 text-sm font-semibold",
        sm: "h-7 gap-1.5 px-3 text-xs",
        xl: "h-11 px-6 text-sm font-semibold [&_svg:not([class*='size-'])]:size-5",
        xs: "h-7 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        selector: "px-2 py-0.5 rounded-lg",
      },
      variant: {
        default:
          "border-border bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        primary:
          "rounded-full border-transparent bg-primary text-primary-foreground shadow-(--p-shadow-button-primary) hover:shadow-(--p-shadow-button-primary-hover) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-primary-foreground",
        "ai-solid":
          "rounded-full border-transparent bg-ai text-ai-surface shadow-(--p-shadow-button-primary) hover:shadow-(--p-shadow-button-primary-hover) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-ai-foreground",
        solid:
          "rounded-full border-transparent bg-primary text-primary-foreground shadow-(--p-shadow-button-primary) hover:shadow-(--p-shadow-button-primary-hover) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-primary-foreground",
        chunky:
          "border-border bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        secondary:
          "border-border bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        pill: "rounded-full border-border bg-card text-foreground hover:bg-surface-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground shadow-(--p-shadow-button-primary-critical) hover:shadow-(--p-shadow-button-primary-critical-hover) hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-destructive-foreground",
        "destructive-outline":
          "border-destructive/40 bg-card text-destructive hover:bg-destructive/8 data-pressed:bg-destructive/12 *:data-[slot=button-loading-indicator]:text-destructive",
        ghost:
          "border-transparent bg-transparent text-foreground hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-2":
          "border-transparent bg-transparent text-foreground hover:bg-muted *:data-[slot=button-loading-indicator]:text-foreground",
        link: "border-transparent bg-transparent text-foreground underline underline-offset-4 hover:opacity-80 *:data-[slot=button-loading-indicator]:text-foreground",
        outline:
          "border-border bg-card text-foreground shadow-(--p-shadow-button) hover:bg-surface-secondary data-pressed:bg-surface-secondary *:data-[slot=button-loading-indicator]:text-foreground",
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
        "h-11! min-h-11! max-h-11! rounded-full! px-5 font-semibold text-sm bg-primary! text-primary-foreground! border-transparent!",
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

"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-0 font-medium text-label outline-none transition-[background-color,box-shadow,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)] select-none disabled:pointer-events-none disabled:bg-[var(--color-fill-disabled)] disabled:text-text-disabled disabled:shadow-none disabled:opacity-100 data-loading:select-none data-loading:text-transparent [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        micro:
          "h-[var(--control-h-micro)] gap-1 rounded-full px-2.5 text-caption has-[>svg:first-child]:ps-2 has-[>svg:last-child]:pe-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-[var(--control-h-micro)] gap-1 rounded-full px-2.5 text-caption has-[>svg:first-child]:ps-2 has-[>svg:last-child]:pe-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-[var(--control-h-compact)] gap-1.5 rounded-full px-3.5 text-label has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        default:
          "h-[var(--control-h-compact)] gap-1.5 rounded-full px-3.5 text-label font-medium has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        cta: "h-[var(--control-h-compact)] gap-1.5 rounded-full px-3.5 text-label font-semibold has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        selector:
          "h-[var(--control-h-compact)] gap-1.5 rounded-full px-3 text-label has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        lg: "h-[var(--control-h-default)] gap-1.5 rounded-full px-4 text-body font-medium has-[>svg:first-child]:ps-3 has-[>svg:last-child]:pe-2.5",
        xl: "h-[var(--control-h-default)] gap-1.5 rounded-full px-4 text-body font-semibold has-[>svg:first-child]:ps-3 has-[>svg:last-child]:pe-2.5 [&_svg:not([class*='size-'])]:size-5",
        "icon-xs":
          "size-[var(--control-h-micro)] rounded-full p-0 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-[var(--control-h-compact)] rounded-full p-0",
        icon: "size-[var(--control-h-compact)] rounded-full p-0",
        "icon-lg": "size-[var(--control-h-default)] rounded-full p-0",
        "icon-xl":
          "size-[var(--control-h-default)] rounded-full p-0 [&_svg:not([class*='size-'])]:size-5",
      },
      variant: {
        default:
          "rounded-full bg-[var(--fill-secondary)] text-[var(--fill-secondary-fg)] font-medium shadow-none hover:bg-[var(--fill-secondary-hover)] active:bg-[var(--fill-secondary-active)] data-[popup-open]:bg-[var(--fill-secondary-active)] data-pressed:bg-[var(--fill-secondary-active)] *:data-[slot=button-loading-indicator]:text-[var(--fill-secondary-fg)]",
        primary:
          "rounded-full bg-primary text-primary-foreground font-semibold shadow-button-primary hover:bg-[var(--primary-hover)] hover:shadow-button-primary-hover active:bg-[var(--primary-active)] active:shadow-button-primary-inset data-pressed:bg-[var(--primary-active)] data-pressed:shadow-button-primary-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        "ai-solid":
          "rounded-full bg-ai text-primary-foreground font-semibold shadow-button-primary hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-primary-foreground",
        solid:
          "rounded-full bg-primary text-primary-foreground font-semibold shadow-button-primary hover:bg-[var(--primary-hover)] hover:shadow-button-primary-hover active:bg-[var(--primary-active)] active:shadow-button-primary-inset data-pressed:bg-[var(--primary-active)] data-pressed:shadow-button-primary-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        chunky:
          "rounded-full bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover active:bg-surface-selected active:shadow-button-inset data-[popup-open]:bg-surface-selected data-[popup-open]:shadow-button-inset data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
        secondary:
          "rounded-full bg-[var(--fill-secondary)] text-[var(--fill-secondary-fg)] font-medium shadow-none hover:bg-[var(--fill-secondary-hover)] active:bg-[var(--fill-secondary-active)] data-[popup-open]:bg-[var(--fill-secondary-active)] data-pressed:bg-[var(--fill-secondary-active)] *:data-[slot=button-loading-indicator]:text-[var(--fill-secondary-fg)]",
        pill: "rounded-full bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover aria-pressed:bg-surface-selected aria-pressed:text-foreground data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
        destructive:
          "rounded-full bg-[var(--fill-critical)] text-primary-foreground font-semibold shadow-button-primary-critical hover:bg-[var(--fill-critical-hover)] hover:shadow-button-primary-critical-hover active:bg-[var(--fill-critical-active)] active:shadow-button-primary-critical-inset data-pressed:bg-[var(--fill-critical-active)] data-pressed:shadow-button-primary-critical-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        "destructive-outline":
          "rounded-full bg-[var(--fill-critical-soft)] text-[var(--fill-critical-soft-fg)] font-medium shadow-none hover:bg-[var(--fill-critical-soft-hover)] active:bg-[var(--fill-critical-soft-active)] data-pressed:bg-[var(--fill-critical-soft-active)] *:data-[slot=button-loading-indicator]:text-[var(--fill-critical-soft-fg)]",
        success:
          "rounded-full bg-[var(--fill-success)] text-primary-foreground font-semibold shadow-button-success hover:bg-[var(--fill-success-hover)] hover:shadow-button-success-hover active:shadow-button-success-inset data-pressed:shadow-button-success-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        ghost:
          "rounded-full bg-transparent text-foreground font-medium shadow-none hover:bg-[var(--color-fill-tertiary)] active:bg-[var(--color-fill-tertiary-hover)] data-pressed:bg-[var(--color-fill-tertiary-hover)] *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-2":
          "rounded-full bg-transparent text-foreground font-medium shadow-none hover:bg-[var(--color-fill-tertiary)] active:bg-[var(--color-fill-tertiary-hover)] *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-destructive":
          "rounded-full bg-transparent text-destructive font-medium shadow-none hover:bg-destructive/10 active:bg-destructive/15 data-pressed:bg-destructive/15 *:data-[slot=button-loading-indicator]:text-destructive",
        "ghost-outline":
          "rounded-full border border-solid border-border bg-transparent text-foreground font-medium shadow-none hover:bg-surface-hover *:data-[slot=button-loading-indicator]:text-foreground",
        link: "inline-flex items-center h-[var(--control-h-compact)] px-1 rounded-none bg-transparent text-interactive font-medium shadow-none underline-offset-4 hover:underline disabled:bg-transparent *:data-[slot=button-loading-indicator]:text-interactive",
        outline:
          "rounded-full bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover active:bg-surface-selected active:shadow-button-inset data-[popup-open]:bg-surface-selected data-[popup-open]:shadow-button-inset data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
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

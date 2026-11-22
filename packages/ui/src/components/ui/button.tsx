"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-0 font-medium text-label outline-none transition-[background-color,border-color,box-shadow,color,opacity,scale,transform] duration-fast ease-standard select-none disabled:pointer-events-none disabled:bg-fill-disabled disabled:text-text-disabled disabled:shadow-none disabled:opacity-100 data-loading:select-none data-loading:text-transparent [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-fast [&_svg]:ease-standard",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        micro:
          "h-control-micro gap-0.5 px-2.5 text-caption has-[>svg:first-child]:ps-2 has-[>svg:last-child]:pe-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-control-xs gap-1 px-2.5 text-caption has-[>svg:first-child]:ps-2 has-[>svg:last-child]:pe-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-control-sm gap-1 px-3.5 text-label has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        md: "h-control-md gap-1.5 px-3.5 text-label font-medium has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        default:
          "h-control-default gap-1.5 px-3.5 text-label font-medium has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        cta: "h-control-primary gap-1.5 px-3.5 text-label font-semibold has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        selector:
          "h-control-compact gap-1.5 px-3 text-label has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2",
        lg: "h-control-lg gap-1.5 px-4 text-body font-medium has-[>svg:first-child]:ps-3 has-[>svg:last-child]:pe-2.5",
        xl: "h-control-xl gap-2 px-4.5 text-body font-semibold has-[>svg:first-child]:ps-3.5 has-[>svg:last-child]:pe-3 [&_svg:not([class*='size-'])]:size-5",
        "icon-xs":
          "size-control-xs p-0 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-control-sm p-0",
        "icon-md": "size-control-md p-0",
        icon: "size-control-default p-0",
        "icon-lg": "size-control-lg p-0",
        "icon-xl": "size-control-xl p-0 [&_svg:not([class*='size-'])]:size-5",
      },
      variant: {
        default:
          "bg-fill-secondary text-fill-secondary-foreground font-medium shadow-none hover:bg-fill-secondary-hover active:bg-fill-secondary-active data-[popup-open]:bg-fill-secondary-active data-pressed:bg-fill-secondary-active *:data-[slot=button-loading-indicator]:text-fill-secondary-foreground disabled:*:data-[slot=button-loading-indicator]:text-muted-foreground",
        primary:
          "bg-primary text-primary-foreground font-semibold shadow-button-primary hover:bg-primary-hover hover:shadow-button-primary-hover active:bg-primary-active active:shadow-button-primary-inset data-pressed:bg-primary-active data-pressed:shadow-button-primary-inset *:data-[slot=button-loading-indicator]:text-primary-foreground disabled:*:data-[slot=button-loading-indicator]:text-muted-foreground",
        "ai-solid":
          "bg-ai text-primary-foreground font-semibold shadow-button-primary hover:opacity-92 data-pressed:opacity-100 *:data-[slot=button-loading-indicator]:text-primary-foreground",
        solid:
          "bg-primary text-primary-foreground font-semibold shadow-button-primary hover:bg-primary-hover hover:shadow-button-primary-hover active:bg-primary-active active:shadow-button-primary-inset data-pressed:bg-primary-active data-pressed:shadow-button-primary-inset *:data-[slot=button-loading-indicator]:text-primary-foreground disabled:*:data-[slot=button-loading-indicator]:text-muted-foreground",
        chunky:
          "bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover active:bg-surface-selected active:shadow-button-inset data-[popup-open]:bg-surface-selected data-[popup-open]:shadow-button-inset data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
        secondary:
          "bg-fill-secondary text-fill-secondary-foreground font-medium shadow-none hover:bg-fill-secondary-hover active:bg-fill-secondary-active data-[popup-open]:bg-fill-secondary-active data-pressed:bg-fill-secondary-active *:data-[slot=button-loading-indicator]:text-fill-secondary-foreground",
        pill: "bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover aria-pressed:bg-surface-selected aria-pressed:text-foreground data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
        destructive:
          "bg-fill-critical text-primary-foreground font-semibold shadow-button-critical hover:bg-fill-critical-hover hover:shadow-button-critical-hover active:bg-fill-critical-active active:shadow-button-critical-inset data-pressed:bg-fill-critical-active data-pressed:shadow-button-critical-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        "destructive-outline":
          "bg-fill-critical-soft text-fill-critical-soft-foreground font-medium shadow-none hover:bg-fill-critical-soft-hover active:bg-fill-critical-soft-active data-pressed:bg-fill-critical-soft-active *:data-[slot=button-loading-indicator]:text-fill-critical-soft-foreground",
        success:
          "bg-fill-success text-primary-foreground font-semibold shadow-button-success hover:bg-fill-success-hover hover:shadow-button-success-hover active:bg-fill-success-active active:shadow-button-success-inset data-pressed:shadow-button-success-inset *:data-[slot=button-loading-indicator]:text-primary-foreground",
        ghost:
          "bg-transparent text-foreground font-medium shadow-none hover:bg-fill-tertiary active:bg-fill-tertiary-hover data-pressed:bg-fill-tertiary-hover *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-2":
          "bg-transparent text-foreground font-medium shadow-none hover:bg-fill-tertiary active:bg-fill-tertiary-hover *:data-[slot=button-loading-indicator]:text-foreground",
        "ghost-destructive":
          "bg-transparent text-destructive font-medium shadow-none hover:bg-destructive/10 active:bg-destructive/15 data-pressed:bg-destructive/15 *:data-[slot=button-loading-indicator]:text-destructive",
        "ghost-outline":
          "border border-solid border-border bg-transparent text-foreground font-medium shadow-none hover:bg-surface-hover *:data-[slot=button-loading-indicator]:text-foreground",
        link: "inline-flex items-center h-control-compact px-1 rounded-none bg-transparent text-interactive font-medium shadow-none underline-offset-4 hover:underline disabled:bg-transparent *:data-[slot=button-loading-indicator]:text-interactive",
        "link-2":
          "inline-flex items-center h-control-compact px-1 rounded-none bg-transparent text-interactive font-medium shadow-none disabled:bg-transparent hover:[&_svg]:translate-x-0.5 *:data-[slot=button-loading-indicator]:text-interactive",
        outline:
          "bg-surface text-foreground font-medium shadow-button hover:bg-surface-hover hover:shadow-button-hover active:bg-surface-selected active:shadow-button-inset data-[popup-open]:bg-surface-selected data-[popup-open]:shadow-button-inset data-pressed:bg-surface-selected data-pressed:shadow-button-inset *:data-[slot=button-loading-indicator]:text-foreground",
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
  const effectiveVariant = isPrimaryCta ? (variant ?? "primary") : variant;
  const effectiveSize = isPrimaryCta ? (size ?? "cta") : size;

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

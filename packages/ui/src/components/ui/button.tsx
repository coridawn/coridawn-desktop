"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Spinner } from "@coridawn/ui/components/ui/spinner";

export const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 min-w-0 max-w-full whitespace-nowrap overflow-hidden border-0 font-medium text-label outline-none transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] motion-reduce:active:scale-100 select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-100 disabled:not-data-loading:bg-fill-disabled disabled:not-data-loading:bg-none disabled:not-data-loading:text-text-disabled disabled:not-data-loading:shadow-none aria-disabled:pointer-events-none aria-disabled:opacity-100 aria-disabled:not-data-loading:bg-fill-disabled aria-disabled:not-data-loading:bg-none aria-disabled:not-data-loading:text-text-disabled aria-disabled:not-data-loading:shadow-none data-loading:select-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      inlineSize: "auto",
      shape: "control",
      size: "md",
      tone: "auto",
      variant: "auto",
    },
    variants: {
      shape: {
        pill: "rounded-full",
        control: "rounded-lg",
      },
      variant: {
        auto: "",
        primary: "",
        secondary: "",
        tertiary: "",
      },
      tone: {
        auto: "",
        neutral: "",
        critical: "",
        ai: "",
      },
      size: {
        sm: "h-control-sm gap-1.5 text-label font-medium px-3",
        md: "h-control-md gap-1.5 text-control-md font-medium px-3.5",
        lg: "h-control-lg gap-2 text-body font-medium px-5",
        icon: "size-control-default [&_svg:not([class*='size-'])]:size-4 p-0",
        "icon-sm": "size-control-sm [&_svg:not([class*='size-'])]:size-4 p-0",
      },
      inlineSize: {
        auto: "",
        fill: "w-full",
        "fit-content": "w-fit",
      },
    },
    compoundVariants: [
      // Primary + Neutral / Auto: Kumo-style Chalkhill Blue fill with crisp 1px ring + inner top bevel
      {
        tone: ["auto", "neutral"],
        variant: "primary",
        className:
          "group bg-btn-primary-emphasis-bg text-primary-foreground font-medium shadow-btn-primary-emphasis hover:bg-btn-primary-emphasis-hover-bg active:bg-btn-primary-emphasis-active-bg data-pressed:bg-btn-primary-emphasis-active-bg",
      },
      // Primary + Critical: saturated red Polaris gradient pill with soft red glow
      {
        tone: "critical",
        variant: "primary",
        className:
          "bg-fill-critical bg-btn-critical text-primary-foreground font-semibold shadow-button-critical hover:bg-fill-critical-hover hover:bg-btn-critical-hover hover:shadow-button-critical-hover active:bg-fill-critical-active active:shadow-button-critical-inset data-pressed:bg-fill-critical-active data-pressed:shadow-button-critical-inset",
      },
      // Primary + AI: electric iris gradient pill for Create with AI / Scout CTAs
      {
        tone: "ai",
        variant: "primary",
        className:
          "group bg-btn-ai-bg text-primary-foreground font-semibold shadow-xs",
      },
      // Secondary (and Auto default) + Neutral / Auto: crisp hairline-rimmed white pill
      {
        tone: ["auto", "neutral"],
        variant: ["auto", "secondary"],
        className:
          "bg-card text-foreground font-medium shadow-button hover:bg-surface-secondary hover:shadow-button-hover active:bg-fill-secondary-active active:shadow-button-inset data-[popup-open]:bg-fill-secondary-active data-pressed:bg-fill-secondary-active",
      },
      // Secondary + AI: soft iris tint pill
      {
        tone: "ai",
        variant: ["auto", "secondary"],
        className:
          "bg-ai-surface text-ai font-medium shadow-none hover:bg-badge-ai/60 active:bg-badge-ai/80",
      },
      // Secondary + Critical: soft red-tinted pill, crimson text
      {
        tone: "critical",
        variant: ["auto", "secondary"],
        className:
          "bg-fill-critical-soft text-fill-critical-soft-foreground font-medium shadow-none hover:bg-fill-critical-soft-hover active:bg-fill-critical-soft-active data-pressed:bg-fill-critical-soft-active",
      },
      // Tertiary + Neutral / Auto: transparent text-only, hover soft surface fill
      {
        tone: ["auto", "neutral"],
        variant: "tertiary",
        className:
          "bg-transparent text-foreground font-medium hover:bg-fill-tertiary active:bg-fill-tertiary-active data-pressed:bg-fill-tertiary-active",
      },
      // Tertiary + Critical: transparent crimson text, hover soft critical fill
      {
        tone: "critical",
        variant: "tertiary",
        className:
          "bg-transparent text-destructive font-medium shadow-none hover:bg-fill-critical-soft active:bg-fill-critical-soft-active data-pressed:bg-fill-critical-soft-active",
      },
      // Tertiary + AI: transparent iris text, hover soft iris wash
      {
        tone: "ai",
        variant: "tertiary",
        className:
          "bg-transparent text-ai font-medium shadow-none hover:bg-ai-surface active:bg-badge-ai/60",
      },
    ],
  },
);

export interface ButtonProps extends useRender.ComponentProps<"button"> {
  variant?: VariantProps<typeof buttonVariants>["variant"];
  tone?: VariantProps<typeof buttonVariants>["tone"];
  size?: VariantProps<typeof buttonVariants>["size"];
  shape?: VariantProps<typeof buttonVariants>["shape"];
  inlineSize?: VariantProps<typeof buttonVariants>["inlineSize"];
  loading?: boolean;
  /** Marks this button as the single primary CTA in the view (`data-primary-cta`). */
  primaryCta?: boolean;
  /** Allows multi-line content inside option rows (disables fixed height & truncate wrapper). */
  multiline?: boolean;
  /** Tooltip / title explanation shown when the button is disabled (`U5`). */
  disabledReason?: string;
}

export function Button({
  className,
  variant = "auto",
  tone = "auto",
  size = "md",
  shape = "pill",
  inlineSize = "auto",
  render,
  children,
  loading = false,
  primaryCta = false,
  multiline = false,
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
  const effectiveVariant =
    variant === "auto" ? (isPrimaryCta ? "primary" : "secondary") : variant;
  const effectiveTone = tone === "auto" ? "neutral" : tone;
  const showPrimaryEmphasisOverlay =
    effectiveVariant === "primary" &&
    (effectiveTone === "neutral" || effectiveTone === "ai") &&
    !(isDisabled && !loading);

  const defaultProps = {
    children: (
      <>
        {showPrimaryEmphasisOverlay && (
          <span
            aria-hidden="true"
            data-slot="button-emphasis-overlay"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-[inherit] bg-linear-to-b duration-150 motion-reduce:transition-none",
              effectiveTone === "ai"
                ? "from-btn-ai-start to-btn-ai-end shadow-btn-ai-inset transition-[filter,opacity] group-hover:brightness-105"
                : "from-btn-primary-emphasis-sheen-start to-btn-primary-emphasis-sheen-end shadow-btn-primary-emphasis-inset transition-[box-shadow,opacity] group-hover:shadow-btn-primary-emphasis-inset-hover group-active:shadow-btn-primary-emphasis-inset-active group-data-pressed:shadow-btn-primary-emphasis-inset-active",
            )}
          />
        )}
        <span
          className={cn(
            multiline
              ? "inline-flex w-full min-w-0 items-center justify-between gap-2 whitespace-normal text-left"
              : "inline-flex min-w-0 items-center justify-center gap-1.5 truncate",
            showPrimaryEmphasisOverlay && "relative z-10",
            loading && "invisible",
          )}
        >
          {children}
        </span>
        {loading && (
          <Spinner
            className={cn(
              "pointer-events-none absolute text-current",
              showPrimaryEmphasisOverlay && "z-10",
            )}
            data-slot="button-loading-indicator"
          />
        )}
      </>
    ),
    className: cn(
      buttonVariants({
        inlineSize,
        shape,
        size,
        tone: effectiveTone,
        variant: effectiveVariant,
      }),
      multiline && "h-auto min-h-9 overflow-visible whitespace-normal py-2",
      className,
    ),
    "aria-busy": loading || undefined,
    "aria-disabled": isDisabled || undefined,
    "data-loading": loading ? "" : undefined,
    "data-primary-cta": isPrimaryCta ? "" : undefined,
    "data-slot": "button",
    "data-variant": effectiveVariant,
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

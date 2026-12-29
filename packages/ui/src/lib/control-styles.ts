import { cva } from "class-variance-authority";

/**
 * Canonical control sizes across all single-line inputs, selects, and triggers.
 * `"default"` is a deprecated alias for `"md"` and will be removed in Wave 4.
 */
export type CanonicalControlSize = "xs" | "sm" | "md" | "lg" | "xl";

/** @deprecated Use `"md"` instead of `"default"`. */
export type DeprecatedControlSize = "default";

export type ControlSize = CanonicalControlSize | DeprecatedControlSize;

/**
 * Canonical control surface variants across all inputs, selects, and triggers.
 * `"outline"` (`"default"`) and `"soft"` (`"pill"`) are deprecated aliases.
 */
export type CanonicalControlVariant = "default" | "inline" | "pill" | "ghost";

/** @deprecated Use `"default"` for `"outline"` and `"pill"` for `"soft"`. */
export type DeprecatedControlVariant = "outline" | "soft";

export type ControlVariant = CanonicalControlVariant | DeprecatedControlVariant;

export interface ControlCommonProps {
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  ai?: boolean;
  className?: string;
}

export function normalizeControlSize(
  size?: ControlSize | number,
): CanonicalControlSize {
  if (typeof size === "number" || size === undefined || size === "default") {
    return "md";
  }
  return size;
}

export function normalizeControlVariant(
  variant?: ControlVariant,
): CanonicalControlVariant {
  if (variant === undefined || variant === "outline") {
    return "default";
  }
  if (variant === "soft") {
    return "pill";
  }
  return variant;
}

/**
 * Maps boolean `invalid` and `ai` props to semantic DOM attributes (`aria-invalid`,
 * `data-ai`) so every Tier 1 control triggers the exact shadow tokens from globals.css.
 */
export function controlAriaDataProps(options: {
  invalid?: boolean;
  ai?: boolean;
  ariaInvalid?: boolean | "true" | "false" | "grammar" | "spelling";
  dataAi?: boolean | "true" | "false";
}): {
  "aria-invalid":
    boolean | "true" | "false" | "grammar" | "spelling" | undefined;
  "data-ai": "true" | "false" | undefined;
} {
  const ariaInvalid = options.invalid ? true : options.ariaInvalid;
  const dataAi = options.ai
    ? "true"
    : options.dataAi === true
      ? "true"
      : options.dataAi === false
        ? "false"
        : options.dataAi;
  return {
    "aria-invalid": ariaInvalid,
    "data-ai": dataAi,
  };
}

/**
 * Shared surface, border, radius, focus, error, disabled, and AI shadow styling
 * for ALL controls (including Textarea and InputGroup).
 */
export const controlSurfaceVariants = cva(
  [
    "relative inline-flex min-w-0 items-center border-0 rounded-control text-foreground outline-none transition-shadow duration-fast",
    "focus-visible:outline-none",
    // Disabled
    "has-disabled:bg-surface-subdued has-disabled:text-text-disabled has-disabled:shadow-input-disabled has-disabled:cursor-not-allowed",
    "data-disabled:pointer-events-none data-disabled:bg-surface-subdued data-disabled:text-text-disabled data-disabled:shadow-input-disabled",
    // Invalid
    "aria-invalid:shadow-input-critical aria-invalid:focus-visible:shadow-input-critical-focus",
    "has-aria-invalid:shadow-input-critical has-aria-invalid:has-focus:shadow-input-critical-focus has-aria-invalid:focus-within:shadow-input-critical-focus",
    // AI-assisted
    "data-[ai=true]:bg-ai-field-bg has-[[data-ai=true]]:bg-ai-field-bg",
    "data-[ai=true]:shadow-input-ai has-[[data-ai=true]]:shadow-input-ai",
    "data-[ai=true]:focus-visible:shadow-input-ai-focus data-[ai=true]:has-focus:shadow-input-ai-focus has-[[data-ai=true]]:focus-within:shadow-input-ai-focus",
    // Icons
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: [
          "w-full bg-surface shadow-input",
          "hover:shadow-input-strong",
          "focus-visible:shadow-input-focus has-focus:shadow-input-focus focus-within:shadow-input-focus data-popup-open:shadow-input-focus",
        ],
        inline: [
          "w-auto bg-transparent shadow-none border-b border-dashed border-transparent rounded-control",
          "hover:border-border-strong hover:bg-surface-hover/50",
          "focus-visible:border-transparent focus-visible:bg-surface focus-visible:shadow-input-focus",
          "has-focus:border-transparent has-focus:bg-surface has-focus:shadow-input-focus",
          "focus-within:border-transparent focus-within:bg-surface focus-within:shadow-input-focus",
          "data-popup-open:border-transparent data-popup-open:bg-surface data-popup-open:shadow-input-focus",
        ],
        pill: [
          "w-auto rounded-full bg-fill-secondary shadow-none",
          "hover:bg-fill-secondary-hover",
          "active:bg-fill-secondary-active",
          "focus-visible:bg-surface focus-visible:shadow-input-focus",
          "has-focus:bg-surface has-focus:shadow-input-focus",
          "focus-within:bg-surface focus-within:shadow-input-focus",
          "data-popup-open:bg-surface data-popup-open:shadow-input-focus",
        ],
        ghost: [
          "w-auto bg-transparent shadow-none",
          "hover:bg-fill-secondary-hover",
          "focus-visible:bg-surface focus-visible:shadow-input-focus",
          "has-focus:bg-surface has-focus:shadow-input-focus",
          "focus-within:bg-surface focus-within:shadow-input-focus",
          "data-popup-open:bg-surface data-popup-open:shadow-input-focus",
        ],
      },
    },
  },
);

/**
 * Single-line height, gap, padding, and typography scale.
 * NEVER apply this to multiline <Textarea>.
 */
export const controlSizeVariants = cva("", {
  defaultVariants: {
    size: "md",
  },
  variants: {
    size: {
      xs: "h-control-xs gap-1 px-2 text-label [&_svg:not([class*='size-'])]:size-3.5",
      sm: "h-control-sm gap-1.5 px-3 text-label [&_svg:not([class*='size-'])]:size-3.5",
      md: "h-control-md gap-2 px-3.5 text-control-md [&_svg:not([class*='size-'])]:size-4",
      lg: "h-control-lg gap-2 px-4 text-body [&_svg:not([class*='size-'])]:size-4",
      xl: "h-control-xl gap-2 px-4 text-body [&_svg:not([class*='size-'])]:size-4.5",
    },
  },
});

/**
 * Height-only + type-size variant for Input wrappers where horizontal padding
 * lives on the inner <input> element.
 */
export const controlInputWrapperSizeVariants = cva("", {
  defaultVariants: {
    size: "md",
  },
  variants: {
    size: {
      xs: "h-control-xs text-label",
      sm: "h-control-sm text-label",
      md: "h-control-md text-control-md",
      lg: "h-control-lg text-body",
      xl: "h-control-xl text-body",
    },
  },
});

export const controlTextSize: Record<CanonicalControlSize, string> = {
  xs: "px-2 text-label",
  sm: "px-3 text-label",
  md: "px-3.5 text-control-md",
  lg: "px-4 text-body",
  xl: "px-4 text-body",
};

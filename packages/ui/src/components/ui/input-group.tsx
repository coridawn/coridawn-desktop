"use client";

import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import {
  controlAriaDataProps,
  normalizeControlSize,
  normalizeControlVariant,
  type CanonicalControlSize,
} from "@coridawn/ui/lib/control-styles";
import { cn } from "@coridawn/ui/lib/utils";
import {
  Input,
  inputControlVariants,
  type InputProps,
  type InputSize,
  type InputVariant,
} from "@coridawn/ui/components/ui/input";
import {
  Textarea,
  type TextareaProps,
} from "@coridawn/ui/components/ui/textarea";

const InputGroupContext = React.createContext<{ size: CanonicalControlSize }>({
  size: "md",
});

/**
 * Composite field wrapper modeled directly on `inputControlVariants` so single-line
 * inputs, prefix/suffix controls, and multi-line composers share identical heights,
 * variants (`outline` · `soft` · `ghost`), focus rings, and state treatments as `<Input>`.
 */
export const inputGroupVariants = cva(
  [
    "min-w-0",
    // Switch to full-width vertical stacking when hosting a textarea or block addons
    "has-[textarea]:h-auto has-[textarea]:flex-col has-[textarea]:items-stretch",
    "has-data-[align=block-start]:h-auto has-data-[align=block-start]:flex-col has-data-[align=block-start]:items-stretch",
    "has-data-[align=block-end]:h-auto has-data-[align=block-end]:flex-col has-data-[align=block-end]:items-stretch",
    // Normalize inner unstyled <Input> / <Textarea> wrappers so fields stretch cleanly
    "*:has(>[data-slot=input]):flex *:has(>[data-slot=input]):h-full *:has(>[data-slot=input]):min-w-0 *:has(>[data-slot=input]):flex-1 *:has(>[data-slot=input]):items-center",
    "*:has(>[data-slot=textarea]):flex *:has(>[data-slot=textarea]):w-full *:has(>[data-slot=textarea]):min-w-0 *:has(>[data-slot=textarea]):flex-1 *:has(>[data-slot=textarea]):flex-col",
    // Coordinate inner input padding when adjacent inline or block addons are present
    "has-data-[align=inline-start]:[&_[data-slot=input]]:ps-1.5",
    "has-data-[align=inline-end]:[&_[data-slot=input]]:pe-1.5",
    "has-data-[align=block-start]:[&_[data-slot=input]]:pt-1.5 has-data-[align=block-start]:[&_[data-slot=textarea]]:pt-1.5",
    "has-data-[align=block-end]:[&_[data-slot=input]]:pb-1.5 has-data-[align=block-end]:[&_[data-slot=textarea]]:pb-1.5",
    // Default textarea behavior inside composite groups
    "[&_[data-slot=textarea]]:min-h-20 [&_[data-slot=textarea]]:w-full [&_[data-slot=textarea]]:resize-none [&_[data-slot=textarea]]:bg-transparent [&_[data-slot=textarea]]:py-2 [&_[data-slot=textarea]]:outline-none",
  ],
  {
    defaultVariants: {
      size: "default",
      variant: "outline",
    },
    variants: {
      size: {
        xs: "",
        sm: "",
        default: "",
        lg: "",
        xl: "",
      },
      variant: {
        outline: "",
        soft: "",
        ghost: "",
      },
    },
  },
);

export const inputGroupAddonVariants = cva(
  [
    "flex shrink-0 cursor-text select-none items-center justify-center gap-1.5 text-muted-foreground",
    "[&>kbd]:rounded-option",
    "[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    "not-has-[button]:[&_svg:not([class*='opacity-'])]:opacity-80",
  ],
  {
    compoundVariants: [
      { align: "inline-start", size: ["xs", "sm"], className: "ps-2.5" },
      { align: "inline-start", size: "md", className: "ps-3" },
      { align: "inline-start", size: ["lg", "xl"], className: "ps-3.5" },
      { align: "inline-end", size: ["xs", "sm"], className: "pe-2.5" },
      { align: "inline-end", size: "md", className: "pe-3" },
      { align: "inline-end", size: ["lg", "xl"], className: "pe-3.5" },
      {
        align: ["block-start", "block-end"],
        size: ["xs", "sm"],
        className: "px-2.5",
      },
      {
        align: ["block-start", "block-end"],
        size: "md",
        className: "px-3",
      },
      {
        align: ["block-start", "block-end"],
        size: ["lg", "xl"],
        className: "px-3.5",
      },
    ],
    defaultVariants: {
      align: "inline-start",
      size: "md",
    },
    variants: {
      align: {
        "inline-start":
          "order-first has-[>:first-child[data-slot=badge]]:-ms-1 has-[>button:first-child]:-ms-1.5 has-[>kbd:first-child]:-ms-1",
        "inline-end":
          "order-last has-[>:last-child[data-slot=badge]]:-me-1 has-[>button:last-child]:-me-1.5 has-[>kbd:last-child]:-me-1",
        "block-start":
          "order-first w-full justify-start pt-2.5 [.border-b]:pb-2.5",
        "block-end":
          "order-last w-full justify-start pb-2.5 [.border-t]:pt-2.5",
      },
      size: {
        xs: "text-label",
        sm: "text-label",
        md: "text-label",
        lg: "text-body",
        xl: "text-body",
      },
    },
  },
);

export type InputGroupSize = InputSize;
export type InputGroupVariant = InputVariant;

export interface InputGroupProps extends React.ComponentProps<"div"> {
  size?: InputGroupSize;
  variant?: InputGroupVariant;
  invalid?: boolean;
  ai?: boolean;
}

export function InputGroup({
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  "aria-invalid": ariaInvalidProp,
  ...props
}: InputGroupProps): React.ReactElement {
  const dataSize = props["data-size" as keyof typeof props] as
    InputGroupSize | undefined;
  const resolvedSize = normalizeControlSize(size ?? dataSize);
  const resolvedVariant = normalizeControlVariant(variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: ariaInvalidProp,
    dataAi: (props as { "data-ai"?: boolean | "true" | "false" })["data-ai"],
  });

  return (
    <InputGroupContext.Provider value={{ size: resolvedSize }}>
      <div
        aria-invalid={ariaData["aria-invalid"]}
        className={cn(
          inputControlVariants({
            size: resolvedSize,
            variant: resolvedVariant,
          }),
          inputGroupVariants({ size: "default", variant: "outline" }),
          className,
        )}
        data-ai={ariaData["data-ai"]}
        data-size={resolvedSize}
        data-slot="input-group"
        data-variant={resolvedVariant}
        role="group"
        {...props}
      />
    </InputGroupContext.Provider>
  );
}

export interface InputGroupAddonProps
  extends
    React.ComponentProps<"div">,
    Omit<VariantProps<typeof inputGroupAddonVariants>, "size"> {}

export function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: InputGroupAddonProps): React.ReactElement {
  const { size } = React.useContext(InputGroupContext);

  return (
    <div
      className={cn(inputGroupAddonVariants({ align, size }), className)}
      data-align={align}
      data-slot="input-group-addon"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as Element;
        if (!e.currentTarget.contains(target)) return;

        const isInteractive = target.closest(
          "button, a, input, select, textarea, [role='button'], [role='combobox'], [role='listbox'], [data-slot='select-trigger']",
        );
        if (isInteractive) return;

        e.preventDefault();
        const parent = e.currentTarget.closest("[data-slot='input-group']");
        const field = parent?.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >("input, textarea");
        if (field && !parent?.querySelector("input:focus, textarea:focus")) {
          field.focus();
        }
      }}
      {...props}
    />
  );
}

export function InputGroupText({
  className,
  ...props
}: React.ComponentProps<"span">): React.ReactElement {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 truncate text-muted-foreground [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      data-slot="input-group-text"
      {...props}
    />
  );
}

export function InputGroupInput({
  className,
  size,
  ...props
}: InputProps): React.ReactElement {
  const { size: groupSize } = React.useContext(InputGroupContext);

  return (
    <Input className={className} size={size ?? groupSize} unstyled {...props} />
  );
}

export function InputGroupTextarea({
  className,
  ...props
}: TextareaProps): React.ReactElement {
  return (
    <Textarea
      className={cn(
        "[&_[data-slot=textarea]]:min-h-[inherit] [&_[data-slot=textarea]]:max-h-[inherit]",
        className,
      )}
      unstyled
      {...props}
    />
  );
}

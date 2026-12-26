"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { useRender } from "@base-ui/react/use-render";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  Loader2Icon,
} from "@coridawn/ui/components/ui/icons";
import * as React from "react";
import {
  controlAriaDataProps,
  controlSizeVariants,
  controlSurfaceVariants,
  normalizeControlSize,
  normalizeControlVariant,
  type ControlSize,
  type ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import { cn } from "@coridawn/ui/lib/utils";

function extractSelectNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    return node.map(extractSelectNodeText).filter(Boolean).join(" ").trim();
  }
  if (React.isValidElement(node)) {
    const props = node.props as {
      "aria-hidden"?: boolean | "true" | "false";
      children?: React.ReactNode;
    };
    if (props["aria-hidden"] === true || props["aria-hidden"] === "true") {
      return "";
    }
    return extractSelectNodeText(props.children);
  }
  return "";
}

function collectSelectItemsFromTree(
  children: React.ReactNode,
  out: Array<{ value: unknown; label: React.ReactNode }>,
): void {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as {
      value?: unknown;
      label?: React.ReactNode;
      children?: React.ReactNode;
    };
    if (
      (child.type === SelectItem || child.type === SelectPrimitive.Item) &&
      "value" in props
    ) {
      const text = extractSelectNodeText(props.children);
      out.push({
        value: props.value,
        label: props.label ?? (text || props.children),
      });
      return;
    }
    if (props.children !== undefined) {
      collectSelectItemsFromTree(props.children, out);
    }
  });
}

/**
 * Select root wrapper that automatically extracts `{ value, label }` pairs from nested
 * `<SelectItem>` descendants whenever `items` is omitted, ensuring `<SelectValue />`
 * renders the human-readable option label instead of raw option IDs / UUIDs.
 */
export function Select<Value, Multiple extends boolean | undefined = false>({
  items: itemsProp,
  children,
  ...props
}: SelectPrimitive.Root.Props<Value, Multiple>): React.ReactElement {
  const resolvedItems = React.useMemo(() => {
    if (itemsProp !== undefined) return itemsProp;
    const collected: Array<{ value: unknown; label: React.ReactNode }> = [];
    collectSelectItemsFromTree(children, collected);
    return collected.length > 0 ? collected : undefined;
  }, [itemsProp, children]);

  return (
    <SelectPrimitive.Root items={resolvedItems} {...props}>
      {children}
    </SelectPrimitive.Root>
  );
}

/* -------------------------------------------------------------------------- */
/*  Status dot                                                                 */
/* -------------------------------------------------------------------------- */

export type SelectDotTone =
  "neutral" | "success" | "warning" | "danger" | "info";

const dotToneClassName: Record<SelectDotTone, string> = {
  neutral: "bg-muted-foreground/50",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-info",
};

/**
 * Anything that can describe a dot:
 *  - a tone name        → `dot="success"`
 *  - any CSS colour     → `dot="var(--ai)"` / `dot="oklch(0.7 0.2 150)"`
 *  - a ready-made node  → `dot={<MyBadge />}`
 */
export type SelectDotProp = SelectDotTone | (string & {}) | React.ReactElement;

export function SelectDot({
  tone = "neutral",
  color,
  className,
  style,
  ...props
}: React.ComponentProps<"span"> & {
  tone?: SelectDotTone;
  /** Any CSS colour. Wins over `tone`. */
  color?: string;
}): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        !color && dotToneClassName[tone],
        className,
      )}
      data-slot="select-dot"
      style={color ? { backgroundColor: color, ...style } : style}
      {...props}
    />
  );
}

/** Turns a `dot` prop value into something renderable (or null). */
export function renderSelectDot(
  dot: SelectDotProp | null | undefined,
): React.ReactNode {
  if (dot == null) return null;
  if (typeof dot === "string") {
    return dot in dotToneClassName ? (
      <SelectDot tone={dot as SelectDotTone} />
    ) : (
      <SelectDot color={dot} />
    );
  }
  return dot;
}

/* -------------------------------------------------------------------------- */
/*  Trigger variants                                                           */
/* -------------------------------------------------------------------------- */

/**
 * size    → height, padding, radius, type size
 * variant → surface
 *   outline : bordered field (default, what the app has always used)
 *   soft    : filled pill, no border — e.g. the "Active" status pill
 *   ghost   : no surface until hover/open — e.g. inline "● Active"
 *
 * `outline` is full-width; `soft` and `ghost` hug their content.
 * Width/radius are only declared in one place each so nothing fights
 * for specificity — always pass the result through `cn()`.
 */
export function selectTriggerVariants(options?: {
  size?: ControlSize;
  variant?: ControlVariant;
  className?: string;
}): string {
  return cn(
    "group/select select-none justify-between text-left",
    controlSurfaceVariants({
      variant: normalizeControlVariant(options?.variant),
    }),
    controlSizeVariants({
      size: normalizeControlSize(options?.size),
    }),
    options?.className,
  );
}

export const selectTriggerIconClassName = "-me-1 size-4 opacity-70";

/** always: chevrons always visible · hover: appear on hover/open · never: hidden */
export type SelectIconMode = "always" | "hover" | "never";

export function selectIconVisibilityClassName(mode: SelectIconMode): string {
  if (mode === "hover") {
    return "opacity-0 transition-opacity group-hover/select:opacity-70 group-data-popup-open/select:opacity-70 group-focus-visible/select:opacity-70";
  }
  return "";
}

type SelectTriggerStyleProps = {
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
  loading?: boolean;
  /** Dot shown before the value. Tone name, CSS colour, or a node. */
  dot?: SelectDotProp;
  /** Chevron visibility. Defaults to "hover" for the ghost/inline variant, else "always". */
  icon?: SelectIconMode;
};

function resolveIconMode(
  icon: SelectIconMode | undefined,
  variant: SelectTriggerStyleProps["variant"],
): SelectIconMode {
  const normalized = normalizeControlVariant(variant);
  return (
    icon ??
    (normalized === "ghost" || normalized === "inline" ? "hover" : "always")
  );
}

export interface SelectButtonProps
  extends useRender.ComponentProps<"button">, SelectTriggerStyleProps {}

export function SelectButton({
  className,
  size,
  variant,
  invalid,
  ai,
  loading = false,
  dot,
  icon,
  render,
  children,
  ...props
}: SelectButtonProps): React.ReactElement {
  const typeValue: React.ButtonHTMLAttributes<HTMLButtonElement>["type"] =
    render ? undefined : "button";
  const iconMode = resolveIconMode(icon, variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: (props as { "aria-invalid"?: boolean | "true" | "false" })[
      "aria-invalid"
    ],
    dataAi: (props as { "data-ai"?: boolean | "true" | "false" })["data-ai"],
  });

  const defaultProps = {
    children: (
      <>
        {renderSelectDot(dot)}
        <span className="flex-1 truncate in-data-placeholder:text-muted-foreground">
          {children}
        </span>
        {loading ? (
          <Loader2Icon
            aria-hidden="true"
            className={cn(selectTriggerIconClassName, "animate-spin")}
          />
        ) : (
          iconMode !== "never" && (
            <ChevronsUpDownIcon
              aria-hidden="true"
              className={cn(
                selectTriggerIconClassName,
                selectIconVisibilityClassName(iconMode),
              )}
            />
          )
        )}
      </>
    ),
    className: cn(
      selectTriggerVariants({ size, variant }),
      "min-w-0",
      className,
    ),
    "aria-invalid": ariaData["aria-invalid"],
    "data-ai": ariaData["data-ai"],
    "data-slot": "select-button",
    type: typeValue,
  };

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

export function SelectTrigger({
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  loading = false,
  dot,
  icon,
  children,
  ...props
}: SelectPrimitive.Trigger.Props &
  SelectTriggerStyleProps): React.ReactElement {
  const iconMode = resolveIconMode(icon, variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: (props as { "aria-invalid"?: boolean | "true" | "false" })[
      "aria-invalid"
    ],
    dataAi: (props as { "data-ai"?: boolean | "true" | "false" })["data-ai"],
  });

  return (
    <SelectPrimitive.Trigger
      aria-invalid={ariaData["aria-invalid"]}
      className={cn(selectTriggerVariants({ size, variant }), className)}
      data-ai={ariaData["data-ai"]}
      data-slot="select-trigger"
      {...props}
    >
      {renderSelectDot(dot)}
      {children}
      {loading ? (
        <Loader2Icon
          aria-hidden="true"
          className={cn(selectTriggerIconClassName, "animate-spin")}
        />
      ) : (
        iconMode !== "never" && (
          <SelectPrimitive.Icon
            data-slot="select-icon"
            className="print:hidden"
          >
            <ChevronsUpDownIcon
              aria-hidden="true"
              className={cn(
                selectTriggerIconClassName,
                selectIconVisibilityClassName(iconMode),
              )}
            />
          </SelectPrimitive.Icon>
        )
      )}
    </SelectPrimitive.Trigger>
  );
}

export function SelectValue({
  className,
  ...props
}: SelectPrimitive.Value.Props): React.ReactElement {
  return (
    <SelectPrimitive.Value
      className={cn(
        "flex-1 truncate data-placeholder:text-muted-foreground",
        className,
      )}
      data-slot="select-value"
      {...props}
    />
  );
}

export function SelectPopup({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  alignItemWithTrigger = false,
  anchor,
  portalProps,
  ...props
}: SelectPrimitive.Popup.Props & {
  portalProps?: SelectPrimitive.Portal.Props;
  side?: SelectPrimitive.Positioner.Props["side"];
  sideOffset?: SelectPrimitive.Positioner.Props["sideOffset"];
  align?: SelectPrimitive.Positioner.Props["align"];
  alignOffset?: SelectPrimitive.Positioner.Props["alignOffset"];
  alignItemWithTrigger?: SelectPrimitive.Positioner.Props["alignItemWithTrigger"];
  anchor?: SelectPrimitive.Positioner.Props["anchor"];
}): React.ReactElement {
  return (
    <SelectPrimitive.Portal {...portalProps}>
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50 select-none"
        data-slot="select-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <SelectPrimitive.Popup
          className={cn(
            "relative z-50 min-w-[max(var(--anchor-width,220px),220px)] max-h-[320px] origin-(--transform-origin) overflow-hidden rounded-popover border-0 bg-popover p-1 text-popover-foreground shadow-popover outline-none duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
          data-slot="select-popup"
          {...props}
        >
          <SelectPrimitive.ScrollUpArrow
            className="flex h-6 w-full cursor-default items-center justify-center bg-popover text-muted-foreground"
            data-slot="select-scroll-up-arrow"
          >
            <ChevronUpIcon aria-hidden="true" />
          </SelectPrimitive.ScrollUpArrow>
          <SelectPrimitive.List
            className="max-h-[300px] overflow-y-auto space-y-0.5"
            data-slot="select-list"
          >
            {children}
          </SelectPrimitive.List>
          <SelectPrimitive.ScrollDownArrow
            className="flex h-6 w-full cursor-default items-center justify-center bg-popover text-muted-foreground"
            data-slot="select-scroll-down-arrow"
          >
            <ChevronDownIcon aria-hidden="true" />
          </SelectPrimitive.ScrollDownArrow>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  description,
  dot,
  indicatorPosition = "end",
  ...props
}: SelectPrimitive.Item.Props & {
  /** Secondary line under the label. Never shown inside the trigger. */
  description?: React.ReactNode;
  /** Dot shown before the label inside the popup. */
  dot?: SelectDotProp;
  /** Where the selected check sits. "start" reserves a slot so labels align. */
  indicatorPosition?: "start" | "end";
}): React.ReactElement {
  const indicator = (
    <SelectPrimitive.ItemIndicator className="inline-flex shrink-0 items-center justify-center">
      <CheckIcon className="size-4 text-foreground" aria-hidden="true" />
    </SelectPrimitive.ItemIndicator>
  );

  return (
    <SelectPrimitive.Item
      className={cn(
        "relative flex min-h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground outline-none transition-colors",
        "hover:bg-surface-hover focus:bg-surface-hover data-highlighted:bg-surface-hover data-highlighted:text-foreground data-[selected]:bg-surface-selected",
        "data-disabled:pointer-events-none data-disabled:opacity-40",
        description && "h-auto items-start py-2",
        className,
      )}
      data-slot="select-item"
      {...props}
    >
      {indicatorPosition === "start" && (
        <span
          className={cn(
            "inline-flex size-4 shrink-0 items-center justify-center",
            description && "mt-0.5",
          )}
        >
          {indicator}
        </span>
      )}
      {dot != null && (
        <span className={cn("inline-flex shrink-0", description && "mt-1.5")}>
          {renderSelectDot(dot)}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col text-left">
        {/* ItemText is what the trigger displays, so keep description outside it */}
        <SelectPrimitive.ItemText className="truncate font-normal">
          {children}
        </SelectPrimitive.ItemText>
        {description && (
          <span className="whitespace-normal text-xs font-normal text-muted-foreground">
            {description}
          </span>
        )}
      </span>
      {indicatorPosition === "end" && (
        <span className="ml-auto inline-flex shrink-0">{indicator}</span>
      )}
    </SelectPrimitive.Item>
  );
}

export function SelectSeparator({
  className,
  ...props
}: SelectPrimitive.Separator.Props): React.ReactElement {
  return (
    <SelectPrimitive.Separator
      className={cn("mx-2 my-1 h-px bg-border", className)}
      data-slot="select-separator"
      {...props}
    />
  );
}

export function SelectGroup(
  props: SelectPrimitive.Group.Props,
): React.ReactElement {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

export function SelectLabel({
  className,
  ...props
}: SelectPrimitive.Label.Props): React.ReactElement {
  return (
    <SelectPrimitive.Label
      className={cn(
        "not-in-data-[slot=field]:mb-1.5 inline-flex cursor-default items-center gap-2 font-medium text-sm text-foreground",
        className,
      )}
      data-slot="select-label"
      {...props}
    />
  );
}

export function SelectGroupLabel(
  props: SelectPrimitive.GroupLabel.Props,
): React.ReactElement {
  return (
    <SelectPrimitive.GroupLabel
      className="px-3 py-1.5 font-medium text-muted-foreground text-xs"
      data-slot="select-group-label"
      {...props}
    />
  );
}

export { SelectPrimitive, SelectPopup as SelectContent };

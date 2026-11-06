"use client";

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Input,
  type InputSize,
  type InputVariant,
} from "@indisoftpro/ui/components/ui/input";
import { ScrollArea } from "@indisoftpro/ui/components/ui/scroll-area";
import {
  XIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@indisoftpro/ui/components/ui/select";
import type { VariantProps } from "class-variance-authority";

export const ComboboxContext: React.Context<{
  chipsRef: React.RefObject<Element | null> | null;
  multiple: boolean;
}> = React.createContext<{
  chipsRef: React.RefObject<Element | null> | null;
  multiple: boolean;
}>({
  chipsRef: null,
  multiple: false,
});

export function Combobox<
  Value,
  Multiple extends boolean | undefined = false,
  Item = Value,
>(
  props: ComboboxPrimitive.Root.Props<Value, Multiple, Item>,
): React.ReactElement {
  const chipsRef = React.useRef<Element | null>(null);
  return (
    <ComboboxContext.Provider value={{ chipsRef, multiple: !!props.multiple }}>
      <ComboboxPrimitive.Root {...props} />
    </ComboboxContext.Provider>
  );
}

export function ComboboxChipsInput({
  className,
  size,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  size?: "sm" | "default" | "lg" | number;
  ref?: React.Ref<HTMLInputElement>;
}): React.ReactElement {
  const sizeValue = (size ?? "default") as "sm" | "default" | "lg" | number;

  return (
    <ComboboxPrimitive.Input
      className={cn(
        "min-w-12 flex-1 text-base text-foreground outline-none sm:text-sm [[data-slot=combobox-chip]+&]:ps-0.5",
        sizeValue === "sm" ? "ps-1.5" : "ps-2",
        className,
      )}
      data-size={typeof sizeValue === "string" ? sizeValue : undefined}
      data-slot="combobox-chips-input"
      size={typeof sizeValue === "number" ? sizeValue : undefined}
      {...props}
    />
  );
}

export function ComboboxInput({
  className,
  showTrigger = true,
  showClear = false,
  startAddon,
  dot,
  variant,
  size,
  triggerProps,
  clearProps,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  showTrigger?: boolean;
  showClear?: boolean;
  startAddon?: React.ReactNode;
  /** Convenience for a leading status dot (tone name, CSS colour, or node). Ignored if `startAddon` is set. */
  dot?: SelectDotProp;
  /** Surface: outline (default) · soft (filled) · ghost (invisible until hover/focus). */
  variant?: InputVariant;
  size?: InputSize | number;
  ref?: React.Ref<HTMLInputElement>;
  triggerProps?: ComboboxPrimitive.Trigger.Props;
  clearProps?: ComboboxPrimitive.Clear.Props;
}): React.ReactElement {
  const sizeValue = size ?? "default";
  const compact = sizeValue === "xs" || sizeValue === "sm";
  const addon = startAddon ?? renderSelectDot(dot);

  // The trigger/clear buttons scale with the field.
  const adornmentClassName = cn(
    "absolute top-1/2 inline-flex size-7 shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border border-transparent opacity-80 outline-none transition-opacity pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:opacity-100 has-[+[data-slot=combobox-clear]]:hidden [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    sizeValue === "xs" ? "size-5 end-0.5" : compact ? "end-0" : "end-0.5",
  );

  return (
    <ComboboxPrimitive.InputGroup
      className="relative not-has-[>*.w-full]:w-fit w-full text-foreground has-disabled:opacity-64"
      data-slot="combobox-input-group"
    >
      {addon && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 start-px z-10 flex items-center ps-[calc(--spacing(3)-1px)] opacity-80 has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] has-[+[data-size=xs]]:ps-[calc(--spacing(2)-1px)] [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:-mx-0.5"
          data-slot="combobox-start-addon"
        >
          {addon}
        </div>
      )}
      <ComboboxPrimitive.Input
        className={cn(
          addon &&
            "data-[size=xs]:*:data-[slot=combobox-input]:ps-[calc(--spacing(6)-1px)] data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7.5)-1px)] *:data-[slot=combobox-input]:ps-[calc(--spacing(8.5)-1px)] sm:data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7)-1px)] sm:*:data-[slot=combobox-input]:ps-[calc(--spacing(8)-1px)]",
          sizeValue === "xs"
            ? "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-6"
            : compact
              ? "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-6.5"
              : "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-7",
          className,
        )}
        data-slot="combobox-input"
        render={
          <Input
            className="has-disabled:opacity-100"
            nativeInput
            size={sizeValue}
            variant={variant}
          />
        }
        {...props}
      />
      {showTrigger && (
        <ComboboxTrigger
          aria-label="Open options"
          className={adornmentClassName}
          {...triggerProps}
        >
          <ComboboxPrimitive.Icon data-slot="combobox-icon">
            <ChevronsUpDownIcon />
          </ComboboxPrimitive.Icon>
        </ComboboxTrigger>
      )}
      {showClear && (
        <ComboboxClear className={adornmentClassName} {...clearProps}>
          <XIcon />
        </ComboboxClear>
      )}
    </ComboboxPrimitive.InputGroup>
  );
}

/**
 * Button-style combobox trigger (no text field in the closed state).
 * Pair it with <ComboboxSearch /> inside the popup for the "click, then search" pattern.
 * Shares sizes, variants, dot and chevron behaviour with <SelectTrigger />.
 */
export function ComboboxButton({
  className,
  size,
  variant,
  dot,
  icon,
  children,
  ...props
}: Omit<ComboboxPrimitive.Trigger.Props, "children"> &
  VariantProps<typeof selectTriggerVariants> & {
    dot?: SelectDotProp;
    /** Chevron visibility. Defaults to "hover" for ghost, else "always". */
    icon?: SelectIconMode;
    children?: React.ReactNode;
  }): React.ReactElement {
  const iconMode: SelectIconMode =
    icon ?? (variant === "ghost" ? "hover" : "always");

  return (
    <ComboboxPrimitive.Trigger
      className={cn(selectTriggerVariants({ size, variant }), className)}
      data-slot="combobox-button"
      {...props}
    >
      {renderSelectDot(dot)}
      <span className="flex-1 truncate text-left">{children}</span>
      {iconMode !== "never" && (
        <ChevronsUpDownIcon
          className={cn(
            selectTriggerIconClassName,
            selectIconVisibilityClassName(iconMode),
          )}
        />
      )}
    </ComboboxPrimitive.Trigger>
  );
}

/** Full-bleed search row for the top of a <ComboboxPopup /> opened from a <ComboboxButton />. */
export function ComboboxSearch({
  className,
  showClear = true,
  placeholder = "Search…",
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  showClear?: boolean;
}): React.ReactElement {
  return (
    <div
      className="relative -mx-1 -mt-1 mb-1 flex shrink-0 items-center border-b border-border"
      data-slot="combobox-search"
    >
      <SearchIcon className="pointer-events-none absolute start-3 size-4 text-muted-foreground" />
      <ComboboxPrimitive.Input
        className={cn(
          "h-10 w-full min-w-0 bg-transparent ps-9 pe-9 text-sm text-foreground outline-none placeholder:text-muted-foreground/72",
          className,
        )}
        data-slot="combobox-search-input"
        placeholder={placeholder}
        {...props}
      />
      {showClear && (
        <ComboboxPrimitive.Clear
          aria-label="Clear search"
          className="absolute end-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-80 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-interactive/40"
          data-slot="combobox-search-clear"
        >
          <XIcon className="size-4" />
        </ComboboxPrimitive.Clear>
      )}
    </div>
  );
}

export function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Trigger
      className={className}
      data-slot="combobox-trigger"
      {...props}
    >
      {children}
    </ComboboxPrimitive.Trigger>
  );
}

export function ComboboxPopup({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  alignOffset,
  align = "start",
  anchor: anchorProp,
  portalProps,
  ...props
}: ComboboxPrimitive.Popup.Props & {
  align?: ComboboxPrimitive.Positioner.Props["align"];
  sideOffset?: ComboboxPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: ComboboxPrimitive.Positioner.Props["alignOffset"];
  side?: ComboboxPrimitive.Positioner.Props["side"];
  anchor?: ComboboxPrimitive.Positioner.Props["anchor"];
  portalProps?: ComboboxPrimitive.Portal.Props;
}): React.ReactElement {
  const { chipsRef } = React.useContext(ComboboxContext);
  const anchor = anchorProp ?? chipsRef;

  return (
    <ComboboxPrimitive.Portal {...portalProps}>
      <ComboboxPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="z-50 select-none"
        data-slot="combobox-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <span
          className={cn(
            "relative flex max-h-[min(var(--available-height),360px)] min-w-[max(var(--anchor-width,240px),240px)] max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-xl border border-border bg-popover p-1 text-foreground shadow-(--p-shadow-popover) outline-none",
            className,
          )}
        >
          <ComboboxPrimitive.Popup
            className="flex flex-1 flex-col text-foreground overflow-y-auto"
            data-slot="combobox-popup"
            {...props}
          >
            {children}
          </ComboboxPrimitive.Popup>
        </span>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

export function ComboboxItem({
  className,
  children,
  description,
  dot,
  indicatorPosition = "end",
  ...props
}: ComboboxPrimitive.Item.Props & {
  /** Secondary line under the label (e.g. the parent category). */
  description?: React.ReactNode;
  /** Dot shown before the label. */
  dot?: SelectDotProp;
  /** Where the selected check sits. "start" reserves a slot so labels stay aligned. */
  indicatorPosition?: "start" | "end";
}): React.ReactElement {
  const indicator = (
    <ComboboxPrimitive.ItemIndicator className="inline-flex shrink-0 items-center justify-center">
      <CheckIcon className="size-4 text-foreground" />
    </ComboboxPrimitive.ItemIndicator>
  );

  return (
    <ComboboxPrimitive.Item
      className={cn(
        "relative flex h-9 min-h-[36px] w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm text-foreground outline-none transition-colors",
        "data-highlighted:bg-surface-secondary data-highlighted:text-foreground",
        "data-disabled:pointer-events-none data-disabled:opacity-40",
        description && "h-auto items-start py-2",
        className,
      )}
      data-slot="combobox-item"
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
      <div className="flex min-w-0 flex-1 flex-col text-left font-normal">
        <div className="flex w-full min-w-0 items-center gap-2 truncate">
          {children}
        </div>
        {description && (
          <span className="whitespace-normal text-xs text-muted-foreground">
            {description}
          </span>
        )}
      </div>
      {indicatorPosition === "end" && (
        <span className="ml-auto inline-flex shrink-0">{indicator}</span>
      )}
    </ComboboxPrimitive.Item>
  );
}

export function ComboboxItemMeta({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>): React.ReactElement {
  return (
    <span
      className={cn(
        "ml-auto text-xs text-muted-foreground tabular-nums shrink-0",
        className,
      )}
      data-slot="combobox-item-meta"
      {...props}
    >
      {children}
    </span>
  );
}

export function ComboboxActionRow({
  className,
  icon,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      className={cn(
        "flex h-9 min-h-[36px] w-full cursor-pointer select-none items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm font-medium text-foreground outline-none transition-colors hover:bg-surface-secondary focus-visible:bg-surface-secondary",
        className,
      )}
      data-slot="combobox-action-row"
      {...props}
    >
      {icon && (
        <span className="size-4 shrink-0 text-muted-foreground">{icon}</span>
      )}
      <span className="flex-1 truncate">{children}</span>
    </button>
  );
}

export function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Separator
      className={cn("mx-2 my-1 h-px bg-border last:hidden", className)}
      data-slot="combobox-separator"
      {...props}
    />
  );
}

export function ComboboxGroup({
  className,
  ...props
}: ComboboxPrimitive.Group.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Group
      className={cn("[[role=group]+&]:mt-1.5", className)}
      data-slot="combobox-group"
      {...props}
    />
  );
}

export function ComboboxGroupLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.GroupLabel
      className={cn(
        "px-2 py-1.5 font-medium text-muted-foreground text-xs",
        className,
      )}
      data-slot="combobox-group-label"
      {...props}
    />
  );
}

export function ComboboxEmpty({
  className,
  ...props
}: ComboboxPrimitive.Empty.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Empty
      className={cn(
        "not-empty:p-2 text-center text-base text-muted-foreground sm:text-sm",
        className,
      )}
      data-slot="combobox-empty"
      {...props}
    />
  );
}

export function ComboboxRow({
  className,
  ...props
}: ComboboxPrimitive.Row.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Row
      className={className}
      data-slot="combobox-row"
      {...props}
    />
  );
}

export const ComboboxValue: typeof ComboboxPrimitive.Value =
  ComboboxPrimitive.Value;

export function ComboboxList({
  className,
  ...props
}: ComboboxPrimitive.List.Props): React.ReactElement {
  return (
    <ScrollArea overscrollContain scrollbarGutter scrollFade>
      <ComboboxPrimitive.List
        className={cn(
          "not-empty:scroll-py-1 not-empty:px-1 not-empty:py-1 in-data-has-overflow-y:pe-3",
          className,
        )}
        data-slot="combobox-list"
        {...props}
      />
    </ScrollArea>
  );
}

export function ComboboxClear({
  className,
  ...props
}: ComboboxPrimitive.Clear.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Clear
      className={className}
      data-slot="combobox-clear"
      {...props}
    />
  );
}

export function ComboboxStatus({
  className,
  ...props
}: ComboboxPrimitive.Status.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.Status
      className={cn(
        "px-3 py-2 font-medium text-muted-foreground text-xs empty:m-0 empty:p-0",
        className,
      )}
      data-slot="combobox-status"
      {...props}
    />
  );
}

export const ComboboxCollection: typeof ComboboxPrimitive.Collection =
  ComboboxPrimitive.Collection;

export function ComboboxChips({
  className,
  children,
  startAddon,
  ...props
}: ComboboxPrimitive.Chips.Props & {
  startAddon?: React.ReactNode;
}): React.ReactElement {
  const { chipsRef } = React.useContext(ComboboxContext);

  return (
    <ComboboxPrimitive.Chips
      className={cn(
        "relative inline-flex min-h-9 w-full flex-wrap gap-1 rounded-lg border border-input bg-card not-dark:bg-clip-padding p-[calc(--spacing(1)-1px)] text-sm shadow-(--p-shadow-100) outline-none ring-ring/24 transition-shadow *:min-h-7 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-within:border-ring focus-within:ring-[3px] has-disabled:pointer-events-none has-aria-invalid:border-destructive/36 has-disabled:opacity-64 has-[:disabled,:focus-within,[aria-invalid]]:shadow-none focus-within:has-aria-invalid:border-destructive/64 focus-within:has-aria-invalid:ring-destructive/16 dark:not-has-disabled:bg-input/32 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        className,
      )}
      data-slot="combobox-chips"
      ref={chipsRef as React.Ref<HTMLDivElement> | null}
      {...props}
    >
      {startAddon && (
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center ps-2 opacity-80 has-[~[data-size=sm]]:has-[+[data-slot=combobox-chip]]:pe-1.5 has-[~[data-size=sm]]:ps-1.5 has-[+[data-slot=combobox-chip]]:pe-2 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-ms-0.5 [&_svg]:-me-1.5"
          data-slot="combobox-start-addon"
        >
          {startAddon}
        </div>
      )}
      {children}
    </ComboboxPrimitive.Chips>
  );
}

export function ComboboxChip({
  children,
  removeProps,
  ...props
}: ComboboxPrimitive.Chip.Props & {
  removeProps?: ComboboxPrimitive.ChipRemove.Props;
}): React.ReactElement {
  return (
    <ComboboxPrimitive.Chip
      className="flex items-center rounded-[calc(var(--radius-md)-1px)] bg-accent ps-2 font-medium text-accent-foreground text-sm outline-none sm:text-xs/(--text-xs--line-height) [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5"
      data-slot="combobox-chip"
      {...props}
    >
      {children}
      <ComboboxChipRemove {...removeProps} />
    </ComboboxPrimitive.Chip>
  );
}

export function ComboboxChipRemove(
  props: ComboboxPrimitive.ChipRemove.Props,
): React.ReactElement {
  return (
    <ComboboxPrimitive.ChipRemove
      className="h-full shrink-0 cursor-pointer px-1.5 opacity-80 hover:opacity-100 [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5"
      data-slot="combobox-chip-remove"
      {...props}
    >
      <XIcon />
    </ComboboxPrimitive.ChipRemove>
  );
}

export const createComboboxItems: typeof ComboboxPrimitive.createItems =
  ComboboxPrimitive.createItems;

export const useComboboxFilter: typeof ComboboxPrimitive.useFilter =
  ComboboxPrimitive.useFilter;

export { ComboboxPrimitive };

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
  CheckIcon,
  ChevronsUpDownIcon,
  Loader2Icon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@indisoftpro/ui/components/ui/select";
import {
  controlAriaDataProps,
  normalizeControlSize,
  normalizeControlVariant,
  type CanonicalControlSize,
  type ControlSize,
  type ControlVariant,
} from "@indisoftpro/ui/lib/control-styles";

const ADORNMENT_SIZE_CLASSES: Record<CanonicalControlSize, string> = {
  xs: "size-control-xs end-0",
  sm: "size-control-sm end-0",
  md: "size-control-md end-0.5",
  lg: "size-control-lg end-0.5",
  xl: "size-control-xl end-0.5",
};

const INPUT_TRAILING_PADDING_CLASSES: Record<CanonicalControlSize, string> = {
  xs: "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=input]:pe-6",
  sm: "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=input]:pe-6.5",
  md: "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=input]:pe-7",
  lg: "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=input]:pe-7",
  xl: "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=input]:pe-7",
};

function resolveIconMode(
  icon: SelectIconMode | undefined,
  variant: ControlVariant | undefined,
): SelectIconMode {
  const normalized = normalizeControlVariant(variant);
  return (
    icon ??
    (normalized === "ghost" || normalized === "inline" ? "hover" : "always")
  );
}

function narrowAriaInvalid(
  value: React.AriaAttributes["aria-invalid"],
): boolean | "true" | "false" | undefined {
  if (
    value === true ||
    value === false ||
    value === "true" ||
    value === "false"
  ) {
    return value;
  }
  return undefined;
}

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
  const multiple = Boolean(props.multiple);
  const contextValue = React.useMemo(
    () => ({ chipsRef, multiple }),
    [multiple],
  );

  return (
    <ComboboxContext.Provider value={contextValue}>
      <ComboboxPrimitive.Root {...props} />
    </ComboboxContext.Provider>
  );
}

export function ComboboxChipsInput({
  className,
  size,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  size?: ControlSize | number;
  ref?: React.Ref<HTMLInputElement>;
}): React.ReactElement {
  const sizeKey = normalizeControlSize(size);
  const compact = sizeKey === "xs" || sizeKey === "sm";

  return (
    <ComboboxPrimitive.Input
      className={cn(
        "min-w-12 flex-1 text-label text-foreground outline-none placeholder:text-text-disabled",
        compact ? "ps-1.5" : "ps-2",
        "[[data-slot=combobox-chip]+&]:ps-0.5",
        className,
      )}
      data-size={typeof size === "number" ? undefined : sizeKey}
      data-slot="combobox-chips-input"
      size={typeof size === "number" ? size : undefined}
      {...props}
    />
  );
}

export function ComboboxInput({
  className,
  showTrigger = true,
  clearable,
  showClear = false,
  loading = false,
  invalid,
  ai,
  startAddon,
  dot,
  variant,
  size,
  triggerProps,
  clearProps,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  showTrigger?: boolean;
  clearable?: boolean;
  /** @deprecated Use `clearable` instead. */
  showClear?: boolean;
  loading?: boolean;
  invalid?: boolean;
  ai?: boolean;
  startAddon?: React.ReactNode;
  /** Convenience for a leading status dot (tone name, CSS colour, or node). Ignored if `startAddon` is set. */
  dot?: SelectDotProp;
  variant?: InputVariant;
  size?: InputSize | number;
  ref?: React.Ref<HTMLInputElement>;
  triggerProps?: ComboboxPrimitive.Trigger.Props;
  clearProps?: ComboboxPrimitive.Clear.Props;
}): React.ReactElement {
  const sizeKey = normalizeControlSize(size);
  const resolvedClearable = clearable ?? showClear;
  const addon = startAddon ?? renderSelectDot(dot);
  const { className: triggerClassName, ...restTriggerProps } =
    triggerProps ?? {};
  const { className: clearClassName, ...restClearProps } = clearProps ?? {};

  const adornmentClassName = cn(
    "absolute top-1/2 inline-flex shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-control border-0 opacity-70 outline-none transition-opacity hover:opacity-100",
    "has-[+[data-slot=combobox-clear]]:hidden",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    ADORNMENT_SIZE_CLASSES[sizeKey],
  );

  return (
    <ComboboxPrimitive.InputGroup
      className="relative w-full text-foreground not-has-[>*.w-full]:w-fit has-disabled:opacity-64"
      data-slot="combobox-input-group"
    >
      {addon && (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 start-px z-10 flex items-center opacity-80",
            "ps-[calc(--spacing(3)-1px)] has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] has-[+[data-size=xs]]:ps-[calc(--spacing(2)-1px)]",
            "[&_svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          )}
          data-slot="combobox-start-addon"
        >
          {addon}
        </div>
      )}
      <ComboboxPrimitive.Input
        className={cn(
          addon &&
            "*:data-[slot=input]:ps-[calc(--spacing(8.5)-1px)] sm:*:data-[slot=input]:ps-[calc(--spacing(8)-1px)] data-[size=sm]:*:data-[slot=input]:ps-[calc(--spacing(7.5)-1px)] sm:data-[size=sm]:*:data-[slot=input]:ps-[calc(--spacing(7)-1px)] data-[size=xs]:*:data-[slot=input]:ps-[calc(--spacing(6)-1px)]",
          INPUT_TRAILING_PADDING_CLASSES[sizeKey],
          className,
        )}
        data-slot="combobox-input"
        render={
          <Input
            ai={ai}
            className="has-disabled:opacity-100"
            invalid={invalid}
            nativeInput
            size={typeof size === "number" ? size : sizeKey}
            variant={variant}
          />
        }
        {...props}
      />
      {loading && (
        <Loader2Icon
          aria-hidden="true"
          className={cn(adornmentClassName, "pointer-events-none animate-spin")}
        />
      )}
      {!loading && showTrigger && (
        <ComboboxTrigger
          aria-label="Open options"
          className={cn(adornmentClassName, triggerClassName)}
          {...restTriggerProps}
        >
          <ComboboxPrimitive.Icon data-slot="combobox-icon" className="print:hidden">
            <ChevronsUpDownIcon aria-hidden="true" />
          </ComboboxPrimitive.Icon>
        </ComboboxTrigger>
      )}
      {!loading && resolvedClearable && (
        <ComboboxClear
          aria-label="Clear selection"
          className={cn(adornmentClassName, clearClassName)}
          {...restClearProps}
        >
          <XIcon aria-hidden="true" />
        </ComboboxClear>
      )}
    </ComboboxPrimitive.InputGroup>
  );
}

/**
 * Button-style combobox trigger (no text field in the closed state).
 * Pair it with <ComboboxSearch /> inside the popup for the "click, then search" pattern.
 * Shares sizes, variants, dot, placeholder, and chevron behaviour with <SelectTrigger /> / <SelectButton />.
 */
export function ComboboxButton({
  className,
  size = "md",
  variant = "default",
  invalid,
  ai,
  loading = false,
  startAddon,
  endAddon,
  dot,
  icon,
  children,
  "aria-invalid": ariaInvalid,
  "data-ai": dataAi,
  ...props
}: Omit<ComboboxPrimitive.Trigger.Props, "children"> & {
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
  loading?: boolean;
  /** Leading icon or custom node. Wins over `dot`. */
  startAddon?: React.ReactNode;
  /** Trailing badge or metadata rendered before the chevron. */
  endAddon?: React.ReactNode;
  dot?: SelectDotProp;
  /** Chevron visibility. Defaults to "hover" for ghost/inline, else "always". */
  icon?: SelectIconMode;
  "data-ai"?: boolean | "true" | "false";
  children?: React.ReactNode;
}): React.ReactElement {
  const iconMode = resolveIconMode(icon, variant);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: narrowAriaInvalid(ariaInvalid),
    dataAi,
  });
  const leading = startAddon ?? renderSelectDot(dot);

  return (
    <ComboboxPrimitive.Trigger
      aria-invalid={ariaData["aria-invalid"]}
      className={cn(
        selectTriggerVariants({ size, variant }),
        "min-w-0",
        className,
      )}
      data-ai={ariaData["data-ai"]}
      data-slot="combobox-button"
      {...props}
    >
      {leading && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center [&_svg:not([class*='size-'])]:size-4"
        >
          {leading}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-start in-data-placeholder:text-muted-foreground">
        {children}
      </span>
      {endAddon && (
        <span className="inline-flex shrink-0 items-center">{endAddon}</span>
      )}
      {loading ? (
        <Loader2Icon
          aria-hidden="true"
          className={cn(selectTriggerIconClassName, "animate-spin")}
        />
      ) : (
        iconMode !== "never" && (
          <ComboboxPrimitive.Icon
            className="inline-flex shrink-0 items-center"
            data-slot="combobox-icon"
          >
            <ChevronsUpDownIcon
              aria-hidden="true"
              className={cn(
                selectTriggerIconClassName,
                selectIconVisibilityClassName(iconMode),
              )}
            />
          </ComboboxPrimitive.Icon>
        )
      )}
    </ComboboxPrimitive.Trigger>
  );
}

/** Full-bleed search row for the top of a <ComboboxPopup /> opened from a <ComboboxButton />. */
export function ComboboxSearch({
  className,
  showClear = true,
  placeholder = "Search…",
  autoFocus = true,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  showClear?: boolean;
}): React.ReactElement {
  return (
    <div
      className="relative -mx-1 -mt-1 mb-1 flex shrink-0 items-center border-b border-border"
      data-slot="combobox-search"
    >
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute start-3 size-4 text-muted-foreground"
      />
      <ComboboxPrimitive.Input
        autoFocus={autoFocus}
        className={cn(
          "h-control-default w-full min-w-0 bg-transparent ps-9 pe-9 text-label text-foreground outline-none placeholder:text-text-disabled",
          className,
        )}
        data-slot="combobox-search-input"
        placeholder={placeholder}
        {...props}
      />
      {showClear && (
        <ComboboxPrimitive.Clear
          aria-label="Clear search"
          className={cn(
            "absolute end-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-control text-muted-foreground opacity-80 outline-none transition-opacity",
            "hover:opacity-100 focus-visible:ring-2 focus-visible:ring-interactive/40",
          )}
          data-slot="combobox-search-clear"
        >
          <XIcon aria-hidden="true" className="size-4" />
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
      className={cn(className)}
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
  alignOffset = 0,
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
        className="isolate z-50 select-none"
        data-slot="combobox-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <ComboboxPrimitive.Popup
          className={cn(
            "relative z-50 flex max-h-[min(var(--available-height),22.5rem)] min-w-[max(var(--anchor-width,15rem),15rem)] max-w-(--available-width) origin-(--transform-origin) flex-col overflow-hidden",
            "rounded-popover border-0 bg-popover p-1 text-popover-foreground shadow-popover outline-none",
            "duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
          data-slot="combobox-popup"
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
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
      <CheckIcon aria-hidden="true" className="size-4 text-foreground" />
    </ComboboxPrimitive.ItemIndicator>
  );

  return (
    <ComboboxPrimitive.Item
      className={cn(
        "relative flex min-h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-option px-2.5 py-1.5 text-label text-foreground outline-none transition-colors",
        "hover:bg-surface-hover focus:bg-surface-hover data-highlighted:bg-surface-hover data-highlighted:text-foreground data-selected:bg-surface-selected",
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
      <div className="flex min-w-0 flex-1 flex-col text-start font-normal">
        <div className="flex w-full min-w-0 items-center gap-2 truncate">
          {children}
        </div>
        {description && (
          <span className="whitespace-normal text-xs font-normal text-muted-foreground">
            {description}
          </span>
        )}
      </div>
      {indicatorPosition === "end" && (
        <span className="ms-auto inline-flex shrink-0">{indicator}</span>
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
        "ms-auto shrink-0 text-xs text-muted-foreground tabular-nums",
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
        "flex min-h-7 w-full cursor-pointer select-none items-center gap-2 rounded-option px-2.5 py-1.5 text-start text-label font-medium text-foreground outline-none transition-colors",
        "hover:bg-surface-hover focus-visible:bg-surface-hover",
        className,
      )}
      data-slot="combobox-action-row"
      {...props}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg:not([class*='size-'])]:size-4"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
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
        "px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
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
        "text-center text-label text-muted-foreground not-empty:p-2",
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
      className={cn(className)}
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
    <ScrollArea
      className="min-h-0 flex-1"
      overscrollContain
      scrollbarGutter
      scrollFade
    >
      <ComboboxPrimitive.List
        className={cn(
          "space-y-0.5 not-empty:scroll-py-1 in-data-has-overflow-y:pe-3",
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
      className={cn(className)}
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
        "px-3 py-2 text-xs font-medium text-muted-foreground empty:m-0 empty:p-0",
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
  invalid,
  ai,
  "aria-invalid": ariaInvalid,
  "data-ai": dataAi,
  ...props
}: ComboboxPrimitive.Chips.Props & {
  startAddon?: React.ReactNode;
  invalid?: boolean;
  ai?: boolean;
  "data-ai"?: boolean | "true" | "false";
}): React.ReactElement {
  const { chipsRef } = React.useContext(ComboboxContext);
  const ariaData = controlAriaDataProps({
    invalid,
    ai,
    ariaInvalid: narrowAriaInvalid(ariaInvalid),
    dataAi,
  });

  return (
    <ComboboxPrimitive.Chips
      aria-invalid={ariaData["aria-invalid"]}
      className={cn(
        "relative inline-flex min-h-control-default w-full flex-wrap gap-1 rounded-control border-0 bg-surface p-1 text-label shadow-input outline-none transition-shadow duration-fast *:min-h-6",
        "hover:shadow-input-strong focus-within:shadow-input-focus",
        "data-ai:bg-ai-field-bg data-ai:shadow-input-ai",
        "aria-invalid:shadow-input-critical focus-within:aria-invalid:shadow-input-critical-focus",
        "has-aria-invalid:shadow-input-critical focus-within:has-aria-invalid:shadow-input-critical-focus",
        "has-disabled:pointer-events-none has-disabled:bg-surface-subdued has-disabled:text-text-disabled has-disabled:shadow-input-disabled",
        className,
      )}
      data-ai={ariaData["data-ai"]}
      data-slot="combobox-chips"
      ref={chipsRef as React.Ref<HTMLDivElement> | null}
      {...props}
    >
      {startAddon && (
        <div
          aria-hidden="true"
          className={cn(
            "flex shrink-0 items-center ps-2 opacity-80",
            "has-[~[data-size=sm]]:ps-1.5 has-[+[data-slot=combobox-chip]]:pe-2 has-[~[data-size=sm]]:has-[+[data-slot=combobox-chip]]:pe-1.5",
            "[&_svg]:pointer-events-none [&_svg]:-ms-0.5 [&_svg]:-me-1.5 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          )}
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
  className,
  children,
  removeProps,
  ...props
}: ComboboxPrimitive.Chip.Props & {
  removeProps?: ComboboxPrimitive.ChipRemove.Props;
}): React.ReactElement {
  return (
    <ComboboxPrimitive.Chip
      className={cn(
        "flex items-center rounded-control bg-surface-secondary ps-2 text-caption font-medium text-foreground outline-none [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      data-slot="combobox-chip"
      {...props}
    >
      {children}
      <ComboboxChipRemove {...removeProps} />
    </ComboboxPrimitive.Chip>
  );
}

export function ComboboxChipRemove({
  className,
  ...props
}: ComboboxPrimitive.ChipRemove.Props): React.ReactElement {
  return (
    <ComboboxPrimitive.ChipRemove
      aria-label="Remove"
      className={cn(
        "h-full shrink-0 cursor-pointer px-1.5 opacity-80 transition-opacity hover:opacity-100 [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      data-slot="combobox-chip-remove"
      {...props}
    >
      <XIcon aria-hidden="true" />
    </ComboboxPrimitive.ChipRemove>
  );
}

export const createComboboxItems: typeof ComboboxPrimitive.createItems =
  ComboboxPrimitive.createItems;

export const useComboboxFilter: typeof ComboboxPrimitive.useFilter =
  ComboboxPrimitive.useFilter;

export { ComboboxPrimitive, ComboboxPopup as ComboboxContent };

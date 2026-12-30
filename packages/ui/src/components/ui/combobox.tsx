"use client";

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { cn } from "@coridawn/ui/lib/utils";
import {
  Input,
  type InputSize,
  type InputVariant,
} from "@coridawn/ui/components/ui/input";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  renderSelectDot,
  selectIconVisibilityClassName,
  selectTriggerIconClassName,
  selectTriggerVariants,
  type SelectDotProp,
  type SelectIconMode,
} from "@coridawn/ui/components/ui/select";
import {
  controlAriaDataProps,
  normalizeControlSize,
  normalizeControlVariant,
  type CanonicalControlSize,
  type ControlSize,
  type ControlVariant,
} from "@coridawn/ui/lib/control-styles";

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
          <ComboboxPrimitive.Icon
            data-slot="combobox-icon"
            className="print:hidden"
          >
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
          "h-control-default w-full min-w-0 bg-transparent ps-9 pe-9 text-label text-foreground caret-foreground outline-none focus-visible:outline-none placeholder:text-muted-foreground selection:bg-primary/20 selection:text-foreground",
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
          <XIcon aria-hidden="true" />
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
            "cd-combobox-popup relative z-50 flex max-w-(--available-width) origin-(--transform-origin) flex-col overflow-hidden",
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
    <ComboboxPrimitive.List
      className={cn(
        "cd-combobox-list min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-0.5 scroll-py-1 pb-1.5",
        className,
      )}
      data-slot="combobox-list"
      {...props}
    />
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
        "relative inline-flex min-h-control-default w-full flex-wrap gap-1 rounded-control border-0 bg-surface p-1 text-label shadow-input outline-none transition-[background-color,box-shadow] duration-fast *:min-h-6",
        "hover:shadow-input-strong focus-within:shadow-none focus-within:outline-solid focus-within:outline-2 focus-within:outline-ring focus-within:-outline-offset-1",
        "data-ai:bg-ai-field-bg data-ai:shadow-input-ai",
        "aria-invalid:shadow-input-critical focus-within:aria-invalid:shadow-none focus-within:aria-invalid:outline-solid focus-within:aria-invalid:outline-2 focus-within:aria-invalid:outline-destructive focus-within:aria-invalid:-outline-offset-1",
        "has-aria-invalid:shadow-input-critical focus-within:has-aria-invalid:shadow-none focus-within:has-aria-invalid:outline-solid focus-within:has-aria-invalid:outline-2 focus-within:has-aria-invalid:outline-destructive focus-within:has-aria-invalid:-outline-offset-1",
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

/* -------------------------------------------------------------------------- */
/*  Canonical Prop-Driven UnifiedCombobox (Single Standard Picker Primitive)   */
/* -------------------------------------------------------------------------- */

export interface UnifiedComboboxOption<TMeta = unknown> {
  value: string;
  label: string;
  /** Optional concise secondary line inside dropdown (e.g. HSN code, GSTIN, group) */
  description?: string;
  /** Optional short right-aligned tag/code inside dropdown (e.g. "18%", "194C") */
  badge?: string;
  /** Optional section/group heading */
  group?: string;
  /** Extra search terms not visible in label (e.g. SKU, alias, code) */
  keywords?: string[];
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  disabled?: boolean;
  meta?: TMeta;
}

export interface UnifiedComboboxProps<TMeta = unknown> {
  multiple?: boolean;
  value?: string | string[] | null;
  onValueChange: (
    value: string | string[] | null,
    option?:
      UnifiedComboboxOption<TMeta> | UnifiedComboboxOption<TMeta>[] | null,
  ) => void;
  options: readonly UnifiedComboboxOption<TMeta>[];

  searchable?: boolean;
  clearable?: boolean;
  creatable?: boolean;
  createLabel?: (query: string) => string;
  onCreate?: (query: string) => void | Promise<void>;

  emptyOption?: {
    label: string;
    value?: string;
    description?: string;
  };

  onSearchChange?: (query: string) => void;
  loading?: boolean;
  recentsKey?: string;

  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  leadingIcon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  popoverMatchTriggerWidth?: boolean;
  renderOption?: (
    option: UnifiedComboboxOption<TMeta>,
    selected: boolean,
  ) => React.ReactNode;
  footerAction?: React.ReactNode;
  className?: string;
  popupClassName?: string;
}

const UNIFIED_RECENTS_LIMIT = 3;
const UNIFIED_WINDOW_THRESHOLD = 500;
const UNIFIED_WINDOW_SIZE = 500;

function readUnifiedRecents(key: string | undefined): string[] {
  if (!key || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`coridawn:recents:${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((x): x is string => typeof x === "string")
          .slice(0, UNIFIED_RECENTS_LIMIT)
      : [];
  } catch {
    return [];
  }
}

function writeUnifiedRecent(key: string | undefined, value: string): void {
  if (!key || !value || typeof window === "undefined") return;
  try {
    const prev = readUnifiedRecents(key).filter((x) => x !== value);
    window.localStorage.setItem(
      `coridawn:recents:${key}`,
      JSON.stringify([value, ...prev].slice(0, UNIFIED_RECENTS_LIMIT)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function renderLeadingNode(
  icon:
    React.ComponentType<{ className?: string }> | React.ReactNode | undefined,
): React.ReactNode {
  if (!icon) return null;
  if (React.isValidElement(icon)) return icon;
  if (typeof icon === "function") {
    const IconComp = icon as React.ComponentType<{ className?: string }>;
    return (
      <IconComp className="size-4 text-muted-foreground" aria-hidden="true" />
    );
  }
  return icon;
}

/**
 * Canonical prop-driven Combobox built directly on `@base-ui/react/combobox`.
 * Supports single & multi-select, search, async search, clearable, inline creation,
 * empty/inherit options, grouping, and unified ChevronsUpDownIcon trigger chrome.
 */
export function UnifiedCombobox<TMeta = unknown>({
  multiple = false,
  value,
  onValueChange,
  options,
  searchable = true,
  clearable = false,
  creatable = false,
  createLabel,
  onCreate,
  emptyOption,
  onSearchChange,
  loading = false,
  recentsKey,
  id,
  ariaLabel,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyMessage = "No matching options",
  leadingIcon,
  size = "md",
  variant = "default",
  invalid,
  ai,
  disabled = false,
  align = "start",
  popoverMatchTriggerWidth = true,
  renderOption,
  footerAction,
  className,
  popupClassName,
}: UnifiedComboboxProps<TMeta>): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [recentIds, setRecentIds] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (open) {
      setRecentIds(readUnifiedRecents(recentsKey));
    } else {
      setSearch("");
    }
  }, [open, recentsKey]);

  React.useEffect(() => {
    if (!open || !onSearchChange) return;
    const timer = window.setTimeout(() => {
      onSearchChange(search.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, search, onSearchChange]);

  const dedupedOptions = React.useMemo(() => {
    const seen = new Set<string>();
    const out: UnifiedComboboxOption<TMeta>[] = [];
    for (const opt of options) {
      if (seen.has(opt.value)) continue;
      seen.add(opt.value);
      out.push(opt);
    }
    return out;
  }, [options]);

  const optionByValue = React.useMemo(() => {
    const map = new Map<string, UnifiedComboboxOption<TMeta>>();
    for (const opt of dedupedOptions) map.set(opt.value, opt);
    return map;
  }, [dedupedOptions]);

  const selectedValues = React.useMemo(() => {
    if (multiple) {
      return Array.isArray(value) ? value : [];
    }
    return typeof value === "string" && value.length > 0 ? [value] : [];
  }, [multiple, value]);

  const selectedSet = React.useMemo(
    () => new Set(selectedValues),
    [selectedValues],
  );

  const selectedOptions = React.useMemo(
    () =>
      selectedValues
        .map((v) => optionByValue.get(v))
        .filter((o): o is UnifiedComboboxOption<TMeta> => Boolean(o)),
    [selectedValues, optionByValue],
  );

  const emptyValue = emptyOption?.value ?? "";
  const isEmptyOptionSelected =
    !multiple &&
    emptyOption !== undefined &&
    (value === emptyValue || value == null || value === "");

  const hasExplicitSelection = selectedOptions.length > 0;

  const triggerText = React.useMemo(() => {
    if (multiple) {
      if (selectedOptions.length === 0) return null;
      if (selectedOptions.length <= 2) {
        return selectedOptions.map((o) => o.label).join(", ");
      }
      return `${selectedOptions[0]!.label}, ${selectedOptions[1]!.label} +${selectedOptions.length - 2}`;
    }
    if (selectedOptions[0]) return selectedOptions[0].label;
    if (isEmptyOptionSelected && emptyOption) return emptyOption.label;
    return null;
  }, [multiple, selectedOptions, isEmptyOptionSelected, emptyOption]);

  const sections = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? dedupedOptions.filter((o) => {
          const hay = [
            o.label,
            o.description ?? "",
            o.badge ?? "",
            ...(o.keywords ?? []),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        })
      : [...dedupedOptions];

    const capped =
      filtered.length > UNIFIED_WINDOW_THRESHOLD && !q
        ? filtered.slice(0, UNIFIED_WINDOW_SIZE)
        : filtered;

    const groups: Array<{
      title: string | null;
      items: UnifiedComboboxOption<TMeta>[];
    }> = [];

    if (!q && recentIds.length > 0 && capped.length > 3) {
      const recents = recentIds
        .map((rid) => optionByValue.get(rid))
        .filter((x): x is UnifiedComboboxOption<TMeta> => Boolean(x));
      if (recents.length > 0) {
        groups.push({ title: "Recent", items: recents });
      }
    }

    const hasExplicitGroups = capped.some((o) => Boolean(o.group));
    if (hasExplicitGroups) {
      const byGroup = new Map<string, UnifiedComboboxOption<TMeta>[]>();
      for (const item of capped) {
        const key = item.group ?? "Other";
        const arr = byGroup.get(key) ?? [];
        arr.push(item);
        byGroup.set(key, arr);
      }
      for (const [title, items] of byGroup.entries()) {
        groups.push({ title, items });
      }
    } else {
      const recentSet = new Set(groups[0]?.items.map((i) => i.value) ?? []);
      const rest = capped.filter((o) => !recentSet.has(o.value));
      if (rest.length > 0) {
        groups.push({
          title: groups.length > 0 ? "All options" : null,
          items: rest,
        });
      }
    }

    return {
      groups,
      totalMatches: filtered.length,
      truncated: filtered.length > capped.length,
    };
  }, [dedupedOptions, search, recentIds, optionByValue]);

  const handleSelectSingle = (nextVal: string) => {
    if (emptyOption && nextVal === emptyValue) {
      onValueChange(emptyValue || null, null);
      setOpen(false);
      return;
    }
    const opt = optionByValue.get(nextVal) ?? null;
    writeUnifiedRecent(recentsKey, nextVal);
    onValueChange(nextVal, opt);
    setOpen(false);
  };

  const handleSelectMultiple = (nextArr: string[]) => {
    const resolved = nextArr
      .map((v) => optionByValue.get(v))
      .filter((o): o is UnifiedComboboxOption<TMeta> => Boolean(o));
    onValueChange(nextArr, resolved);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (multiple) {
      onValueChange([], []);
    } else {
      onValueChange(emptyOption ? emptyValue : null, null);
    }
  };

  const showClearBtn = clearable && hasExplicitSelection && !disabled;
  const trimmedSearch = search.trim();
  const resolvedCreateLabel = createLabel
    ? createLabel(trimmedSearch)
    : trimmedSearch
      ? `Create "${trimmedSearch}"`
      : "Create new";

  const renderItemContent = (opt: UnifiedComboboxOption<TMeta>) => {
    const selected = selectedSet.has(opt.value);
    if (renderOption) return renderOption(opt, selected);
    return (
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {renderLeadingNode(opt.icon)}
          <span className="truncate font-normal text-foreground">
            {opt.label}
          </span>
        </div>
        {opt.badge ? <ComboboxItemMeta>{opt.badge}</ComboboxItemMeta> : null}
      </div>
    );
  };

  return (
    <Combobox
      multiple={multiple}
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      inputValue={search}
      onInputValueChange={(next) => {
        setSearch(next);
        onSearchChange?.(next);
      }}
      filter={null}
      value={
        multiple
          ? selectedValues
          : ((typeof value === "string" ? value : null) as never)
      }
      onValueChange={(next) => {
        if (multiple) {
          handleSelectMultiple(Array.isArray(next) ? (next as string[]) : []);
        } else if (typeof next === "string") {
          handleSelectSingle(next);
        } else if (next == null) {
          onValueChange(emptyOption ? emptyValue : null, null);
          setOpen(false);
        }
      }}
    >
      <div className="relative w-full min-w-0">
        <ComboboxButton
          id={id}
          aria-label={ariaLabel}
          size={size}
          variant={variant}
          invalid={invalid}
          ai={ai}
          loading={loading}
          startAddon={renderLeadingNode(leadingIcon)}
          endAddon={
            showClearBtn ? (
              <span aria-hidden="true" className="w-5 shrink-0" />
            ) : undefined
          }
          title={triggerText ?? placeholder}
          className={className}
        >
          {triggerText ? (
            <span
              className={cn(
                isEmptyOptionSelected
                  ? "text-muted-foreground"
                  : "text-foreground",
              )}
            >
              {triggerText}
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </ComboboxButton>

        {showClearBtn && (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={handleClear}
            className="absolute top-1/2 end-8 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <XIcon className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <ComboboxPopup
        align={align}
        className={cn(!popoverMatchTriggerWidth && "min-w-64", popupClassName)}
      >
        {searchable && <ComboboxSearch placeholder={searchPlaceholder} />}

        <ComboboxList>
          {emptyOption && !multiple && !trimmedSearch && (
            <ComboboxItem
              value={emptyValue}
              description={emptyOption.description}
            >
              <span className="text-muted-foreground">{emptyOption.label}</span>
            </ComboboxItem>
          )}

          {sections.groups.map((sec, idx) =>
            sec.title ? (
              <ComboboxGroup key={`${sec.title}-${idx}`}>
                <ComboboxGroupLabel>{sec.title}</ComboboxGroupLabel>
                {sec.items.map((opt) => (
                  <ComboboxItem
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    description={opt.description}
                  >
                    {renderItemContent(opt)}
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            ) : (
              <React.Fragment key={`plain-${idx}`}>
                {sec.items.map((opt) => (
                  <ComboboxItem
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    description={opt.description}
                  >
                    {renderItemContent(opt)}
                  </ComboboxItem>
                ))}
              </React.Fragment>
            ),
          )}

          {sections.groups.length === 0 && !emptyOption && (
            <ComboboxEmpty>
              {loading ? "Searching…" : emptyMessage}
            </ComboboxEmpty>
          )}
        </ComboboxList>

        {sections.truncated ? (
          <ComboboxStatus className="-mx-1 shrink-0 border-t border-border bg-popover px-3 py-1.5">
            Showing {UNIFIED_WINDOW_SIZE} of {sections.totalMatches} — type to
            narrow
          </ComboboxStatus>
        ) : trimmedSearch && sections.totalMatches > 0 ? (
          <ComboboxStatus className="-mx-1 shrink-0 border-t border-border bg-popover px-3 py-1.5">
            {sections.totalMatches}{" "}
            {sections.totalMatches === 1 ? "match" : "matches"}
          </ComboboxStatus>
        ) : null}

        {(creatable && onCreate) || footerAction ? (
          <div
            data-combobox-footer=""
            className="relative z-10 -mx-1 -mb-1 mt-0 shrink-0 border-t border-border bg-popover p-1.5"
          >
            {creatable && onCreate ? (
              <ComboboxActionRow
                icon={<PlusIcon className="size-3.5" />}
                onClick={() => {
                  const q = trimmedSearch;
                  setOpen(false);
                  void onCreate(q);
                }}
              >
                {resolvedCreateLabel}
              </ComboboxActionRow>
            ) : null}
            {footerAction}
          </div>
        ) : null}
      </ComboboxPopup>
    </Combobox>
  );
}

export { ComboboxPrimitive, ComboboxPopup as ComboboxContent };

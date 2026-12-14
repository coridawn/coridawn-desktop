"use client";

import * as React from "react";
import {
  Combobox,
  ComboboxActionRow,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxItemMeta,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
  ComboboxTrigger,
} from "@coridawn/ui/components/ui/combobox";
import { ChevronsUpDownIcon, XIcon } from "@coridawn/ui/components/ui/icons";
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

export interface MultiSelectOption {
  value: string;
  label: string;
  meta?: string;
  disabled?: boolean;
}

export interface MultiSelectProps {
  value?: string[];
  defaultValue?: string[];
  options: MultiSelectOption[];
  placeholder?: string;
  onChange?: (values: string[]) => void;
  className?: string;
  label?: string;
  searchable?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  ai?: boolean;
  size?: ControlSize;
  variant?: ControlVariant;
  maxDisplayedChips?: number;
}

export function MultiSelect({
  value: controlledValue,
  defaultValue = [],
  options = [],
  placeholder = "Select options…",
  onChange,
  className,
  label,
  searchable,
  disabled = false,
  readOnly = false,
  invalid,
  ai,
  size = "md",
  variant = "default",
  maxDisplayedChips = 5,
}: MultiSelectProps): React.ReactElement {
  const [internalValues, setInternalValues] =
    React.useState<string[]>(defaultValue);
  const [open, setOpen] = React.useState(false);

  const selectedValues =
    controlledValue !== undefined ? controlledValue : internalValues;
  const shouldShowSearch = searchable ?? options.length > 6;
  const showSelectAllRow = options.length > 8;

  const optionByValue = React.useMemo(() => {
    const map = new Map<string, MultiSelectOption>();
    for (const opt of options) {
      map.set(opt.value, opt);
    }
    return map;
  }, [options]);

  const selectedOptions = React.useMemo(
    () =>
      selectedValues
        .map((v) => optionByValue.get(v))
        .filter((opt): opt is MultiSelectOption => Boolean(opt)),
    [selectedValues, optionByValue],
  );

  const commitValues = (next: string[]) => {
    if (readOnly) return;
    if (controlledValue === undefined) {
      setInternalValues(next);
    }
    onChange?.(next);
  };

  const handleRemoveChip = (e: React.MouseEvent, val: string) => {
    e.stopPropagation();
    if (disabled || readOnly) return;
    commitValues(selectedValues.filter((v) => v !== val));
  };

  const handleSelectAll = () => {
    const enabled = options.filter((o) => !o.disabled).map((o) => o.value);
    commitValues(enabled);
  };

  const handleClearAll = () => {
    commitValues([]);
  };

  const ariaData = controlAriaDataProps({ invalid, ai });
  const visibleChips = selectedOptions.slice(0, maxDisplayedChips);
  const overflowCount = Math.max(0, selectedOptions.length - maxDisplayedChips);

  return (
    <Combobox
      disabled={disabled}
      items={options}
      itemToStringLabel={(opt) => opt.label}
      itemToStringValue={(opt) => opt.value}
      multiple
      onOpenChange={(next) => {
        if (!readOnly) setOpen(next);
      }}
      onValueChange={(next) => {
        const nextValues = (next ?? []).map((opt) => opt.value);
        commitValues(nextValues);
      }}
      open={open}
      value={selectedOptions}
    >
      <ComboboxTrigger
        aria-invalid={ariaData["aria-invalid"]}
        aria-label={label ?? placeholder}
        className={cn(
          controlSurfaceVariants({ variant: normalizeControlVariant(variant) }),
          controlSizeVariants({ size: normalizeControlSize(size) }),
          "h-auto min-h-control-md justify-between py-1",
          className,
        )}
        data-ai={ariaData["data-ai"]}
        data-slot="multi-select"
        disabled={disabled}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {selectedOptions.length === 0 ? (
            <span className="truncate text-muted-foreground">
              {placeholder}
            </span>
          ) : (
            <>
              {visibleChips.map((opt) => (
                <span
                  key={opt.value}
                  className="inline-flex max-w-30 items-center gap-1 rounded-option bg-surface-secondary px-1.5 py-0.5 text-xs font-medium text-foreground"
                >
                  <span className="truncate">{opt.label}</span>
                  {!disabled && !readOnly && (
                    <span
                      aria-label={`Remove ${opt.label}`}
                      className="inline-flex size-3.5 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      onClick={(e) => handleRemoveChip(e, opt.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleRemoveChip(
                            e as unknown as React.MouseEvent,
                            opt.value,
                          );
                        }
                      }}
                      role="button"
                      tabIndex={0}
                    >
                      <XIcon className="size-3" />
                    </span>
                  )}
                </span>
              ))}
              {overflowCount > 0 && (
                <span className="rounded-option bg-surface-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  +{overflowCount}
                </span>
              )}
            </>
          )}
        </div>
        <ChevronsUpDownIcon className="-me-1 size-4 shrink-0 opacity-70" />
      </ComboboxTrigger>

      <ComboboxPopup align="start">
        {shouldShowSearch && <ComboboxSearch placeholder="Search options…" />}
        {showSelectAllRow && (
          <div className="mb-1 flex items-center justify-between border-b border-border px-1 pb-1">
            <ComboboxActionRow onClick={handleSelectAll}>
              Select all
            </ComboboxActionRow>
            <ComboboxActionRow onClick={handleClearAll}>
              Clear
            </ComboboxActionRow>
          </div>
        )}
        <ComboboxEmpty>No options found</ComboboxEmpty>
        <ComboboxList>
          {(option: MultiSelectOption) => (
            <ComboboxItem
              disabled={option.disabled}
              key={option.value}
              value={option}
            >
              <span className="flex-1 truncate">{option.label}</span>
              {option.meta && (
                <ComboboxItemMeta>{option.meta}</ComboboxItemMeta>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}

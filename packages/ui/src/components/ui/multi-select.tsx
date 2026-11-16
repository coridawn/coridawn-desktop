"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  ChevronDownIcon,
  XIcon,
  SearchIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";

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
  maxDisplayedChips = 5,
}: MultiSelectProps): React.ReactElement {
  const [internalValues, setInternalValues] =
    React.useState<string[]>(defaultValue);
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const selectedValues =
    controlledValue !== undefined ? controlledValue : internalValues;
  const shouldShowSearch = searchable ?? options.length > 6;
  const showSelectAllRow = options.length > 8;

  const filteredOptions = React.useMemo(() => {
    if (!search.trim()) return options;
    const q = search.toLowerCase();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.meta && opt.meta.toLowerCase().includes(q)),
    );
  }, [options, search]);

  function handleToggle(optVal: string) {
    const isSelected = selectedValues.includes(optVal);
    const next = isSelected
      ? selectedValues.filter((v) => v !== optVal)
      : [...selectedValues, optVal];

    if (controlledValue === undefined) {
      setInternalValues(next);
    }
    onChange?.(next);
  }

  function handleRemove(
    optVal: string,
    e: React.MouseEvent | React.KeyboardEvent,
  ) {
    e.stopPropagation();
    const next = selectedValues.filter((v) => v !== optVal);
    if (controlledValue === undefined) {
      setInternalValues(next);
    }
    onChange?.(next);
  }

  function handleSelectAll() {
    const all = options.filter((o) => !o.disabled).map((o) => o.value);
    if (controlledValue === undefined) {
      setInternalValues(all);
    }
    onChange?.(all);
  }

  function handleClearAll() {
    if (controlledValue === undefined) {
      setInternalValues([]);
    }
    onChange?.([]);
  }

  const selectedOptions = options.filter((o) =>
    selectedValues.includes(o.value),
  );
  const displayedOptions = selectedOptions.slice(0, maxDisplayedChips);
  const overflowCount = selectedOptions.length - maxDisplayedChips;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={cn(
          "relative flex min-h-[var(--control-h-default)] w-full cursor-pointer select-none flex-wrap items-center justify-between gap-1.5 rounded-control border-0 bg-surface p-1 px-3 text-left text-label text-foreground shadow-input outline-none transition-shadow duration-[var(--duration-fast)]",
          "hover:shadow-input-strong",
          "focus-visible:outline-none focus-visible:shadow-input-focus",
          "disabled:pointer-events-none disabled:bg-surface-subdued disabled:text-text-disabled disabled:shadow-input-disabled",
          className,
        )}
        data-slot="multi-select-trigger"
        aria-label={label ?? placeholder}
      >
        <div className="flex flex-1 flex-wrap items-center gap-1.5 min-w-0">
          {selectedOptions.length === 0 ? (
            <span className="text-sm text-muted-foreground">{placeholder}</span>
          ) : (
            <>
              {displayedOptions.map((opt) => (
                <span
                  key={opt.value}
                  className="inline-flex items-center gap-1 rounded-control bg-surface-secondary px-2 py-0.5 text-caption font-medium text-foreground"
                  data-slot="multi-select-chip"
                >
                  <span className="truncate max-w-[120px]">{opt.label}</span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => handleRemove(opt.value, e)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.stopPropagation();
                        handleRemove(opt.value, e);
                      }
                    }}
                    className="inline-flex cursor-pointer items-center justify-center p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${opt.label}`}
                  >
                    <XIcon className="size-3" />
                  </span>
                </span>
              ))}
              {overflowCount > 0 && (
                <span className="rounded-control bg-surface-secondary px-1.5 py-0.5 text-caption font-medium text-muted-foreground tabular-nums">
                  +{overflowCount} more
                </span>
              )}
            </>
          )}
        </div>
        <ChevronDownIcon className="size-4 opacity-70 shrink-0 ml-1" />
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-72 max-w-[calc(100vw-2rem)] rounded-popover border-0 bg-popover p-1 shadow-popover"
        data-slot="multi-select-content"
      >
        {shouldShowSearch && (
          <div className="relative mb-1 px-1 pt-0.5">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search options…"
              className="w-full h-[var(--control-h-compact)] rounded-control border-0 bg-surface pl-8 pr-2.5 text-label text-foreground shadow-input outline-none focus-visible:outline-none focus-visible:shadow-input-focus placeholder:text-text-disabled"
              autoFocus
            />
          </div>
        )}

        {showSelectAllRow && (
          <div className="flex items-center justify-between border-b border-border px-2 py-1.5 mb-1 text-xs">
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-interactive hover:underline font-medium"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="text-muted-foreground hover:text-foreground font-medium"
            >
              Clear all
            </button>
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-0.5 p-0.5">
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground">
              No matching options
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isChecked = selectedValues.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => handleToggle(opt.value)}
                  className={cn(
                    "flex min-h-7 w-full cursor-pointer select-none items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-label text-foreground outline-none transition-colors",
                    "hover:bg-surface-hover",
                    "focus-visible:bg-surface-hover",
                    "disabled:pointer-events-none disabled:opacity-40",
                  )}
                  data-slot="multi-select-item"
                >
                  <div
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-[4px] border-0 transition-shadow",
                      isChecked
                        ? "bg-primary text-primary-foreground shadow-[var(--p-shadow-choice-checked)]"
                        : "bg-surface shadow-input",
                    )}
                  >
                    {isChecked && <CheckIcon className="size-3 stroke-[3]" />}
                  </div>
                  <span className="flex-1 truncate">{opt.label}</span>
                  {opt.meta && (
                    <span className="text-caption tabular-nums shrink-0">
                      {opt.meta}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

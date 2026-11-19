"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  ChevronsUpDownIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";

export interface PillSelectOption {
  value: string;
  label: string;
  meta?: string;
  badge?: string;
  disabled?: boolean;
}

export interface PillSelectProps {
  value?: string;
  defaultValue?: string;
  options: PillSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  onChange?: (value: string) => void;
  className?: string;
  label?: string;
  searchable?: boolean;
  allowCreate?: boolean;
  onCreateOption?: (name: string) => void;
  disabled?: boolean;
  align?: "start" | "end" | "center";
}

export function PillSelect({
  value: controlledValue,
  defaultValue,
  options = [],
  placeholder = "None",
  searchPlaceholder = "Search options",
  onChange,
  className,
  label,
  searchable,
  allowCreate = false,
  onCreateOption,
  disabled = false,
  align = "end",
}: PillSelectProps): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState<string>(
    defaultValue ?? "",
  );
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const currentValue =
    controlledValue !== undefined ? controlledValue : internalValue;
  const selectedOption = options.find((opt) => opt.value === currentValue);

  const shouldShowSearch = searchable ?? (allowCreate || options.length > 4);

  const filteredOptions = React.useMemo(() => {
    if (!search.trim()) return options;
    const query = search.toLowerCase();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(query) ||
        (opt.meta && opt.meta.toLowerCase().includes(query)),
    );
  }, [options, search]);

  const hasExactMatch = options.some(
    (opt) => opt.label.toLowerCase() === search.trim().toLowerCase(),
  );

  function handleSelect(val: string) {
    if (controlledValue === undefined) {
      setInternalValue(val);
    }
    onChange?.(val);
    setOpen(false);
    setSearch("");
  }

  function handleCreate() {
    const trimmed = search.trim();
    if (!trimmed) return;
    if (onCreateOption) {
      onCreateOption(trimmed);
    } else {
      if (controlledValue === undefined) {
        setInternalValue(trimmed);
      }
      onChange?.(trimmed);
    }
    setOpen(false);
    setSearch("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={cn(
          "inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-full bg-[var(--fill-secondary)] px-3 text-label font-medium text-foreground outline-none transition-colors hover:bg-[var(--fill-secondary-hover)]",
          open && "bg-[var(--fill-secondary-active)]",
          "focus-visible:ring-2 focus-visible:ring-interactive/40 focus-visible:ring-offset-1",
          "disabled:pointer-events-none disabled:opacity-40",
          className,
        )}
        data-slot="pill-select-trigger"
        aria-label={
          label ?? (selectedOption ? selectedOption.label : placeholder)
        }
      >
        <span className="truncate max-w-[160px]">
          {selectedOption ? selectedOption.label : currentValue || placeholder}
        </span>
        <ChevronsUpDownIcon className="size-3.5 text-text-secondary shrink-0" />
      </PopoverTrigger>

      <PopoverContent
        align={align}
        sideOffset={6}
        className="w-60 max-w-[calc(100vw-2rem)] rounded-popover border-0 bg-popover p-0 shadow-popover overflow-hidden"
        data-slot="pill-select-content"
      >
        {shouldShowSearch && (
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <SearchIcon className="size-3.5 text-text-secondary shrink-0 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="flex-1 bg-transparent text-xs font-medium text-foreground placeholder:text-text-secondary outline-none"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="flex size-4 items-center justify-center rounded-full bg-text-secondary/20 text-text-secondary hover:bg-text-secondary/30 hover:text-foreground"
              >
                <XIcon className="size-2.5" />
              </button>
            )}
          </div>
        )}

        <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-3 text-center text-xs text-text-secondary">
              No results
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = opt.value === currentValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => handleSelect(opt.value)}
                  className={cn(
                    "flex min-h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-[var(--radius-option)] px-2.5 py-1.5 text-left text-label text-foreground outline-none transition-colors",
                    "hover:bg-surface-hover hover:text-foreground",
                    "focus-visible:bg-surface-hover",
                    "disabled:pointer-events-none disabled:opacity-40",
                    isSelected && "bg-surface-selected font-medium",
                  )}
                  data-slot="pill-select-item"
                >
                  <div className="flex flex-1 min-w-0 items-center gap-2 truncate">
                    <span className="truncate">{opt.label}</span>
                    {opt.badge && (
                      <span className="rounded-full bg-surface-secondary px-1.5 py-0.5 text-badge text-muted-foreground tabular-nums">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.meta && (
                    <span className="text-caption tabular-nums shrink-0">
                      {opt.meta}
                    </span>
                  )}
                  {isSelected && (
                    <CheckIcon className="size-3.5 shrink-0 text-foreground ml-auto" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {allowCreate && search.trim() && !hasExactMatch && (
          <div className="border-t border-border p-1">
            <button
              type="button"
              onClick={handleCreate}
              className="flex min-h-7 w-full cursor-pointer select-none items-center gap-2 rounded-[var(--radius-option)] px-2.5 py-1.5 text-left text-label font-semibold text-foreground outline-none transition-colors hover:bg-surface-hover"
              data-slot="pill-select-create"
            >
              <span className="flex size-4 items-center justify-center rounded-full border border-text-secondary text-text-secondary shrink-0">
                <PlusIcon className="size-2.5" />
              </span>
              <span className="truncate">
                Add &ldquo;{search.trim()}&rdquo;
              </span>
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

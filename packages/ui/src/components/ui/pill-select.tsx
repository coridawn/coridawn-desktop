"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  ChevronDownIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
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
  onChange,
  className,
  label,
  searchable,
  allowCreate = false,
  onCreateOption,
  disabled = false,
  align = "start",
}: PillSelectProps): React.ReactElement {
  const [internalValue, setInternalValue] = React.useState<string>(
    defaultValue ?? "",
  );
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const currentValue =
    controlledValue !== undefined ? controlledValue : internalValue;
  const selectedOption = options.find((opt) => opt.value === currentValue);

  const shouldShowSearch = searchable ?? options.length > 6;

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
    if (!search.trim() || !onCreateOption) return;
    onCreateOption(search.trim());
    setOpen(false);
    setSearch("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground outline-none transition-colors",
          "hover:bg-surface-secondary hover:border-border-strong",
          "focus-visible:border-border-strong focus-visible:ring-2 focus-visible:ring-interactive/40 focus-visible:ring-offset-1",
          "disabled:pointer-events-none disabled:opacity-40",
          !selectedOption && "text-muted-foreground",
          className,
        )}
        data-slot="pill-select-trigger"
        aria-label={
          label ?? (selectedOption ? selectedOption.label : placeholder)
        }
      >
        <span className="truncate max-w-[160px]">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDownIcon className="size-3.5 opacity-60 shrink-0" />
      </PopoverTrigger>

      <PopoverContent
        align={align}
        sideOffset={6}
        className="w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1 shadow-popover"
        data-slot="pill-select-content"
      >
        {shouldShowSearch && (
          <div className="relative mb-1 px-1 pt-0.5">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter options…"
              className="w-full h-8 rounded-lg border border-border bg-card pl-8 pr-2.5 text-xs text-foreground outline-none focus:border-border-strong focus:ring-1 focus:ring-interactive/30"
              autoFocus
            />
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-0.5 p-0.5">
          {filteredOptions.length === 0 && !allowCreate && (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground">
              No matching options
            </div>
          )}

          {filteredOptions.map((opt) => {
            const isSelected = opt.value === currentValue;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={opt.disabled}
                onClick={() => handleSelect(opt.value)}
                className={cn(
                  "flex h-9 min-h-[36px] w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-foreground outline-none transition-colors",
                  "hover:bg-surface-secondary hover:text-foreground",
                  "focus-visible:bg-surface-secondary",
                  "disabled:pointer-events-none disabled:opacity-40",
                  isSelected && "font-medium",
                )}
                data-slot="pill-select-item"
              >
                <div className="flex flex-1 min-w-0 items-center gap-2 truncate">
                  <span className="truncate">{opt.label}</span>
                  {opt.badge && (
                    <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] text-muted-foreground">
                      {opt.badge}
                    </span>
                  )}
                </div>
                {opt.meta && (
                  <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                    {opt.meta}
                  </span>
                )}
                {isSelected && (
                  <CheckIcon className="size-4 shrink-0 text-foreground ml-auto" />
                )}
              </button>
            );
          })}

          {allowCreate && search.trim() && !hasExactMatch && (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={handleCreate}
                className="flex h-9 min-h-[36px] w-full cursor-pointer select-none items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-medium text-foreground outline-none transition-colors hover:bg-surface-secondary"
                data-slot="pill-select-create"
              >
                <PlusIcon className="size-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">
                  Add &ldquo;{search.trim()}&rdquo;
                </span>
              </button>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge, type BadgeProps } from "@coridawn/ui/components/reui/badge";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  CheckIcon,
  ChevronDownIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";

export interface StatusPillOption<TValue extends string = string> {
  value: TValue;
  label: string;
  variant?: BadgeProps["variant"];
  description?: string;
}

export interface StatusPillPickerProps<TValue extends string = string> {
  value: TValue;
  options: readonly StatusPillOption<TValue>[];
  onValueChange: (value: TValue) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  size?: "sm" | "default";
  className?: string;
  id?: string;
  "aria-label"?: string;
}

/**
 * Airtable-style Status / Single-Select Pill Picker.
 * Renders the active value as a semantic colored pill with chevron, and opens a
 * searchable dropdown list of matching colored rounded-full option pills.
 */
export function StatusPillPicker<TValue extends string = string>({
  value,
  options,
  onValueChange,
  placeholder = "Select status",
  searchPlaceholder = "Find an option",
  disabled = false,
  align = "start",
  size = "default",
  className,
  id,
  "aria-label": ariaLabel,
}: StatusPillPickerProps<TValue>): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const activeOption = options.find((opt) => opt.value === value);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={
          ariaLabel ??
          (activeOption ? `Status: ${activeOption.label}` : placeholder)
        }
        className={cn(
          "inline-flex w-fit max-w-full cursor-pointer items-center justify-between gap-1.5 rounded-control border border-border bg-card px-2 py-1 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60",
          size === "sm" ? "h-control-sm px-1.5 py-0.5" : "h-control-md",
          className,
        )}
      >
        {activeOption ? (
          <Badge variant={activeOption.variant ?? "secondary"} radius="full">
            {activeOption.label}
          </Badge>
        ) : (
          <span className="truncate text-xs text-muted-foreground">
            {placeholder}
          </span>
        )}
        <ChevronDownIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </PopoverTrigger>

      <PopoverPopup align={align} className="w-60 p-2 flex flex-col gap-2">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            size="sm"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="ps-8"
          />
        </div>

        <div
          role="listbox"
          aria-label={ariaLabel ?? "Options"}
          className="flex max-h-60 flex-col gap-1 overflow-y-auto"
        >
          {filtered.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">
              No matching options
            </p>
          ) : (
            filtered.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onValueChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected && "bg-surface-secondary",
                  )}
                >
                  <Badge variant={opt.variant ?? "secondary"} radius="full">
                    {opt.label}
                  </Badge>
                  {isSelected && (
                    <CheckIcon
                      className="size-3.5 shrink-0 text-foreground"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

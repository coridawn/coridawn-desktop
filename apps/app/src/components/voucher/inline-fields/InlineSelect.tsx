"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  CheckIcon,
  ChevronDownIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface InlineSelectOption {
  value: string;
  label: string;
  description?: string;
  hint?: string;
  keywords?: string;
}

export interface InlineSelectProps {
  id?: string;
  value: string;
  onValueChange?: (value: string) => void;
  onChange?: (value: string) => void;
  options: readonly InlineSelectOption[];
  placeholder?: string;
  className?: string;
  textClassName?: string;
  valueClassName?: string;
  align?: "start" | "center" | "end";
  popoverAlign?: "start" | "center" | "end";
  searchable?: boolean;
  searchPlaceholder?: string;
  showChevron?: "hover" | "always" | "never";
  pill?: boolean;
  aiFilled?: boolean;
  ariaLabel?: string;
  dataTestId?: string;
  popoverWidthClass?: string;
}

export function InlineSelect({
  id,
  value,
  onValueChange,
  onChange,
  options,
  placeholder = "Select…",
  className,
  textClassName = "text-body",
  valueClassName,
  align = "start",
  popoverAlign = "start",
  searchable = false,
  searchPlaceholder = "Search…",
  showChevron = "hover",
  pill = false,
  aiFilled = false,
  ariaLabel,
  dataTestId,
  popoverWidthClass = "w-64",
}: InlineSelectProps) {
  const effectiveTextClass = cn(textClassName, valueClassName);
  const handleSelect = (val: string) => {
    onValueChange?.(val);
    onChange?.(val);
  };
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open && searchable) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    if (!open) {
      setQuery("");
    }
  }, [open, searchable]);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filteredOptions = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)) ||
        (opt.keywords && opt.keywords.toLowerCase().includes(q)),
    );
  }, [options, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="ghost"
            data-testid={dataTestId}
            aria-label={ariaLabel || placeholder}
            className={cn(
              "group/inline h-auto min-h-0 max-w-full border-0 shadow-none transition-colors duration-150 motion-reduce:transition-none",
              pill
                ? "rounded-full bg-paper-accent px-2.5 py-0.5 text-badge text-paper-foreground ring-1 ring-paper-border hover:bg-surface-hover"
                : "rounded-control bg-transparent px-2 py-1 -mx-2 -my-1 hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
              open &&
                "bg-surface text-foreground ring-1 ring-focus shadow-(--p-shadow-input-focus)",
              aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
              align === "end"
                ? "justify-end text-right"
                : align === "center"
                  ? "justify-center text-center"
                  : "justify-start text-left",
              effectiveTextClass,
              className,
            )}
          />
        }
      >
        <span
          className={cn(
            "inline-flex items-center gap-1.5 whitespace-nowrap",
            selectedOption ? "text-paper-foreground" : "text-paper-muted italic",
          )}
        >
          <span>{selectedOption?.label ?? placeholder}</span>
          {showChevron !== "never" && (
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "voucher-no-print size-3.5 shrink-0 text-paper-muted transition-opacity duration-150",
                showChevron === "always"
                  ? "opacity-80"
                  : open
                    ? "opacity-100"
                    : "opacity-0 group-hover/inline:opacity-80",
              )}
            />
          )}
        </span>
      </PopoverTrigger>

      <PopoverContent
        align={popoverAlign}
        className={cn(
          "max-w-none rounded-popover border border-border bg-popover p-1.5 text-popover-foreground shadow-(--p-shadow-popover)",
          popoverWidthClass,
        )}
      >
        {searchable && (
          <div className="relative mb-1.5 px-1 pt-0.5">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              size="sm"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-7"
            />
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-0.5">
          {filteredOptions.length === 0 ? (
            <div className="px-2.5 py-3 text-center text-caption text-muted-foreground">
              No matching options
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <Button
                  key={opt.value}
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    handleSelect(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "h-auto w-full justify-between rounded-control px-2.5 py-1.5 text-left text-body font-normal",
                    isSelected
                      ? "bg-surface-secondary font-medium text-foreground"
                      : "text-foreground hover:bg-surface-hover",
                  )}
                >
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="truncate max-w-full">{opt.label}</span>
                    {(opt.description || opt.hint) && (
                      <span className="truncate max-w-full text-caption text-muted-foreground">
                        {opt.description || opt.hint}
                      </span>
                    )}
                  </div>
                  {isSelected && (
                    <CheckIcon className="size-3.5 shrink-0 text-primary" />
                  )}
                </Button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export const InlineCombobox = InlineSelect;

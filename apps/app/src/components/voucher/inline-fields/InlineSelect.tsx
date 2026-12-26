"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  CheckIcon,
  ChevronDownIcon,
  PlusIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import { Badge, type BadgeProps } from "@coridawn/ui/components/reui/badge";
import { cn } from "@coridawn/ui/lib/utils";

export interface InlineSelectOption {
  value: string;
  label: string;
  displayLabel?: string;
  description?: string;
  hint?: string;
  keywords?: string;
  disabled?: boolean;
  badge?: {
    label: string;
    variant: NonNullable<BadgeProps["variant"]>;
  };
}

export interface InlineSelectProps {
  id?: string;
  value: string;
  displayValue?: string;
  invalid?: boolean;
  onValueChange?: (value: string) => void;
  onChange?: (value: string) => void;
  onCreate?: (query: string) => void;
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
  errorMessage?: string;
  onRetry?: () => void;
}

export function InlineSelect({
  id,
  value,
  displayValue,
  invalid = false,
  onValueChange,
  onChange,
  onCreate,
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
  popoverWidthClass = "w-80 min-w-80",
  errorMessage,
  onRetry,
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
  const trimmedDisplayValue = displayValue?.trim();
  const hasDisplayValue = Boolean(trimmedDisplayValue);
  const triggerLabel =
    selectedOption?.displayLabel ??
    selectedOption?.label ??
    (trimmedDisplayValue || placeholder);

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
  const createQuery = query.trim();
  const canCreate =
    Boolean(onCreate && createQuery && !errorMessage) &&
    !options.some(
      (option) =>
        option.label.trim().toLowerCase() === createQuery.toLowerCase(),
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="tertiary"
            data-testid={dataTestId}
            aria-label={
              ariaLabel
                ? `${ariaLabel}: ${triggerLabel}`
                : triggerLabel
            }
            className={cn(
              "group/inline h-auto min-h-0 max-w-full border-0 shadow-none transition-colors duration-150 motion-reduce:transition-none",
              pill
                ? "rounded-full bg-paper-accent px-2.5 py-0.5"
                : "rounded-control bg-transparent pl-2 pr-1.5 py-1 -my-1",
              open && "bg-surface text-foreground shadow-input-focus",
              aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
              align === "end"
                ? "justify-end text-right"
                : align === "center"
                  ? "justify-center text-center"
                  : "justify-start text-left",
              effectiveTextClass,
              invalid && "ring-1 ring-destructive bg-badge-critical/20",
              className,
            )}
            aria-invalid={invalid || undefined}
          />
        }
      >
        <span
          className={cn(
            "flex w-full items-center justify-between gap-1 text-label whitespace-nowrap",
            selectedOption || hasDisplayValue
              ? "text-paper-foreground"
              : "text-paper-muted font-normal",
          )}
        >
          <span>{triggerLabel}</span>
          {showChevron !== "never" && (
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "voucher-no-print size-4 shrink-0 transition-opacity duration-150",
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
          "w-96 max-w-none rounded-popover border-0 gap-0 bg-popover p-0 overflow-hidden text-popover-foreground shadow-popover",
          popoverWidthClass,
        )}
      >
        {searchable && (
          <div className="relative h-9 border-b border-border">
            <div className="flex items-center justify-center size-9 absolute pointer-events-none">
              <SearchIcon className="size-4 text-muted-foreground" />
            </div>
            <Input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              unstyled
              placeholder={searchPlaceholder}
              className="h-full ps-9 pe-3 py-2 [&>input]:text-label"
            />
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-0.5">
          {errorMessage ? (
            <div
              className="flex flex-col items-center gap-2 px-2.5 py-3 text-center text-caption text-muted-foreground"
              role="alert"
            >
              <span>{errorMessage}</span>
              {onRetry && (
                <Button type="button" variant="secondary" onClick={onRetry}>
                  Retry
                </Button>
              )}
            </div>
          ) : filteredOptions.length === 0 ? (
            <div
              className="flex flex-col items-center gap-2 px-2.5 py-3 text-center text-caption text-muted-foreground"
              role="status"
            >
              <span>
                {options.length === 0
                  ? "No items in the catalog"
                  : "No matching options"}
              </span>
              {options.length === 0 && onCreate && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    onCreate("");
                    setOpen(false);
                  }}
                >
                  Add item
                </Button>
              )}
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <Button
                  key={opt.value}
                  type="button"
                  variant="tertiary"
                  multiline
                  disabled={opt.disabled}
                  onClick={() => {
                    handleSelect(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full rounded-control px-2.5 py-2 text-left text-body font-normal leading-snug",
                    isSelected
                      ? "bg-surface-secondary font-medium text-foreground"
                      : "text-foreground hover:bg-surface-hover",
                    opt.disabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                    <div className="flex w-full min-w-0 items-center justify-between gap-2">
                      <span className="truncate font-medium text-foreground">
                        {opt.label}
                      </span>
                      {opt.badge && (
                        <Badge className="shrink-0" variant={opt.badge.variant}>
                          {opt.badge.label}
                        </Badge>
                      )}
                    </div>
                    {opt.description && (
                      <span className="line-clamp-2 max-w-full text-caption leading-snug text-muted-foreground">
                        {opt.description}
                      </span>
                    )}
                    {opt.hint && (
                      <span className="line-clamp-1 max-w-full text-caption text-muted-foreground">
                        {opt.hint}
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
        {canCreate && (
          <Button
            type="button"
            variant="tertiary"
            onClick={() => {
              onCreate?.(createQuery);
              setOpen(false);
            }}
            className="h-auto w-full justify-start gap-1.5 rounded-control px-2.5 py-1.5 text-left text-body font-medium text-info-foreground"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span className="truncate">Add “{createQuery}” as a new item</span>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export const InlineCombobox = InlineSelect;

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
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";

export interface MasterOption {
  id: string;
  name: string;
  symbol?: string | null;
  meta?: string | null;
}

export interface MasterPickerComboboxProps {
  id?: string;
  label?: string;
  value?: string | null | undefined;
  options: MasterOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  onSelect: (id: string | null) => void;
  // Creation dialog props
  createTitle?: string;
  onCreate?: (name: string, extra?: Record<string, any>) => Promise<string | null | void>;
  createExtraFields?: Array<{
    key: string;
    label: string;
    type: "text" | "number" | "select";
    placeholder?: string;
    defaultValue?: any;
    options?: Array<{ value: string; label: string }>;
  }>;
  quickAddLabel?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  variant?: "pill" | "input";
  className?: string;
}

export function MasterPickerCombobox({
  id,
  label,
  value,
  options = [],
  placeholder = "Select...",
  searchPlaceholder = "Search options...",
  onSelect,
  createTitle,
  onCreate,
  createExtraFields = [],
  quickAddLabel,
  error,
  required = false,
  disabled = false,
  variant = "input",
  className,
}: MasterPickerComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  // Dialog state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [extraValues, setExtraValues] = React.useState<Record<string, any>>({});
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [dialogError, setDialogError] = React.useState<string | null>(null);

  const selectedOption = options.find((opt) => opt.id === value);

  const filteredOptions = React.useMemo(() => {
    if (!search.trim()) return options;
    const query = search.toLowerCase();
    return options.filter((opt) =>
      opt.name.toLowerCase().includes(query) ||
      (opt.symbol && opt.symbol.toLowerCase().includes(query)) ||
      (opt.meta && opt.meta.toLowerCase().includes(query)),
    );
  }, [options, search]);

  const hasExactMatch = options.some(
    (opt) => opt.name.toLowerCase() === search.trim().toLowerCase(),
  );

  const openCreateDialog = (initialName: string = "") => {
    setCreateName(initialName);
    const defaults: Record<string, any> = {};
    for (const f of createExtraFields) {
      defaults[f.key] = f.defaultValue ?? "";
    }
    setExtraValues(defaults);
    setDialogError(null);
    setOpen(false);
    setDialogOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !onCreate) return;

    setIsSubmitting(true);
    setDialogError(null);

    try {
      const createdId = await onCreate(createName.trim(), extraValues);
      if (createdId) {
        onSelect(createdId);
      }
      setDialogOpen(false);
      setSearch("");
    } catch (err: unknown) {
      setDialogError(err instanceof Error ? err.message : "Failed to create master record");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            variant === "pill" ? (
              <button
                type="button"
                id={id}
                disabled={disabled}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 bg-surface-secondary px-3 py-1 text-xs font-medium text-foreground outline-none transition-colors",
                  open && "ring-2 ring-primary/20 border-primary",
                  error && "border-destructive ring-1 ring-destructive",
                  className,
                )}
              >
                <span className="truncate max-w-[180px]">
                  {selectedOption ? selectedOption.name : placeholder}
                </span>
                <ChevronsUpDownIcon className="size-3 text-muted-foreground shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                id={id}
                disabled={disabled}
                className={cn(
                  "relative inline-flex h-9 w-full min-w-0 select-none items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-xs sm:text-sm text-foreground outline-none transition-all",
                  "hover:border-border-strong",
                  "focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
                  "disabled:pointer-events-none disabled:opacity-50",
                  error && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20",
                  className,
                )}
              >
                <span className={cn("truncate flex-1 font-normal", !selectedOption && "text-muted-foreground/70")}>
                  {selectedOption
                    ? `${selectedOption.name}${selectedOption.symbol ? ` (${selectedOption.symbol})` : ""}`
                    : placeholder}
                </span>
                <ChevronsUpDownIcon className="size-4 opacity-70 shrink-0 text-muted-foreground" />
              </button>
            )
          }
        />

        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-0 shadow-lg overflow-hidden z-50"
        >
          {/* Search Bar matching image 3 */}
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 bg-muted/20">
            <SearchIcon className="size-3.5 text-muted-foreground shrink-0 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="flex-1 bg-transparent text-xs font-medium text-foreground placeholder:text-muted-foreground outline-none"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="flex size-4 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-muted-foreground/20 hover:text-foreground"
              >
                <XIcon className="size-2.5" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
            {/* Optional None selection */}
            {!required && (
              <button
                type="button"
                onClick={() => {
                  onSelect(null);
                  setOpen(false);
                  setSearch("");
                }}
                className={cn(
                  "flex h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-muted-foreground outline-none transition-colors",
                  "hover:bg-muted hover:text-foreground",
                  !value && "bg-muted font-medium text-foreground",
                )}
              >
                <span>(None / Unassigned)</span>
                {!value && <CheckIcon className="size-3.5 shrink-0 text-foreground" />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No results
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelect(opt.id);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={cn(
                      "flex h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground outline-none transition-colors",
                      "hover:bg-muted hover:text-foreground",
                      isSelected && "bg-muted font-medium",
                    )}
                  >
                    <div className="flex flex-1 min-w-0 items-center gap-2 truncate">
                      <span className="truncate">{opt.name}</span>
                      {opt.symbol && (
                        <span className="text-[10px] text-muted-foreground">
                          ({opt.symbol})
                        </span>
                      )}
                    </div>
                    {opt.meta && (
                      <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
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

          {/* Add "{query}" Row matching Image 3 */}
          {onCreate && (
            <div className="border-t border-border p-1 bg-muted/10">
              <button
                type="button"
                onClick={() => openCreateDialog(search.trim())}
                className="flex h-8 w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold text-foreground outline-none transition-colors hover:bg-muted"
              >
                <PlusIcon className="size-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">
                  {search.trim() ? `Add "${search.trim()}"` : `Add new ${label?.toLowerCase() || "item"}`}
                </span>
              </button>
            </div>
          )}
        </PopoverContent>
      </Popover>

      {/* Creation Dialog Modal */}
      {onCreate && (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogPopup className="max-w-md">
            <DialogHeader>
              <DialogTitle>{createTitle || `Add ${label || "Item"}`}</DialogTitle>
            </DialogHeader>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4 p-6 pt-2">
              {dialogError && (
                <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                  {dialogError}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="master-create-name" className="text-xs font-medium">
                  Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="master-create-name"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder={`Enter ${label?.toLowerCase() || "name"}...`}
                  required
                  autoFocus
                  className="h-8 text-xs"
                />
              </div>

              {createExtraFields.map((field) => (
                <div key={field.key} className="flex flex-col gap-1.5">
                  <Label htmlFor={`extra-${field.key}`} className="text-xs font-medium">
                    {field.label}
                  </Label>
                  {field.type === "select" ? (
                    <select
                      id={`extra-${field.key}`}
                      value={extraValues[field.key] ?? ""}
                      onChange={(e) =>
                        setExtraValues({ ...extraValues, [field.key]: e.target.value })
                      }
                      className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">(None)</option>
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={`extra-${field.key}`}
                      type={field.type}
                      value={extraValues[field.key] ?? ""}
                      onChange={(e) =>
                        setExtraValues({ ...extraValues, [field.key]: e.target.value })
                      }
                      placeholder={field.placeholder}
                      className="h-8 text-xs"
                    />
                  )}
                </div>
              ))}

              <DialogFooter className="px-0 pb-0 pt-3">
                <DialogClose render={<Button type="button" variant="outline" size="sm" />}>
                  Cancel
                </DialogClose>
                <Button
                  type="submit"
                  size="sm"
                  variant="solid"
                  loading={isSubmitting}
                  disabled={!createName.trim()}
                >
                  Create
                </Button>
              </DialogFooter>
            </form>
          </DialogPopup>
        </Dialog>
      )}
    </>
  );
}

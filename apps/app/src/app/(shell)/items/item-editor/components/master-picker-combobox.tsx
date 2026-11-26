"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  ChevronsUpDownIcon,
  CheckIcon,
  SearchAIIcon,
  PlusCircleIcon,
  CancelCircleIcon,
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@indisoftpro/ui/components/ui/input-group";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  selectTriggerIconClassName,
  selectTriggerVariants,
} from "@indisoftpro/ui/components/ui/select";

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
  onCreate?: (
    name: string,
    extra?: Record<string, string | number>,
  ) => Promise<string | null | void>;
  createExtraFields?: Array<{
    key: string;
    label: string;
    type: "text" | "number" | "select";
    placeholder?: string;
    defaultValue?: string | number;
    options?: Array<{ value: string; label: string }>;
  }>;
  quickAddLabel?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  variant?: "pill" | "input";
  ai?: boolean;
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
  quickAddLabel: _quickAddLabel,
  error,
  required = false,
  disabled = false,
  variant = "input",
  ai = false,
  className,
}: MasterPickerComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  // Dialog state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [extraValues, setExtraValues] = React.useState<
    Record<string, string | number>
  >({});
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [dialogError, setDialogError] = React.useState<string | null>(null);

  const selectedOption = options.find((opt) => opt.id === value);

  const filteredOptions = React.useMemo(() => {
    if (!search.trim()) return options;
    const query = search.toLowerCase();
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(query) ||
        (opt.symbol && opt.symbol.toLowerCase().includes(query)) ||
        (opt.meta && opt.meta.toLowerCase().includes(query)),
    );
  }, [options, search]);

  const openCreateDialog = (initialName: string = "") => {
    setCreateName(initialName);
    const defaults: Record<string, string | number> = {};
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
      setDialogError(
        err instanceof Error ? err.message : "Failed to create master record",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          data-ai={ai ? "true" : undefined}
          className={selectTriggerVariants({
            variant: variant === "pill" ? "soft" : "outline",
            className: cn(
              variant === "pill" ? "w-fit rounded-full" : "w-full",
              ai && "bg-ai-field-bg shadow-input-ai",
              error && "border-destructive",
              className,
            ),
          })}
        >
          <span
            className={cn(
              "truncate font-normal",
              variant === "pill" ? "max-w-45" : "flex-1",
              !selectedOption && "text-muted-foreground",
            )}
          >
            {selectedOption
              ? variant === "pill"
                ? selectedOption.name
                : `${selectedOption.name}${selectedOption.symbol ? ` (${selectedOption.symbol})` : ""}`
              : placeholder}
          </span>
          <ChevronsUpDownIcon
            className={cn(
              selectTriggerIconClassName,
              "text-muted-foreground shrink-0",
            )}
          />
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-56 max-w-[calc(100vw-2rem)] rounded-xl bg-popover p-0 shadow-(--p-shadow-popover) overflow-hidden z-50"
        >
          {/* Search Bar */}
          <div className="border-b border-border p-1.5">
            <InputGroup className="h-8 border-transparent bg-transparent shadow-none focus-within:border-border">
              <InputGroupAddon align="inline-start">
                <SearchAIIcon className="size-4 text-muted-foreground shrink-0" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                size="sm"
                className="text-xs"
                autoFocus
              />
              {search && (
                <InputGroupAddon align="inline-end">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                  >
                    <CancelCircleIcon className="size-4 text-muted-foreground shrink-0" />
                  </Button>
                </InputGroupAddon>
              )}
            </InputGroup>
          </div>

          {/* Options List */}
          <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto p-1">
            {/* Optional None selection */}
            {!required && (
              <Button
                onClick={() => {
                  onSelect(null);
                  setOpen(false);
                  setSearch("");
                }}
                className={cn(
                  "flex h-8 w-full cursor-pointer select-none items-center justify-between text-left",
                  !value && "bg-muted font-medium text-foreground",
                )}
              >
                <span>(None / Unassigned)</span>
                {!value && (
                  <CheckIcon className="size-3.5 shrink-0 text-foreground" />
                )}
              </Button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 text-center text-xs text-muted-foreground">
                No results
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <Button
                    key={opt.id}
                    onClick={() => {
                      onSelect(opt.id);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={cn(
                      "flex h-8 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground outline-none transition-colors",
                      "hover:bg-muted hover:text-foreground",
                      isSelected && "bg-muted font-medium",
                    )}
                  >
                    <div className="flex flex-1 min-w-0 items-center gap-2 truncate">
                      <span className="truncate">{opt.name}</span>
                      {opt.symbol && (
                        <span className="text-xs text-muted-foreground">
                          ({opt.symbol})
                        </span>
                      )}
                    </div>
                    {opt.meta && (
                      <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                        {opt.meta}
                      </span>
                    )}
                    {isSelected && (
                      <CheckIcon className="size-3.5 shrink-0 text-foreground ml-auto" />
                    )}
                  </Button>
                );
              })
            )}
          </div>

          {/* Add "{query}" Row matching Image 3 */}
          {onCreate && (
            <div className="border-t border-border p-1 bg-muted/10">
              <Button
                variant="tertiary"
                onClick={() => openCreateDialog(search.trim())}
                className="h-8 rounded-md w-full gap-2 px-2 text-label justify-start"
              >
                <PlusCircleIcon className="size-4 text-muted-foreground shrink-0" />
                <span className="truncate">
                  {search.trim()
                    ? `Add "${search.trim()}"`
                    : `Add new ${label?.toLowerCase() || "item"}`}
                </span>
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>

      {/* Creation Dialog Modal */}
      {onCreate && (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogPopup className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {createTitle || `Add ${label || "Item"}`}
              </DialogTitle>
            </DialogHeader>

            <form
              onSubmit={handleCreateSubmit}
              className="flex flex-col gap-4 p-6 pt-2"
            >
              {dialogError && (
                <div className="rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
                  {dialogError}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="master-create-name"
                  className="text-xs font-medium"
                >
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
                  <Label
                    htmlFor={`extra-${field.key}`}
                    className="text-xs font-medium"
                  >
                    {field.label}
                  </Label>
                  {field.type === "select" ? (
                    <Select
                      value={
                        extraValues[field.key] !== undefined &&
                        extraValues[field.key] !== ""
                          ? String(extraValues[field.key])
                          : "__none__"
                      }
                      items={[
                        { value: "__none__", label: "(None)" },
                        ...(field.options ?? []),
                      ]}
                      onValueChange={(next) =>
                        setExtraValues({
                          ...extraValues,
                          [field.key]:
                            !next || next === "__none__" ? "" : String(next),
                        })
                      }
                    >
                      <SelectTrigger id={`extra-${field.key}`} size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="__none__">(None)</SelectItem>
                        {field.options?.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  ) : (
                    <Input
                      id={`extra-${field.key}`}
                      type={field.type}
                      value={extraValues[field.key] ?? ""}
                      onChange={(e) =>
                        setExtraValues({
                          ...extraValues,
                          [field.key]: e.target.value,
                        })
                      }
                      placeholder={field.placeholder}
                      className="h-8 text-xs"
                    />
                  )}
                </div>
              ))}

              <DialogFooter className="px-0 pb-0 pt-3">
                <DialogClose render={<Button variant="secondary" size="sm" />}>
                  Cancel
                </DialogClose>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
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

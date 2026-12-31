"use client";

import * as React from "react";
import {
  UnifiedCombobox,
  type UnifiedComboboxOption,
} from "@coridawn/ui/components/ui/combobox";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { FormField } from "@coridawn/ui/components/ui/field";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";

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
  size?: "sm" | "md";
  variant?: "pill" | "input";
  ai?: boolean;
  pendingAutoCreate?: {
    name: string;
    active: boolean;
    onDeactivate?: () => void;
  };
  className?: string;
}

const AUTO_CREATE_OPTION_VALUE = "__pending_auto_create__";

/**
 * Master record picker delegating dropdown UI to canonical `@coridawn/ui` UnifiedCombobox,
 * paired with an optional quick-create modal dialog.
 */
export function MasterPickerCombobox({
  id,
  label,
  value,
  options = [],
  placeholder = "Select",
  searchPlaceholder = "Search options…",
  onSelect,
  createTitle,
  onCreate,
  createExtraFields = [],
  quickAddLabel: _quickAddLabel,
  error,
  required = false,
  disabled = false,
  size = "md",
  variant = "input",
  ai = false,
  pendingAutoCreate,
  className,
}: MasterPickerComboboxProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [extraValues, setExtraValues] = React.useState<
    Record<string, string | number>
  >({});
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [dialogError, setDialogError] = React.useState<string | null>(null);

  const usingAutoCreate = Boolean(
    !value && pendingAutoCreate?.active && pendingAutoCreate.name.trim(),
  );
  const resolvedDisplayText = React.useMemo(() => {
    if (usingAutoCreate && pendingAutoCreate?.name.trim()) {
      return pendingAutoCreate.name.trim();
    }
    if (value) {
      const matched = options.find((o) => o.id === value);
      if (matched) return matched.name.trim();
    }
    return placeholder;
  }, [usingAutoCreate, pendingAutoCreate, value, options, placeholder]);
  const computedAriaLabel = label
    ? `${resolvedDisplayText}, ${label}`
    : resolvedDisplayText;

  const unifiedOptions = React.useMemo<
    UnifiedComboboxOption<MasterOption>[]
  >(() => {
    const seen = new Set<string>();
    const list: UnifiedComboboxOption<MasterOption>[] = [];
    if (pendingAutoCreate?.active && pendingAutoCreate.name.trim()) {
      const pendingName = pendingAutoCreate.name.trim();
      list.push({
        value: AUTO_CREATE_OPTION_VALUE,
        label: pendingName,
        badge: "Auto-create",
        group: "Suggested (creates on save)",
        keywords: [pendingName, "new", "auto"],
        meta: { id: AUTO_CREATE_OPTION_VALUE, name: pendingName },
      });
    }
    for (const opt of options) {
      if (seen.has(opt.id)) continue;
      seen.add(opt.id);
      const trimmedName = opt.name.trim();
      const trimmedSymbol = opt.symbol?.trim() ?? "";
      const appendSymbol =
        trimmedSymbol.length > 0 &&
        trimmedSymbol.toLowerCase() !== trimmedName.toLowerCase();
      list.push({
        value: opt.id,
        label:
          variant === "pill"
            ? trimmedName
            : `${trimmedName}${appendSymbol ? ` (${trimmedSymbol})` : ""}`,
        badge: opt.meta ?? undefined,
        group: pendingAutoCreate?.active ? "Existing" : undefined,
        keywords: [trimmedName, trimmedSymbol, opt.meta ?? ""].filter(Boolean),
        meta: opt,
      });
    }
    return list;
  }, [options, variant, pendingAutoCreate]);

  const openCreateDialog = (initialName: string = "") => {
    setCreateName(initialName);
    const defaults: Record<string, string | number> = {};
    for (const f of createExtraFields) {
      defaults[f.key] = f.defaultValue ?? "";
    }
    setExtraValues(defaults);
    setDialogError(null);
    setDialogOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = createName.trim();
    if (!trimmed || !onCreate) return;

    const duplicate = options.some(
      (opt) => opt.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setDialogError(
        `"${trimmed}" already exists. Select it from the list instead.`,
      );
      return;
    }

    setIsSubmitting(true);
    setDialogError(null);

    try {
      const createdId = await onCreate(trimmed, extraValues);
      if (createdId) {
        onSelect(createdId);
      }
      setDialogOpen(false);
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
      <UnifiedCombobox<MasterOption>
        id={id}
        ariaLabel={computedAriaLabel}
        options={unifiedOptions}
        value={usingAutoCreate ? AUTO_CREATE_OPTION_VALUE : (value ?? null)}
        onValueChange={(nextId) => {
          if (nextId === AUTO_CREATE_OPTION_VALUE) {
            onSelect(null);
            return;
          }
          if (typeof nextId === "string" && nextId) {
            onSelect(nextId);
          } else {
            if (usingAutoCreate) {
              pendingAutoCreate?.onDeactivate?.();
            }
            onSelect(null);
          }
        }}
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder}
        clearable={!required || usingAutoCreate}
        emptyOption={
          !required
            ? {
                label: placeholder,
                value: "",
              }
            : undefined
        }
        creatable={Boolean(onCreate)}
        createLabel={(q) =>
          q ? `Add "${q}"` : `Add new ${label?.toLowerCase() || "record"}`
        }
        onCreate={onCreate ? (q) => openCreateDialog(q) : undefined}
        size={size}
        variant={variant === "pill" ? "soft" : "default"}
        invalid={Boolean(error)}
        ai={ai || usingAutoCreate}
        disabled={disabled}
        className={className}
      />

      {onCreate && (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogPopup size="sm">
            <DialogHeader>
              <DialogTitle>
                {createTitle || `Add ${label || "Item"}`}
              </DialogTitle>
            </DialogHeader>

            <form
              onSubmit={handleCreateSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <DialogPanel className="flex flex-col gap-4">
                {dialogError && (
                  <Alert variant="error">
                    <AlertDescription>{dialogError}</AlertDescription>
                  </Alert>
                )}

                <FormField id="master-create-name" label="Name" required>
                  <Input
                    id="master-create-name"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder={`Enter ${label?.toLowerCase() || "name"}`}
                    required
                    autoFocus
                  />
                </FormField>

                {createExtraFields.map((field) => (
                  <FormField
                    key={field.key}
                    id={`extra-${field.key}`}
                    label={field.label}
                  >
                    {field.type === "select" ? (
                      <Select
                        value={
                          extraValues[field.key] !== undefined &&
                          extraValues[field.key] !== ""
                            ? String(extraValues[field.key])
                            : "__none__"
                        }
                        items={[
                          { value: "__none__", label: "None" },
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
                          <SelectItem value="__none__">None</SelectItem>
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
                      />
                    )}
                  </FormField>
                ))}
              </DialogPanel>

              <DialogFooter>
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

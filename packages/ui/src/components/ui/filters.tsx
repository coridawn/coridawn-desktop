"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import {
  FilterIcon,
  PlusIcon,
  XIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";

export type FilterOperator = "is" | "is_not" | "contains" | "gt" | "lt";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterFieldDef {
  id: string;
  label: string;
  type?: "select" | "text" | "number";
  options?: FilterOption[];
}

export interface ActiveFilter {
  fieldId: string;
  operator: FilterOperator;
  value: string;
}

export interface FiltersProps {
  fields: FilterFieldDef[];
  value: ActiveFilter[];
  onChange: (next: ActiveFilter[]) => void;
  className?: string;
}

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  is: "is",
  is_not: "is not",
  contains: "contains",
  gt: "more than",
  lt: "less than",
};

export function Filters({ fields, value, onChange, className }: FiltersProps) {
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(
    null,
  );
  const [draftValue, setDraftValue] = React.useState("");

  const selectedField = React.useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const handleAddFilter = (field: FilterFieldDef, val: string) => {
    if (!val.trim()) return;
    const next = [
      ...value.filter((item) => item.fieldId !== field.id),
      {
        fieldId: field.id,
        operator: (field.type === "text" ? "contains" : "is") as FilterOperator,
        value: val.trim(),
      },
    ];
    onChange(next);
    setSelectedFieldId(null);
    setDraftValue("");
  };

  const handleRemove = (fieldId: string) => {
    onChange(value.filter((item) => item.fieldId !== fieldId));
  };

  return (
    <div
      data-slot="filters"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {value.map((item) => {
        const field = fields.find((f) => f.id === item.fieldId);
        const optionLabel =
          field?.options?.find((o) => o.value === item.value)?.label ??
          item.value;
        return (
          <span
            key={`${item.fieldId}-${item.value}`}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-xs text-foreground"
          >
            <span className="text-muted-foreground">
              {field?.label ?? item.fieldId}
            </span>
            <span className="text-muted-foreground">
              {OPERATOR_LABELS[item.operator]}
            </span>
            <span className="font-medium">{optionLabel}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${field?.label ?? item.fieldId} filter`}
              onClick={() => handleRemove(item.fieldId)}
            >
              <XIcon className="size-3" />
            </Button>
          </span>
        );
      })}

      <Popover>
        <PopoverTrigger
          render={
            <Button type="button" variant="outline" size="sm">
              <FilterIcon className="size-3.5" />
              <span>Filter</span>
              <PlusIcon className="size-3" />
            </Button>
          }
        />
        <PopoverPopup align="start" className="w-60 p-2">
          {!selectedField ? (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                Filter by
              </div>
              {fields.map((field) => (
                <Button
                  key={field.id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-start font-normal"
                  onClick={() => setSelectedFieldId(field.id)}
                >
                  {field.label}
                </Button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-medium text-foreground">
                  {selectedField.label}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setSelectedFieldId(null)}
                >
                  Back
                </Button>
              </div>
              {selectedField.options ? (
                <div className="flex flex-col gap-0.5">
                  {selectedField.options.map((opt) => {
                    const isSelected = value.some(
                      (v) =>
                        v.fieldId === selectedField.id && v.value === opt.value,
                    );
                    return (
                      <Button
                        key={opt.value}
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="justify-between font-normal"
                        onClick={() =>
                          handleAddFilter(selectedField, opt.value)
                        }
                      >
                        <span>{opt.label}</span>
                        {isSelected ? <CheckIcon className="size-3.5" /> : null}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddFilter(selectedField, draftValue);
                  }}
                >
                  <Input
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    placeholder={`Enter ${selectedField.label.toLowerCase()}...`}
                    aria-label={selectedField.label}
                  />
                  <Button type="submit" size="sm" variant="outline">
                    Apply
                  </Button>
                </form>
              )}
            </div>
          )}
        </PopoverPopup>
      </Popover>

      {value.length > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => onChange([])}
        >
          Clear all
        </Button>
      ) : null}
    </div>
  );
}

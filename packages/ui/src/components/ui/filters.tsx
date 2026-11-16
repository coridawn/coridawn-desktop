"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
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
  ChevronDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type {
  ActiveFilter,
  FilterFieldDef,
  FilterFieldType,
  FilterOperator,
  FilterOption,
} from "@indisoftpro/ui/lib/table-query";

export type {
  ActiveFilter,
  FilterFieldDef,
  FilterFieldType,
  FilterOperator,
  FilterOption,
};

export interface FiltersProps {
  fields: FilterFieldDef[];
  value: ActiveFilter[];
  onChange: (next: ActiveFilter[]) => void;
  /** Optional ref to trigger opening the filter popover via keyboard shortcut `f` */
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  className?: string;
}

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  contains: "contains",
  starts_with: "starts with",
  equals: "equals",
  is_empty: "is empty",
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  between: "between",
  today: "is today",
  yesterday: "is yesterday",
  this_week: "this week",
  this_month: "this month",
  this_quarter: "this quarter",
  this_fy: "this FY",
  last_fy: "last FY",
  custom_range: "between dates",
  before: "before",
  after: "after",
  is: "is",
  is_not: "is not",
  any_of: "is any of",
};

function getOperatorsForType(type: FilterFieldType = "text"): FilterOperator[] {
  switch (type) {
    case "money":
    case "number":
      return ["gt", "gte", "lt", "lte", "eq", "neq", "between"];
    case "date":
      return [
        "today",
        "yesterday",
        "this_week",
        "this_month",
        "this_quarter",
        "this_fy",
        "last_fy",
        "custom_range",
        "after",
        "before",
      ];
    case "enum":
    case "status":
    case "party":
    case "item":
    case "account":
    case "tags":
      return ["is", "is_not", "any_of"];
    case "boolean":
      return ["is"];
    case "text":
    default:
      return ["contains", "starts_with", "equals", "is_empty"];
  }
}

function getDefaultOperator(type: FilterFieldType = "text"): FilterOperator {
  switch (type) {
    case "money":
    case "number":
      return "gt";
    case "date":
      return "this_month";
    case "enum":
    case "status":
    case "party":
    case "item":
    case "account":
    case "boolean":
      return "is";
    case "tags":
    case "text":
    default:
      return "contains";
  }
}

function isPresetDateOperator(op: FilterOperator): boolean {
  return (
    op === "today" ||
    op === "yesterday" ||
    op === "this_week" ||
    op === "this_month" ||
    op === "this_quarter" ||
    op === "this_fy" ||
    op === "last_fy"
  );
}

export function Filters({
  fields,
  value,
  onChange,
  triggerRef,
  className,
}: FiltersProps) {
  const [addOpen, setAddOpen] = React.useState(false);
  const [fieldSearch, setFieldSearch] = React.useState("");
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(
    null,
  );
  const [draftOperator, setDraftOperator] =
    React.useState<FilterOperator>("contains");
  const [draftValue, setDraftValue] = React.useState("");
  const [draftValueTo, setDraftValueTo] = React.useState("");
  const [draftMultiValues, setDraftMultiValues] = React.useState<string[]>([]);
  const [optionSearch, setOptionSearch] = React.useState("");

  const selectedField = React.useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const filteredFields = React.useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter((f) => f.label.toLowerCase().includes(q));
  }, [fields, fieldSearch]);

  const handleSelectField = (field: FilterFieldDef) => {
    setSelectedFieldId(field.id);
    const defaultOp = getDefaultOperator(field.type);
    setDraftOperator(defaultOp);
    setDraftValue("");
    setDraftValueTo("");
    setDraftMultiValues([]);
    setOptionSearch("");

    // If preset date operator, can apply immediately or let user confirm
    if (field.type === "date" && isPresetDateOperator(defaultOp)) {
      setDraftValue(defaultOp);
    }
  };

  const commitFilter = (
    field: FilterFieldDef,
    op: FilterOperator,
    val: string,
    valTo?: string,
    multiVals?: string[],
  ) => {
    const finalVal =
      op === "is_empty"
        ? "*"
        : isPresetDateOperator(op)
          ? op
          : op === "any_of" && multiVals && multiVals.length > 0
            ? multiVals.join(",")
            : val.trim();

    if (!finalVal && op !== "is_empty" && !isPresetDateOperator(op)) return;

    const next: ActiveFilter[] = [
      ...value.filter((item) => item.fieldId !== field.id),
      {
        fieldId: field.id,
        operator: op,
        value: finalVal,
        valueTo: valTo?.trim() || undefined,
        values: op === "any_of" ? multiVals : undefined,
      },
    ];
    onChange(next);
    setSelectedFieldId(null);
    setDraftValue("");
    setDraftValueTo("");
    setDraftMultiValues([]);
    setFieldSearch("");
    setAddOpen(false);
  };

  const handleRemove = (fieldId: string) => {
    onChange(value.filter((item) => item.fieldId !== fieldId));
  };

  const handleUpdateOperator = (fieldId: string, newOp: FilterOperator) => {
    onChange(
      value.map((item) =>
        item.fieldId === fieldId
          ? {
              ...item,
              operator: newOp,
              value: isPresetDateOperator(newOp) ? newOp : item.value,
            }
          : item,
      ),
    );
  };

  return (
    <div
      data-slot="filters"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {value.map((item) => {
        const field = fields.find((f) => f.id === item.fieldId);
        const fType = field?.type ?? "text";
        const allowedOps = getOperatorsForType(fType);
        const optionLabel =
          item.operator === "any_of" && item.values?.length
            ? item.values
                .map(
                  (v) => field?.options?.find((o) => o.value === v)?.label ?? v,
                )
                .join(", ")
            : (field?.options?.find((o) => o.value === item.value)?.label ??
              (isPresetDateOperator(item.operator)
                ? ""
                : item.valueTo
                  ? `${item.value} – ${item.valueTo}`
                  : item.value));

        return (
          <div
            key={`${item.fieldId}-${item.operator}-${item.value}`}
            className="inline-flex h-[var(--control-h-compact)] items-center gap-1 rounded-full border-0 bg-[var(--fill-secondary)] px-3 text-label text-foreground hover:bg-[var(--fill-secondary-hover)]"
          >
            <span className="font-medium text-muted-foreground">
              {field?.label ?? item.fieldId}
            </span>

            {/* Operator switcher popover */}
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={`Change operator for ${field?.label ?? item.fieldId}`}
                    className="px-1.5 font-normal text-muted-foreground hover:text-foreground"
                  >
                    <span>
                      {item.negated ? "not " : ""}
                      {OPERATOR_LABELS[item.operator] ?? item.operator}
                    </span>
                    <ChevronDownIcon className="size-3" />
                  </Button>
                }
              />
              <PopoverPopup align="start" className="w-44 p-1.5">
                <div className="flex flex-col gap-0.5">
                  {allowedOps.map((op) => (
                    <Button
                      key={op}
                      type="button"
                      size="default"
                      variant={item.operator === op ? "secondary" : "ghost"}
                      className="justify-between font-normal"
                      onClick={() => handleUpdateOperator(item.fieldId, op)}
                    >
                      <span>{OPERATOR_LABELS[op]}</span>
                      {item.operator === op && (
                        <CheckIcon className="size-3.5" />
                      )}
                    </Button>
                  ))}
                </div>
              </PopoverPopup>
            </Popover>

            {optionLabel && item.operator !== "is_empty" && (
              <span className="font-semibold text-foreground">
                {optionLabel}
              </span>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${field?.label ?? item.fieldId} filter`}
              onClick={() => handleRemove(item.fieldId)}
            >
              <XIcon className="size-3.5" />
            </Button>
          </div>
        );
      })}

      <Popover
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) {
            setSelectedFieldId(null);
            setFieldSearch("");
          }
        }}
      >
        <PopoverTrigger
          render={
            <Button
              ref={triggerRef}
              type="button"
              variant="outline"
              size="sm"
              aria-label="Add filter"
              className="rounded-full h-[var(--control-h-compact)] px-3 border border-solid border-border-strong bg-surface text-label text-foreground shadow-none hover:bg-surface-hover hover:shadow-none"
            >
              <FilterIcon className="size-3.5" />
              <span>Add filter</span>
              <PlusIcon className="size-3.5" />
              {value.length > 0 && (
                <span
                  data-qty=""
                  className="ml-0.5 inline-flex items-center justify-center rounded-control bg-surface-selected px-1.5 text-badge font-semibold tabular-nums text-foreground"
                >
                  {value.length}
                </span>
              )}
            </Button>
          }
        />
        <PopoverPopup align="start" className="w-72 p-2.5">
          {!selectedField ? (
            <div className="flex flex-col gap-2">
              <Input
                value={fieldSearch}
                onChange={(e) => setFieldSearch(e.target.value)}
                placeholder="Search filter fields..."
                aria-label="Search filter fields"
                autoFocus
              />
              <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
                {filteredFields.map((field) => (
                  <Button
                    key={field.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="justify-between font-normal"
                    onClick={() => handleSelectField(field)}
                  >
                    <span>{field.label}</span>
                    {value.some((v) => v.fieldId === field.id) && (
                      <CheckIcon className="size-3.5 text-primary" />
                    )}
                  </Button>
                ))}
                {filteredFields.length === 0 && (
                  <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                    No matching fields
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between border-b border-border pb-1.5">
                <span className="text-xs font-semibold text-foreground">
                  {selectedField.label}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  onClick={() => {
                    setSelectedFieldId(null);
                    setDraftValue("");
                  }}
                >
                  Back
                </Button>
              </div>
              {/* Operator selector pills */}
              <div className="flex flex-wrap gap-1">
                {getOperatorsForType(selectedField.type).map((op) => (
                  <Button
                    key={op}
                    type="button"
                    size="default"
                    variant={draftOperator === op ? "default" : "outline"}
                    onClick={() => {
                      setDraftOperator(op);
                      if (isPresetDateOperator(op)) {
                        commitFilter(selectedField, op, op);
                      } else if (op === "is_empty") {
                        commitFilter(selectedField, op, "*");
                      }
                    }}
                    className="rounded-md px-2.5 text-xs"
                  >
                    {OPERATOR_LABELS[op]}
                  </Button>
                ))}
              </div>

              {/* Option picker when options exist */}
              {selectedField.options && selectedField.options.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {selectedField.options.length > 5 && (
                    <Input
                      value={optionSearch}
                      onChange={(e) => setOptionSearch(e.target.value)}
                      placeholder={`Search ${selectedField.label.toLowerCase()}...`}
                      aria-label={`Search ${selectedField.label}`}
                    />
                  )}
                  <div className="max-h-48 overflow-y-auto flex flex-col gap-0.5">
                    {selectedField.options
                      .filter(
                        (o) =>
                          !optionSearch.trim() ||
                          o.label
                            .toLowerCase()
                            .includes(optionSearch.trim().toLowerCase()),
                      )
                      .map((opt) => {
                        if (draftOperator === "any_of") {
                          const checked = draftMultiValues.includes(opt.value);
                          return (
                            <label
                              key={opt.value}
                              className="flex min-h-7 cursor-pointer items-center gap-2 rounded-control px-2.5 text-label hover:bg-surface-hover"
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(c) => {
                                  const next = c
                                    ? [...draftMultiValues, opt.value]
                                    : draftMultiValues.filter(
                                        (v) => v !== opt.value,
                                      );
                                  setDraftMultiValues(next);
                                }}
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        }

                        const active = value.some(
                          (v) =>
                            v.fieldId === selectedField.id &&
                            v.value === opt.value,
                        );
                        return (
                          <Button
                            key={opt.value}
                            type="button"
                            variant="ghost"
                            size="default"
                            className="justify-between font-normal"
                            onClick={() =>
                              commitFilter(
                                selectedField,
                                draftOperator,
                                opt.value,
                              )
                            }
                          >
                            <span>{opt.label}</span>
                            {active && <CheckIcon className="size-3.5" />}
                          </Button>
                        );
                      })}
                  </div>
                  {draftOperator === "any_of" && (
                    <Button
                      type="button"
                      size="default"
                      variant="secondary"
                      disabled={draftMultiValues.length === 0}
                      onClick={() =>
                        commitFilter(
                          selectedField,
                          "any_of",
                          draftMultiValues.join(","),
                          undefined,
                          draftMultiValues,
                        )
                      }
                    >
                      Apply ({draftMultiValues.length})
                    </Button>
                  )}
                </div>
              ) : !isPresetDateOperator(draftOperator) &&
                draftOperator !== "is_empty" ? (
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitFilter(
                      selectedField,
                      draftOperator,
                      draftValue,
                      draftValueTo,
                    );
                  }}
                >
                  <Input
                    type={
                      selectedField.type === "number" ||
                      selectedField.type === "money"
                        ? "number"
                        : selectedField.type === "date"
                          ? "date"
                          : "text"
                    }
                    placeholder={
                      draftOperator === "between" ||
                      draftOperator === "custom_range"
                        ? "From..."
                        : `Filter ${selectedField.label.toLowerCase()}...`
                    }
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    aria-label={`${selectedField.label} filter value`}
                    autoFocus
                  />
                  {(draftOperator === "between" ||
                    draftOperator === "custom_range") && (
                    <Input
                      type={
                        selectedField.type === "number" ||
                        selectedField.type === "money"
                          ? "number"
                          : selectedField.type === "date"
                            ? "date"
                            : "text"
                      }
                      placeholder="To..."
                      value={draftValueTo}
                      onChange={(e) => setDraftValueTo(e.target.value)}
                      aria-label={`${selectedField.label} filter end value`}
                    />
                  )}
                  <Button type="submit" size="default" variant="secondary">
                    Apply filter
                  </Button>
                </form>
              ) : null}
            </div>
          )}
        </PopoverPopup>
      </Popover>

      {value.length > 0 && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onChange([])}
          className="text-muted-foreground hover:text-foreground"
        >
          Clear all
        </Button>
      )}
    </div>
  );
}

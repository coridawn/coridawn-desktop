"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  evaluateFormulaExpression,
  formatDecimalPlaces,
  safeDecimal,
  type CompiledBlueprintResult,
  type DocumentTypeBlueprint,
  type StudioColSpan,
  type StudioFieldDef,
} from "@coridawn/kernel/document-type-compiler";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  PlusIcon,
  PrinterIcon,
  RefreshCwIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import type { FlowAccount } from "@coridawn/services/transactions";

const PREVIEW_COL_SPAN: Record<StudioColSpan, string> = {
  3: "col-span-12 sm:col-span-3",
  4: "col-span-12 sm:col-span-4",
  6: "col-span-12 sm:col-span-6",
  8: "col-span-12 sm:col-span-8",
  12: "col-span-12",
};

type PreviewTab = "form" | "journal" | "print";
type PreviewViewport = "desktop" | "tablet" | "mobile";
type PreviewAudience = "founder" | "ca_pro";

function formatInr(amount: string | number | Decimal): string {
  const d = safeDecimal(amount, new Decimal(0));
  const num = formatDecimalPlaces(d, 2);
  const [whole = "0", frac = "00"] = num.split(".");
  const neg = whole.startsWith("-");
  const digits = neg ? whole.slice(1) : whole;
  if (digits.length <= 3) return `${neg ? "-" : ""}₹${digits}.${frac}`;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}₹${grouped},${lastThree}.${frac}`;
}

export function LivePreviewPane({
  blueprint,
  compiled,
  previewValues,
  onPreviewValuesChange,
  onFillSample,
  selectedFieldId,
  onSelectField,
  onDuplicateField,
  onResizeField,
  onToggleHideField,
  onDeleteField,
  onAskAiForChanges,
  defaultAudience = "ca_pro",
  accounts = [],
  costCentres = [],
  compact = false,
}: {
  blueprint: DocumentTypeBlueprint;
  compiled: CompiledBlueprintResult;
  previewValues: Record<string, unknown>;
  onPreviewValuesChange: (next: Record<string, unknown>) => void;
  onFillSample?: () => void;
  selectedFieldId?: string | null;
  onSelectField?: (fieldId: string) => void;
  onDuplicateField?: (fieldId: string) => void;
  onResizeField?: (fieldId: string, colSpan: 4 | 6 | 12) => void;
  onToggleHideField?: (fieldId: string) => void;
  onDeleteField?: (fieldId: string) => void;
  onAskAiForChanges?: (field: StudioFieldDef) => void;
  defaultAudience?: PreviewAudience;
  accounts?: FlowAccount[];
  costCentres?: Array<{ id: string; name: string }>;
  compact?: boolean;
}) {
  const [activeTab, setActiveTab] = React.useState<PreviewTab>("form");
  const [viewport, setViewport] = React.useState<PreviewViewport>("desktop");
  const [audience, setAudience] =
    React.useState<PreviewAudience>(defaultAudience);

  const accountOptions = React.useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        label: a.name,
        subtitle: a.groupName ?? a.nature,
      })),
    [accounts],
  );
  const partyOptions = React.useMemo(
    () =>
      accounts
        .filter((a) => a.isParty)
        .map((a) => ({
          id: a.id,
          label: a.name,
          subtitle: a.groupName ?? a.nature,
        })),
    [accounts],
  );
  const cpcOptions = React.useMemo(
    () => costCentres.map((c) => ({ id: c.id, label: c.name })),
    [costCentres],
  );

  const setValue = (key: string, val: unknown) => {
    onPreviewValuesChange({ ...previewValues, [key]: val });
  };

  const visibleFields = React.useMemo(() => {
    return blueprint.fields
      .slice()
      .sort((a, b) => a.order - b.order)
      .filter((field) => {
        if (audience === "founder" && field.audience === "ca_pro") return false;
        if (field.visibilityExpr && field.visibilityExpr.trim()) {
          const res = evaluateFormulaExpression(field.visibilityExpr, {
            values: previewValues,
          });
          if (res.ok && !res.boolean) return false;
        }
        return true;
      });
  }, [audience, blueprint.fields, previewValues]);

  const frameWidthStyle: React.CSSProperties =
    viewport === "mobile"
      ? { maxWidth: "390px" }
      : viewport === "tablet"
        ? { maxWidth: "680px" }
        : { maxWidth: "100%" };

  const renderFieldControl = (field: StudioFieldDef) => {
    const val = previewValues[field.key];

    if (field.type === "divider") {
      return (
        <div className="border-b border-border pb-1 text-xs font-semibold tracking-tight text-foreground">
          {field.label}
        </div>
      );
    }

    if (field.type === "checkbox") {
      return (
        <label className="flex cursor-pointer items-center gap-2 pt-2 text-xs font-medium text-foreground">
          <Checkbox
            checked={Boolean(val)}
            onCheckedChange={(checked) => setValue(field.key, Boolean(checked))}
          />
          <span>{field.label}</span>
        </label>
      );
    }

    if (field.type === "computed") {
      const displayVal = compiled.computedValues[field.key] ?? "0.00";
      return (
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">{field.label}</Label>
          <div className="flex h-8 items-center justify-between rounded-md bg-surface-secondary px-2.5 text-sm font-semibold text-foreground tabular-nums">
            <span>{formatInr(displayVal)}</span>
            <Badge variant="outline" size="xs">
              Auto
            </Badge>
          </div>
        </div>
      );
    }

    if (field.type === "gst_block") {
      return (
        <div className="flex flex-col gap-1.5 rounded-md bg-surface-secondary p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">
              {field.label}
            </span>
            <Badge variant="info-light" size="xs">
              {compiled.taxSummary.isReverseCharge ? "RCM" : "GST"}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span>CGST {formatInr(compiled.taxSummary.cgst)}</span>
            <span>SGST {formatInr(compiled.taxSummary.sgst)}</span>
            <span>IGST {formatInr(compiled.taxSummary.igst)}</span>
          </div>
        </div>
      );
    }

    if (field.type === "tds_block") {
      return (
        <div className="flex flex-col gap-1.5 rounded-md bg-surface-secondary p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">
              {field.label}
            </span>
            <Badge variant="warning-light" size="xs">
              TDS
            </Badge>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
            <span>Deducted: {formatInr(compiled.taxSummary.tdsTotal)}</span>
            <span>Net: {formatInr(compiled.taxSummary.netPayable)}</span>
          </div>
        </div>
      );
    }

    if (field.type === "file_upload") {
      return (
        <div className="flex flex-col gap-1">
          <Label className="text-xs">
            {field.label}
            {field.required && (
              <span className="ml-0.5 text-destructive">*</span>
            )}
          </Label>
          <div className="flex items-center gap-2 rounded-md border border-dashed border-border bg-surface-secondary px-3 py-2 text-xs text-muted-foreground">
            <UploadIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">Attach bill photo or PDF</span>
          </div>
        </div>
      );
    }

    if (field.type === "item_table") {
      const cols = field.columns ?? [
        { key: "item_name", label: "Item", type: "text" as const },
        { key: "qty", label: "Qty", type: "qty" as const },
        { key: "rate", label: "Rate (₹)", type: "currency" as const },
        { key: "amount", label: "Amount (₹)", type: "computed" as const },
      ];
      const rows = Array.isArray(val)
        ? (val as Array<Record<string, unknown>>)
        : [];
      const updateRow = (rowIndex: number, colKey: string, nextVal: string) => {
        const nextRows = rows.map((r, idx) => {
          if (idx !== rowIndex) return r;
          const updated = { ...r, [colKey]: nextVal };
          if (colKey === "qty" || colKey === "rate") {
            const q = safeDecimal(updated.qty, new Decimal(0));
            const rt = safeDecimal(updated.rate, new Decimal(0));
            updated.amount = formatDecimalPlaces(q.times(rt), 2);
          }
          return updated;
        });
        setValue(field.key, nextRows);
      };
      const addRow = () => {
        setValue(field.key, [
          ...rows,
          {
            item_name: "New Item",
            qty: "1",
            rate: "0.00",
            gst_rate: "18",
            amount: "0.00",
          },
        ]);
      };
      const removeRow = (rowIndex: number) => {
        setValue(
          field.key,
          rows.filter((_, idx) => idx !== rowIndex),
        );
      };

      return (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold">
              {field.label}
              {field.required && (
                <span className="ml-0.5 text-destructive">*</span>
              )}
            </Label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={(e) => {
                e.stopPropagation();
                addRow();
              }}
            >
              <PlusIcon aria-hidden="true" className="size-3" />
              <span>Add row</span>
            </Button>
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  {cols.map((c) => (
                    <TableHead key={c.key} className="text-xs">
                      {c.label}
                    </TableHead>
                  ))}
                  <TableHead className="w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={cols.length + 1}
                      className="py-3 text-center text-xs text-muted-foreground"
                    >
                      No line items yet — click Add row to test calculations.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row, rIdx) => (
                    <TableRow key={rIdx}>
                      {cols.map((col) => {
                        const cellVal = String(row[col.key] ?? "");
                        if (col.type === "computed") {
                          return (
                            <TableCell
                              key={col.key}
                              className="text-xs font-medium text-foreground tabular-nums"
                            >
                              {formatInr(cellVal)}
                            </TableCell>
                          );
                        }
                        return (
                          <TableCell key={col.key} className="p-1.5">
                            <Input
                              size="sm"
                              aria-label={`${col.label} row ${rIdx + 1}`}
                              value={cellVal}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateRow(rIdx, col.key, e.target.value)
                              }
                            />
                          </TableCell>
                        );
                      })}
                      <TableCell className="p-1.5 text-right">
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Remove row ${rIdx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeRow(rIdx);
                          }}
                        >
                          <TrashIcon aria-hidden="true" className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={`prev-${field.key}`} className="text-xs">
          {field.label}
          {field.required && <span className="ml-0.5 text-destructive">*</span>}
        </Label>
        {field.type === "textarea" ? (
          <Textarea
            id={`prev-${field.key}`}
            size="sm"
            rows={2}
            value={typeof val === "string" ? val : ""}
            placeholder={field.placeholder}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setValue(field.key, e.target.value)}
          />
        ) : field.type === "date" ? (
          <DateField
            id={`prev-${field.key}`}
            ariaLabel={field.label}
            size="sm"
            value={typeof val === "string" ? val : ""}
            onChange={(iso) => setValue(field.key, iso)}
          />
        ) : field.type === "select" ? (
          <Select
            value={typeof val === "string" ? val : ""}
            onValueChange={(next) => {
              if (next) setValue(field.key, next);
            }}
          >
            <SelectTrigger
              id={`prev-${field.key}`}
              size="sm"
              aria-label={field.label}
              onClick={(e) => e.stopPropagation()}
            >
              <SelectValue placeholder={field.placeholder || "Select"} />
            </SelectTrigger>
            <SelectPopup>
              {(field.options ?? ["Option A", "Option B"]).map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : field.type === "party_picker" && partyOptions.length > 0 ? (
          <EntityCombobox
            id={`prev-${field.key}`}
            ariaLabel={field.label}
            options={partyOptions}
            value={typeof val === "string" ? val : ""}
            onValueChange={(next) => setValue(field.key, next || "")}
            placeholder={field.placeholder || `Choose ${field.label}`}
            entityNoun="party"
            entityPlural="parties"
          />
        ) : field.type === "account_picker" && accountOptions.length > 0 ? (
          <EntityCombobox
            id={`prev-${field.key}`}
            ariaLabel={field.label}
            options={accountOptions}
            value={typeof val === "string" ? val : ""}
            onValueChange={(next) => setValue(field.key, next || "")}
            placeholder={field.placeholder || `Choose ${field.label}`}
            entityNoun="ledger"
            entityPlural="ledgers"
          />
        ) : field.type === "cost_centre" && cpcOptions.length > 0 ? (
          <EntityCombobox
            id={`prev-${field.key}`}
            ariaLabel={field.label}
            options={cpcOptions}
            value={typeof val === "string" ? val : ""}
            onValueChange={(next) => setValue(field.key, next || "")}
            placeholder="Select cost centre"
            entityNoun="cost centre"
            entityPlural="cost centres"
          />
        ) : (
          <Input
            id={`prev-${field.key}`}
            size="sm"
            type={
              field.type === "currency" || field.type === "number"
                ? "text"
                : "text"
            }
            inputMode={
              field.type === "currency" || field.type === "number"
                ? "decimal"
                : undefined
            }
            value={
              typeof val === "string" || typeof val === "number"
                ? String(val)
                : ""
            }
            placeholder={field.placeholder}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setValue(field.key, e.target.value)}
          />
        )}
      </div>
    );
  };

  const taxSummary = compiled.taxSummary;
  const taxableDec = safeDecimal(taxSummary.taxableValue, new Decimal(0));
  const totalGstDec = safeDecimal(taxSummary.cgst, new Decimal(0))
    .plus(safeDecimal(taxSummary.sgst, new Decimal(0)))
    .plus(safeDecimal(taxSummary.igst, new Decimal(0)))
    .plus(safeDecimal(taxSummary.cess, new Decimal(0)));
  const tdsDec = safeDecimal(taxSummary.tdsTotal, new Decimal(0));
  const grossDec = taxableDec.plus(totalGstDec);
  const netPayableDec = safeDecimal(taxSummary.netPayable, new Decimal(0));
  const showTaxStrip = totalGstDec.gt(0) || tdsDec.gt(0);

  return (
    <div className="flex h-full min-h-0 flex-col bg-page-bg print:block print:h-auto print:overflow-visible print:bg-print-surface">
      {/* Preview Toolbar */}
      <div
        data-print-hide
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 print:hidden"
      >
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as PreviewTab)}
        >
          <TabsList>
            <TabsTab value="form">Interactive Form</TabsTab>
            <TabsTab value="journal">Live Journal &amp; Tax</TabsTab>
            <TabsTab value="print">Print / PDF</TabsTab>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-1.5">
          {!compact && activeTab === "form" && (
            <>
              <div className="flex items-center gap-1">
                {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                  <Button
                    key={vp}
                    type="button"
                    size="sm"
                    variant={viewport === vp ? "primary" : "tertiary"}
                    onClick={() => setViewport(vp)}
                  >
                    {vp === "desktop"
                      ? "Desktop"
                      : vp === "tablet"
                        ? "Tablet"
                        : "390px"}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setAudience((a) => (a === "ca_pro" ? "founder" : "ca_pro"))
                }
              >
                {audience === "ca_pro" ? "Accountant view" : "Business view"}
              </Button>
            </>
          )}
          {onFillSample && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={onFillSample}
            >
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              <span>Fill sample</span>
            </Button>
          )}
        </div>
      </div>

      {/* Preview Body */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-secondary p-4 print:overflow-visible print:bg-print-surface print:p-0">
        {activeTab === "form" && (
          <div
            data-print-hide
            style={frameWidthStyle}
            className="mx-auto flex w-full flex-col gap-4 rounded-lg bg-surface p-5 transition-all duration-200 print:hidden"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold tracking-tight text-foreground">
                  {blueprint.name || "Untitled Document"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Live sandbox — type values to test formulas &amp; journal legs
                </span>
              </div>
              <Badge variant="outline">{blueprint.prefix}-0001</Badge>
            </div>

            <div className="grid grid-cols-12 gap-3">
              {visibleFields.map((field) => {
                const isSelected = field.id === selectedFieldId;
                const nextWidth: 4 | 6 | 12 =
                  field.colSpan === 12 ? 6 : field.colSpan === 6 ? 4 : 12;
                const widthLabel =
                  field.colSpan === 12
                    ? "Full"
                    : field.colSpan === 6
                      ? "1/2"
                      : "1/3";
                return (
                  <div
                    key={field.id}
                    onClick={() => onSelectField?.(field.id)}
                    className={cn(
                      PREVIEW_COL_SPAN[field.colSpan],
                      "relative rounded-md p-2 transition-colors",
                      onSelectField && "cursor-pointer",
                      isSelected
                        ? "bg-primary/5 ring-2 ring-primary"
                        : onSelectField
                          ? "hover:bg-surface-hover"
                          : "",
                    )}
                  >
                    {isSelected && onSelectField && (
                      <span className="pointer-events-none absolute -top-2.5 left-1.5 z-10 rounded-sm bg-primary px-1.5 py-0.5 text-2xs font-medium leading-none text-primary-foreground">
                        {field.label}
                      </span>
                    )}
                    {renderFieldControl(field)}
                    {isSelected &&
                      (onAskAiForChanges ||
                        onDuplicateField ||
                        onResizeField ||
                        onDeleteField) && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          data-testid="studio-block-action-pill"
                          className="absolute left-1/2 -bottom-10 z-20 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full bg-card px-1.5 py-1 shadow-popover"
                        >
                          {onAskAiForChanges && (
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              tone="ai"
                              onClick={() => onAskAiForChanges(field)}
                              className="h-6 gap-1 px-2 text-xs"
                            >
                              <SparklesIcon
                                aria-hidden="true"
                                className="size-3"
                              />
                              <span>Ask for changes</span>
                            </Button>
                          )}
                          {onDuplicateField && (
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              onClick={() => onDuplicateField(field.id)}
                              className="h-6 px-2 text-xs"
                            >
                              Duplicate
                            </Button>
                          )}
                          {onResizeField && (
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              onClick={() => onResizeField(field.id, nextWidth)}
                              className="h-6 px-2 text-xs"
                            >
                              {widthLabel}
                            </Button>
                          )}
                          {onToggleHideField && (
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              onClick={() => onToggleHideField(field.id)}
                              className="h-6 px-2 text-xs"
                            >
                              {field.audience === "ca_pro" ? "Show" : "Hide"}
                            </Button>
                          )}
                          {onDeleteField && (
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              tone="critical"
                              onClick={() => onDeleteField(field.id)}
                              className="h-6 px-2 text-xs"
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>

            {/* Live Tax / Total Calculation Strip */}
            {showTaxStrip && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-surface-secondary px-3 py-2 text-xs text-muted-foreground tabular-nums">
                {totalGstDec.gt(0) && (
                  <span>
                    Base{" "}
                    <strong className="font-semibold text-foreground">
                      {formatInr(taxableDec)}
                    </strong>{" "}
                    + GST{" "}
                    <strong className="font-semibold text-foreground">
                      {formatInr(totalGstDec)}
                    </strong>{" "}
                    = Gross{" "}
                    <strong className="font-semibold text-foreground">
                      {formatInr(grossDec)}
                    </strong>
                  </span>
                )}
                {tdsDec.gt(0) && (
                  <span>
                    {totalGstDec.gt(0) ? "· " : ""}TDS{" "}
                    <strong className="font-semibold text-foreground">
                      -{formatInr(tdsDec)}
                    </strong>{" "}
                    → Net Payable{" "}
                    <strong className="font-semibold text-foreground">
                      {formatInr(netPayableDec)}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* Compact Live Accounting Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <div className="flex items-center gap-1.5">
                {compiled.isBalanced ? (
                  <CheckCircle2Icon
                    aria-hidden="true"
                    className="size-3.5 text-primary"
                  />
                ) : (
                  <AlertTriangleIcon
                    aria-hidden="true"
                    className="size-3.5 text-destructive"
                  />
                )}
                <span className="font-medium text-foreground">
                  {compiled.isBalanced ? "Balanced posting" : "Imbalanced"}
                </span>
              </div>
              <div className="flex items-center gap-3 text-muted-foreground tabular-nums">
                <span>Dr {formatInr(compiled.totalDebit)}</span>
                <span>Cr {formatInr(compiled.totalCredit)}</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === "journal" && (
          <div
            data-print-hide
            className="mx-auto flex w-full flex-col gap-4 print:hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-foreground">
                  Double-Entry Impact Preview
                </span>
                <span className="text-xs text-muted-foreground">
                  Computed live with Decimal.js from current form values
                </span>
              </div>
              <Badge
                variant={
                  compiled.isBalanced ? "success-light" : "destructive-light"
                }
              >
                {compiled.isBalanced
                  ? "Balanced (Dr = Cr)"
                  : `Diff ${formatInr(compiled.difference)}`}
              </Badge>
            </div>

            {compiled.errors.length > 0 && (
              <div className="flex flex-col gap-1 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                {compiled.errors.map((err, i) => (
                  <span key={`${err.code}-${i}`}>{err.message}</span>
                ))}
              </div>
            )}

            <div className="overflow-x-auto rounded-lg bg-surface p-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Ledger / Leg</TableHead>
                    <TableHead className="text-right text-xs">Debit</TableHead>
                    <TableHead className="text-right text-xs">Credit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {compiled.journalLines.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={3}
                        className="py-4 text-center text-xs text-muted-foreground"
                      >
                        No GL posting legs generated for the current inputs.
                      </TableCell>
                    </TableRow>
                  ) : (
                    compiled.journalLines.map((line) => (
                      <TableRow key={line.nodeId}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-medium text-foreground">
                              {line.accountLabel}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {line.label}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium text-foreground tabular-nums">
                          {line.side === "debit" ? formatInr(line.amount) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium text-foreground tabular-nums">
                          {line.side === "credit"
                            ? formatInr(line.amount)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                  <TableRow>
                    <TableCell className="text-xs font-semibold text-foreground">
                      Total
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold text-foreground tabular-nums">
                      {formatInr(compiled.totalDebit)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold text-foreground tabular-nums">
                      {formatInr(compiled.totalCredit)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            {/* GST / TDS Summary */}
            {(safeDecimal(compiled.taxSummary.taxableValue).gt(0) ||
              safeDecimal(compiled.taxSummary.tdsTotal).gt(0)) && (
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-surface p-4 text-xs sm:grid-cols-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Taxable Value</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatInr(compiled.taxSummary.taxableValue)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">CGST / SGST</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatInr(compiled.taxSummary.cgst)} /{" "}
                    {formatInr(compiled.taxSummary.sgst)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">IGST / Cess</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatInr(compiled.taxSummary.igst)} /{" "}
                    {formatInr(compiled.taxSummary.cess)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">TDS Deducted</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatInr(compiled.taxSummary.tdsTotal)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">ITC / RCM</span>
                  <span className="font-medium text-foreground">
                    {compiled.taxSummary.itcEligible
                      ? "Eligible"
                      : "Ineligible"}
                    {compiled.taxSummary.isReverseCharge ? " · RCM" : ""}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Net Payable</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatInr(compiled.taxSummary.netPayable)}
                  </span>
                </div>
              </div>
            )}

            {/* Approval Rules */}
            {compiled.approvals.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-surface p-4">
                <span className="text-xs font-semibold text-foreground">
                  Approval &amp; Workflow Rules
                </span>
                {compiled.approvals.map((ap) => (
                  <div
                    key={ap.nodeId}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-foreground">{ap.label}</span>
                    <Badge variant={ap.active ? "warning-light" : "outline"}>
                      {ap.active
                        ? `Triggered (${ap.approverRole})`
                        : "Not triggered"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {/* Inventory Movements */}
            {compiled.inventoryMovements.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-surface p-4">
                <span className="text-xs font-semibold text-foreground">
                  Inventory Movements
                </span>
                {compiled.inventoryMovements.map((mv) => (
                  <div
                    key={mv.nodeId}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="capitalize text-foreground">
                      {mv.direction} ({mv.rows.length} line
                      {mv.rows.length === 1 ? "" : "s"})
                    </span>
                    <Badge variant="info-light">{mv.tableFieldKey}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "print" && (
          <div
            id="coridawn-voucher-print-sheet"
            data-print-root
            data-print-paper="a4-portrait"
            className="voucher-a4-sheet mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-lg bg-surface p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-base font-semibold tracking-tight text-foreground">
                  {blueprint.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {blueprint.description ?? "Official accounting voucher"}
                </span>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="text-xs font-semibold text-foreground">
                  {blueprint.prefix}-0001
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-print-hide
                  className="print:hidden"
                  onClick={() => {
                    if (typeof window !== "undefined") window.print();
                  }}
                >
                  <PrinterIcon aria-hidden="true" className="size-3.5" />
                  <span>Print</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {blueprint.fields
                .filter(
                  (f) =>
                    f.type !== "divider" &&
                    f.type !== "item_table" &&
                    f.type !== "gst_block" &&
                    f.type !== "tds_block",
                )
                .map((f) => {
                  const v = previewValues[f.key];
                  return (
                    <div key={f.id} className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">{f.label}</span>
                      <span className="font-medium text-foreground">
                        {f.type === "currency"
                          ? formatInr(String(v ?? "0"))
                          : String(v ?? "—")}
                      </span>
                    </div>
                  );
                })}
            </div>

            {blueprint.fields
              .filter((f) => f.type === "item_table")
              .map((tbl) => {
                const rows = Array.isArray(previewValues[tbl.key])
                  ? (previewValues[tbl.key] as Array<Record<string, unknown>>)
                  : [];
                if (rows.length === 0) return null;
                const cols = tbl.columns ?? [];
                return (
                  <div key={tbl.id} className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">
                      {tbl.label}
                    </span>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {cols.map((c) => (
                            <TableHead key={c.key} className="text-xs">
                              {c.label}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((row, idx) => (
                          <TableRow key={idx}>
                            {cols.map((c) => (
                              <TableCell
                                key={c.key}
                                className="text-xs text-foreground tabular-nums"
                              >
                                {c.type === "currency" || c.type === "computed"
                                  ? formatInr(String(row[c.key] ?? "0"))
                                  : String(row[c.key] ?? "—")}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                );
              })}

            {showTaxStrip && (
              <div className="flex flex-col gap-1 border-t border-border pt-3 text-xs tabular-nums">
                {totalGstDec.gt(0) && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Taxable Base
                      </span>
                      <span className="text-foreground">
                        {formatInr(taxableDec)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        GST (CGST {formatInr(taxSummary.cgst)} / SGST{" "}
                        {formatInr(taxSummary.sgst)} / IGST{" "}
                        {formatInr(taxSummary.igst)})
                      </span>
                      <span className="text-foreground">
                        {formatInr(totalGstDec)}
                      </span>
                    </div>
                  </>
                )}
                {tdsDec.gt(0) && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">TDS Deducted</span>
                    <span className="text-foreground">
                      -{formatInr(tdsDec)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-border pt-4 text-xs">
              <span className="text-muted-foreground">
                Total Voucher Amount
              </span>
              <span className="text-sm font-semibold text-foreground tabular-nums">
                {formatInr(compiled.totalDebit)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 text-center text-xs text-muted-foreground">
              <div className="border-t border-border pt-2">Prepared By</div>
              <div className="border-t border-border pt-2">Checked By</div>
              <div className="border-t border-border pt-2">Authorized Sign</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

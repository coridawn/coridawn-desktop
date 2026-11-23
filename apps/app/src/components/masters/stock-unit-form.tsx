"use client";

import * as React from "react";
import type { UnitRow } from "@indisoftpro/services/stock";
import {
  GST_UQC_CODES,
  defaultStockUnitValues,
  stockUnitFormSchema,
  type StockUnitFormValues,
  type StockUnitParsed,
} from "@indisoftpro/validation/masters";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";

export interface StockUnitFormProps {
  initial?: UnitRow | null;
  saving?: boolean;
  serverError?: string | null;
  submitLabel?: string;
  onSubmit: (values: StockUnitParsed) => Promise<void> | void;
  onCancel?: () => void;
}

export function StockUnitForm({
  initial,
  saving = false,
  serverError,
  submitLabel,
  onSubmit,
  onCancel,
}: StockUnitFormProps) {
  const inUse = Boolean(initial && initial.usageCount > 0);
  const [values, setValues] = React.useState<StockUnitFormValues>(() =>
    initial
      ? defaultStockUnitValues({
          name: initial.name,
          symbol: initial.symbol ?? initial.name,
          uqc: initial.uqc ?? "OTH",
          isSimple: initial.isSimple,
          decimalPlaces: initial.decimalPlaces,
          baseUnit: initial.baseUnit,
          additionalUnit: initial.additionalUnit,
          conversion: initial.conversion,
        })
      : defaultStockUnitValues(),
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );

  React.useEffect(() => {
    setValues(
      initial
        ? defaultStockUnitValues({
            name: initial.name,
            symbol: initial.symbol ?? initial.name,
            uqc: initial.uqc ?? "OTH",
            isSimple: initial.isSimple,
            decimalPlaces: initial.decimalPlaces,
            baseUnit: initial.baseUnit,
            additionalUnit: initial.additionalUnit,
            conversion: initial.conversion,
          })
        : defaultStockUnitValues(),
    );
    setFieldErrors({});
  }, [initial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockUnitFormSchema.safeParse({
      ...values,
      symbol: values.symbol?.trim() || null,
      baseUnit: values.isSimple ? null : values.baseUnit?.trim() || null,
      additionalUnit: values.isSimple
        ? null
        : values.additionalUnit?.trim() || null,
      conversion: values.isSimple ? null : values.conversion?.trim() || null,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    await onSubmit(parsed.data);
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      {serverError && (
        <Alert variant="error">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}
      {inUse && (
        <Alert>
          <AlertDescription>
            This unit is used by items or entries, so its name is locked. You
            can still update its symbol and GST UQC.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="unit-name">Unit name *</Label>
          <Input
            id="unit-name"
            disabled={saving || inUse}
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
            placeholder="e.g. Pieces"
          />
          {fieldErrors.name && (
            <span className="text-xs text-destructive">{fieldErrors.name}</span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="unit-symbol">Short symbol</Label>
          <Input
            id="unit-symbol"
            disabled={saving}
            value={values.symbol ?? ""}
            onChange={(e) => setValues({ ...values, symbol: e.target.value })}
            placeholder="e.g. Pcs"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="unit-uqc">GST UQC code *</Label>
          <Select
            disabled={saving}
            value={values.uqc ?? "NOS"}
            onValueChange={(val) => {
              if (val) setValues({ ...values, uqc: val });
            }}
          >
            <SelectTrigger id="unit-uqc">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {GST_UQC_CODES.map((entry) => (
                <SelectItem key={entry.code} value={entry.code}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {fieldErrors.uqc && (
            <span className="text-xs text-destructive">{fieldErrors.uqc}</span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="unit-dp">Decimal places</Label>
          <Select
            disabled={saving || inUse}
            value={String(values.decimalPlaces ?? 2)}
            onValueChange={(val) => {
              if (val !== null) {
                setValues({ ...values, decimalPlaces: Number(val) });
              }
            }}
          >
            <SelectTrigger id="unit-dp">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {["0", "1", "2", "3", "4"].map((dp) => (
                <SelectItem key={dp} value={dp}>
                  {dp} decimal {dp === "1" ? "place" : "places"}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      </div>

      {!initial && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="unit-compound" className="cursor-pointer">
              Compound unit
            </Label>
            <span className="text-xs text-muted-foreground">
              Express one pack or box as a fixed ratio of another unit (e.g. Box
              of 12 Nos).
            </span>
          </div>
          <Switch
            id="unit-compound"
            disabled={saving}
            checked={!values.isSimple}
            onCheckedChange={(checked) =>
              setValues({ ...values, isSimple: !checked })
            }
          />
        </div>
      )}

      {!values.isSimple && !initial && (
        <div className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unit-base">Base unit *</Label>
            <Input
              id="unit-base"
              disabled={saving}
              value={values.baseUnit ?? ""}
              onChange={(e) =>
                setValues({ ...values, baseUnit: e.target.value })
              }
              placeholder="e.g. Box"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unit-conv">Conversion *</Label>
            <Input
              id="unit-conv"
              inputMode="decimal"
              disabled={saving}
              value={values.conversion ?? ""}
              onChange={(e) =>
                setValues({ ...values, conversion: e.target.value })
              }
              placeholder="e.g. 12"
              className="tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unit-addl">Secondary unit *</Label>
            <Input
              id="unit-addl"
              disabled={saving}
              value={values.additionalUnit ?? ""}
              onChange={(e) =>
                setValues({ ...values, additionalUnit: e.target.value })
              }
              placeholder="e.g. Nos"
            />
          </div>
          {fieldErrors.conversion && (
            <span className="text-xs text-destructive sm:col-span-3">
              {fieldErrors.conversion}
            </span>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" disabled={saving} loading={saving}>
          {submitLabel ?? (initial ? "Save changes" : "Create unit")}
        </Button>
      </div>
    </form>
  );
}
